"""Listening to the answers of Luyện nói.

A learner answers a speaking task out loud — reads a text, describes a photo,
answers a question — and this writes down what was said. It does not mark: the
API does, from what is left here (server/internal/api/speaking.go). A text read
aloud comes with which of its words were heard, matched the way a take's are.

The row in ``speakings`` is its own queue: pending until it has been listened
to, claimed with ``for update skip locked`` like the others. The transcriber is
the scoring worker's own Whisper, which is why this runs there: the model is
hundreds of megabytes, and it is already loaded.

What Whisper writes is evidence of what was said, not of how. Nothing here
measures pronunciation, and the screens do not claim it does.
"""

from __future__ import annotations

import json
import logging
import os
import time
from dataclasses import dataclass
from pathlib import Path

import psycopg
import soundfile as sf
from psycopg.rows import dict_row

from . import telemetry
from .audio import DecodeError, decode_to_mono
from .queue import MAX_ATTEMPTS, STALE_AFTER, missed_words
from .storage import ObjectMissing, Storage
from .transcribe import Transcriber, Transcription, Word
from .words import check

log = logging.getLogger("shadowline.speaking")

# Whisper listens at 16 kHz.
RATE = 16_000

# The longest task is 45 seconds and the app stops recording there. Anything
# past this is a file somebody sent by hand, and is not listened to.
MAX_SECONDS = 90


@dataclass
class Answer:
    id: str
    attempts: int
    audio_key: str
    # The text that was to be read aloud, "" for the other kinds.
    line: str


class Rejected(Exception):
    """The recording can never be marked; ``code`` is the reason the app shows."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class FixedTranscriber:
    """Hears the same words in every recording. For the browser tests, whose
    microphone plays a melody rather than speech."""

    def __init__(self, text: str) -> None:
        self.text = text

    def transcribe(self, path: Path) -> Transcription:
        return Transcription(language="en", words=[Word(0.0, 0.1, w) for w in self.text.split()])


def transcriber_from_env(whisper: Transcriber | None) -> Transcriber | None:
    """The scoring worker's Whisper, unless SPEAKING_HEARD says what to hear."""
    fixed = os.environ.get("SPEAKING_HEARD", "").strip()
    return FixedTranscriber(fixed) if fixed else whisper


def claim(conn: psycopg.Connection) -> Answer | None:
    """The answer waiting longest, claimed. None when there is none."""
    with conn.transaction(), conn.cursor(row_factory=dict_row) as cur:
        # Claimed as often as it may be and still pending: each worker that
        # took it died on it.
        cur.execute(
            """
            update speakings set status = 'failed', error = 'error'
            where status = 'pending' and attempts >= %s
              and (locked_at is null or locked_at < now() - %s::interval)
            """,
            (MAX_ATTEMPTS, STALE_AFTER),
        )
        cur.execute(
            """
            update speakings set attempts = attempts + 1, locked_at = now()
            where id = (
                select id from speakings
                where status = 'pending' and attempts < %s
                  and (locked_at is null or locked_at < now() - %s::interval)
                order by created_at
                for update skip locked
                limit 1
            )
            returning id, attempts, audio_key, line
            """,
            (MAX_ATTEMPTS, STALE_AFTER),
        )
        row = cur.fetchone()
    if row is None:
        return None
    return Answer(id=str(row["id"]), attempts=row["attempts"], audio_key=row["audio_key"], line=row["line"])


def hear(answer: Answer, blobs: Storage, transcriber: Transcriber | None, workdir: Path) -> tuple[float, str, dict | None]:
    """How long the answer is, what was said, and which words of the text to
    read were heard (None when there was no text)."""
    if transcriber is None:
        raise Rejected("noTranscriber")
    try:
        samples = decode_to_mono(blobs.get("takes", answer.audio_key), RATE)[: MAX_SECONDS * RATE]
    except (ObjectMissing, DecodeError) as err:
        log.warning("spoken answer %s cannot be read: %s", answer.id, err)
        raise Rejected("unreadable") from err

    path = workdir / f"speaking-{answer.id}.wav"
    try:
        sf.write(path, samples, RATE)
        heard = [word.text for word in transcriber.transcribe(path).words]
    finally:
        path.unlink(missing_ok=True)
    if not heard:
        raise Rejected("silent")

    words = None
    if answer.line:
        result = check(answer.line, heard)
        assert result is not None, "a text to read has words in it"
        words = result.as_json()
        words["missed"] = missed_words({"words": words})
    return len(samples) / RATE, " ".join(heard), words


def listen_once(conn: psycopg.Connection, blobs: Storage, transcriber: Transcriber | None, workdir: Path) -> bool:
    """Listens to one answer. Returns False when none was waiting."""
    answer = claim(conn)
    if answer is None:
        return False
    started = time.monotonic()
    with telemetry.track_job("scoring", {"job.type": "speaking", "speaking_id": answer.id}) as traced:
        try:
            seconds, transcript, words = hear(answer, blobs, transcriber, workdir)
        except Rejected as err:
            traced["status"] = "rejected"
            conn.execute(
                "update speakings set status = 'failed', error = %s, locked_at = null where id = %s",
                (err.code, answer.id),
            )
            return True
        except Exception:
            traced["status"] = "error"
            log.exception("spoken answer %s failed unexpectedly", answer.id)
            # Let go to be tried again; claim() gives up after enough tries.
            conn.execute("update speakings set locked_at = null where id = %s", (answer.id,))
            return True
        conn.execute(
            """
            update speakings
            set status = 'heard', seconds = %s, transcript = %s, words = %s, locked_at = null
            where id = %s
            """,
            (seconds, transcript, json.dumps(words) if words is not None else None, answer.id),
        )
        log.info("heard spoken answer %s: %.0fs of speech in %.1fs", answer.id, seconds, time.monotonic() - started)
    return True
