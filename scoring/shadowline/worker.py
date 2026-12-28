"""The scoring worker.

Polls the job table, scores one take at a time, writes the result back. Nothing
here is clever: the whole design decision is upstream, in putting the queue in
Postgres so the job is written in the same transaction as the take.

Scale by running more replicas. One replica scores roughly one take a second,
and that — not message throughput — is the limit worth watching.
"""

from __future__ import annotations

import logging
import os
import signal
import sys
import tempfile
import time
from pathlib import Path

import psycopg

from . import words as wordcheck
from .analysis import build as build_analysis
from .audio import DecodeError, decode_to_mono
from .compare import compare_contours
from .ease import mark
from .pitch import ANALYSIS_RATE, track_pitch
from .speech import missing_speech
from .speaking import listen_once, transcriber_from_env
from .queue import Job, Queue
from .rescore import rescore_batch
from .storage import ObjectMissing, Storage, from_env as storage_from_env
from .transcribe import Transcriber, WhisperTranscriber
from .tts import Narrator, second_speaker_from_env, speaker_from_env, synthesize_bank, synthesize_batch
from . import telemetry
from .heartbeat import Heartbeat

log = logging.getLogger("shadowline.worker")

# How long to wait when the queue is empty. Short enough that a learner watching
# "Measuring your pitch…" does not notice, long enough not to hammer the
# database when nobody is practising.
IDLE_SLEEP = 1.0

# Ceiling on the wait between reconnection attempts.
MAX_BACKOFF = 30.0


class Unscoreable(Exception):
    """The take cannot be scored, and retrying will not change that."""


def score_job(
    job: Job,
    blobs: Storage,
    checker: WordCheck | None = None,
) -> tuple[int, dict[str, int], dict]:
    try:
        clip_audio = blobs.get("clips", job.clip_audio_key)
        take_audio = blobs.get("takes", job.take_audio_key)
    except ObjectMissing as err:
        raise Unscoreable(f"recording is missing: {err}") from err

    try:
        reference = track_pitch(decode_to_mono(clip_audio), ANALYSIS_RATE)
        user = track_pitch(decode_to_mono(take_audio), ANALYSIS_RATE)
    except DecodeError as err:
        raise Unscoreable(f"could not read the recording: {err}") from err

    # A steady hum or fan is periodic too, and the tracker follows it as if it
    # were a voice; scored, it came out at 50 or 60 for a take with no one in it.
    why = missing_speech(user, reference)
    if why is not None:
        raise Unscoreable(why)

    comparison = compare_contours(reference, user)
    if comparison is None:
        # Not a failure of the worker: there is genuinely nothing voiced to
        # measure, and inventing a score for it would be worse than saying so.
        raise Unscoreable("no speech found in the recording")

    analysis = build_analysis(comparison, user)
    spoken = checker.heard(job, take_audio) if checker else None
    matched = wordcheck.check(job.line, spoken) if spoken is not None else None
    if matched is not None:
        analysis["words"] = matched.as_json()
    score, scores, analysis["raw"] = mark(comparison.scores, matched)
    return score, scores, analysis


class WordCheck:
    """The transcriber, and the memory of it not being there.

    A failure here never costs the take its score: this is the half a learner
    is not waiting for, and a transcriber that is missing or simply wrong about
    one recording should cost them the word check and nothing else.

    What it must not do is keep paying for that. Loading a model that is not on
    disk takes about ten seconds and then fails, and a worker without one would
    spend those ten seconds on every take for as long as it runs — a queue of
    learners waiting on a check that was never going to happen. So two failures
    before the model has ever produced anything are taken as "there is no
    model here", and it stops asking. Once it has worked once it never gives
    up again, because then a failure is about the recording.
    """

    # Failures before a first success that mean the model, not the recording.
    GIVE_UP_AFTER = 2

    def __init__(self, transcriber: Transcriber | None, workdir: Path | None) -> None:
        self.transcriber = transcriber
        self.workdir = workdir
        self.worked = False
        self.failures = 0

    @property
    def available(self) -> bool:
        return (
            self.transcriber is not None
            and self.workdir is not None
            and (self.worked or self.failures < self.GIVE_UP_AFTER)
        )

    def heard(self, job: Job, take_audio: bytes) -> list[str] | None:
        """What the transcriber made of the take, or None to skip the check."""
        if not self.available or not job.line:
            return None

        assert self.transcriber is not None and self.workdir is not None
        path = self.workdir / f"take-{job.take_id}"
        try:
            path.write_bytes(take_audio)
            words = [word.text for word in self.transcriber.transcribe(path).words]
        except Exception as err:  # noqa: BLE001 — see the docstring
            self.failures += 1
            log.warning("take %s: the word check failed: %s", job.take_id, err)
            if not self.worked and self.failures >= self.GIVE_UP_AFTER:
                log.error(
                    "no usable transcription model — takes will be scored on "
                    "prosody alone until this worker is restarted"
                )
            return None
        finally:
            path.unlink(missing_ok=True)

        self.worked = True
        return words


def run_once(queue: Queue, blobs: Storage, checker: WordCheck | None = None) -> bool:
    """Scores one job. Returns False when the queue was empty."""
    job = queue.claim()
    if job is None:
        return False

    started = time.monotonic()
    with telemetry.track_job(
        "scoring",
        {"job.type": "score", "take_id": str(job.take_id)},
    ) as traced:
        try:
            score, scores, analysis = score_job(job, blobs, checker)
        except Unscoreable as err:
            traced["status"] = "rejected"
            log.warning("take %s cannot be scored: %s", job.take_id, err)
            queue.fail(job, str(err))
            return True
        except Exception:
            traced["status"] = "error"
            # Unexpected: log the trace and let the job be retried, since the next
            # attempt may land on a worker that is not having this problem.
            log.exception("take %s failed unexpectedly", job.take_id)
            queue.fail(job, "scoring failed")
            return True

        queue.complete(job, score, scores, analysis)
        log.info(
            "scored take %s: %d (%.0fms)", job.take_id, score, (time.monotonic() - started) * 1000
        )
        return True


def main() -> int:
    telemetry.setup("shadowline-scoring")

    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        log.error("DATABASE_URL is required")
        return 1

    # So the console can show this worker is running, and which code it runs.
    # Started before the model loads, which can take a minute, so "starting"
    # does not read as "not running".
    heartbeat = Heartbeat(dsn, "scoring").start()

    blobs = storage_from_env()
    # The same Whisper the cutter uses, loaded here rather than on the first
    # take: a learner watching "measuring your pitch…" should not be waiting on
    # a model load, and on a machine without one that wait is ten seconds and a
    # failure. It costs this worker a few hundred megabytes, which is the price
    # of the headline score meaning what it says; set WORD_CHECK=0 on a
    # deployment that would rather not pay it.
    transcriber: Transcriber | None = None
    if os.environ.get("WORD_CHECK") != "0":
        whisper = WhisperTranscriber()
        if whisper.ready():
            transcriber = whisper
        else:
            log.error(
                "no usable transcription model — takes will be scored on prosody "
                "alone, and a hummed line will score like a spoken one"
            )
    # The spoken answers are heard by the same model, already loaded.
    listener = transcriber_from_env(transcriber)
    # The voice that reads the word bank's example sentences, when there is
    # one. Loaded now for the same reason as the transcriber.
    speaker = speaker_from_env()
    narrator = (Narrator(speaker, only_given=os.environ.get("TTS_SCOPE") == "given",
                         speaker_b=second_speaker_from_env()) if speaker else None)
    if narrator:
        log.info("reading the word bank's sentences with %s", speaker.voice)
    running = True

    def stop(*_: object) -> None:
        nonlocal running
        log.info("shutting down after the current job")
        running = False

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)

    with tempfile.TemporaryDirectory(prefix="shadowline-worker-") as tmp:
        checker = WordCheck(transcriber, Path(tmp))
        log.info("worker ready")
        backoff = 1.0
        while running:
            try:
                # autocommit so each transaction below is exactly the one it
                # declares; the claim must commit before the audio is fetched,
                # or the row stays locked for the length of the scoring.
                with psycopg.connect(dsn, autocommit=True) as conn:
                    queue = Queue(conn)
                    backoff = 1.0
                    while running:
                        heartbeat.busy = True
                        worked = run_once(queue, blobs, checker)
                        # Then an answer to a speaking task: a learner is waiting
                        # on it too, but for ten seconds rather than one.
                        if not worked:
                            worked = listen_once(conn, blobs, listener, Path(tmp))
                        # Nothing new to score: mark a few older takes again,
                        # so a change to the marking reaches the whole history
                        # without holding up a single learner's new take.
                        if not worked:
                            worked = rescore_batch(conn) > 0
                        # Then read a few of the word bank's sentences aloud,
                        # a handful at a time so a new take never waits long.
                        if not worked and narrator:
                            worked = synthesize_batch(conn, blobs, narrator) > 0
                        # And the question bank's listening scripts, two at a
                        # time: two dozen in all, read once.
                        if not worked and narrator:
                            worked = synthesize_bank(conn, blobs, narrator) > 0
                        heartbeat.busy = False
                        if not worked:
                            time.sleep(IDLE_SLEEP)
        # Every database error, not just a dropped connection. A restart, a lost
        # connection, or a schema that is not there yet should all be waited
        # out: dying here stops scoring until something restarts the worker, and
        # every take recorded meanwhile sits pending. Starting beside a server
        # that is still migrating is the ordinary way to meet the last of those.
            except psycopg.Error as err:
                if not running:
                    break
                log.warning("database not ready (%s) — retrying in %.0fs", err, backoff)
                time.sleep(backoff)
                backoff = min(backoff * 2, MAX_BACKOFF)
    heartbeat.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
