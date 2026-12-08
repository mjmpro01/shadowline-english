"""Reading the word bank's example sentences aloud.

Each word in the bank has an example sentence, and a learner meets it on the
day the word is theirs: they hear it, write it down from hearing it, and shadow
it. The browser's own voice was all there was, and it differs from phone to
phone and is poor on many. So the worker reads every sentence once, with an
open voice, and keeps it as a clip: a sentence then plays the same everywhere,
and a take of it is scored like a take of any line in the library.

The voice is Piper (`piper-tts`, GPL-3.0, run here and never sent to anyone)
with "Kristin", a US English voice trained on LibriVox recordings, which are
in the public domain. `TTS_VOICE` is the path of its `.onnx` file; the image
downloads it at build time.

`TTS_SCOPE=given` reads only the sentences of words some learner has been
given, not the whole bank: for the end-to-end runs, which empty the database
between tests and would otherwise read three thousand sentences over and over.

`TTS_ENGINE=tone` swaps in a made-up voice: a pitched hum shaped like speech,
one burst a word. It exists for the tests and the end-to-end runs, which need
a sentence to have sound and a contour to score against, and cannot carry a
60 MB voice. `TTS_ENGINE=off` turns the step off.

The worker calls `synthesize_batch` when it has nothing else to do, a few
sentences at a time, so a learner's take is never queued behind it. Words that
a learner has been given come first: their sentences are wanted today.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import subprocess
import tempfile
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np
import psycopg
import soundfile as sf
from psycopg.rows import dict_row

from .storage import Storage

log = logging.getLogger("shadowline.tts")

BATCH = 10
RATE = 22050


class Speaker(Protocol):
    voice: str

    def synth(self, text: str, dest: Path) -> float:
        """Writes `text` read aloud to `dest` as WAV. Returns its length in seconds."""
        ...


def _wav_seconds(path: Path) -> float:
    with wave.open(str(path), "rb") as w:
        return w.getnframes() / float(w.getframerate())


class PiperSpeaker:
    """An open neural voice, run on the CPU."""

    def __init__(self, model: str | Path) -> None:
        try:
            from piper_tts import PiperVoice
        except ImportError:  # piper-tts before 1.9 called itself `piper`
            from piper import PiperVoice
        self._voice = PiperVoice.load(str(model))
        self.voice = "piper:" + Path(model).name.removesuffix(".onnx")

    def synth(self, text: str, dest: Path) -> float:
        with wave.open(str(dest), "wb") as w:
            self._voice.synthesize_wav(text, w)
        return _wav_seconds(dest)


class ToneSpeaker:
    """A stand-in voice for tests: a hum with a speech-like contour.

    One voiced burst per word, a short gap between them, the pitch falling
    across the sentence and lifting on every other word, as a spoken line
    roughly does. Deterministic: the same text gives the same sound.
    """

    voice = "tone"
    WORD = 0.32
    GAP = 0.08
    EDGE = 0.15

    def synth(self, text: str, dest: Path) -> float:
        words = max(1, len(text.split()))
        span = words * (self.WORD + self.GAP)
        total = span + 2 * self.EDGE
        t = np.arange(int(total * RATE)) / RATE
        voiced = t - self.EDGE
        position = np.clip(voiced / span, 0, 1)
        index = np.clip((voiced // (self.WORD + self.GAP)).astype(int), 0, words - 1)
        within = voiced - index * (self.WORD + self.GAP)
        on = (voiced >= 0) & (voiced < span) & (within < self.WORD)

        f0 = 210 - 60 * position + np.where(index % 2 == 0, 25, 0) * np.sin(
            np.pi * np.clip(within / self.WORD, 0, 1)
        )
        phase = 2 * np.pi * np.cumsum(f0) / RATE
        wave_ = sum(np.sin(k * phase) / k for k in range(1, 6))
        envelope = np.where(on, np.sin(np.pi * np.clip(within / self.WORD, 0, 1)) ** 0.5, 0.0)
        audio = (0.3 * wave_ * envelope).astype(np.float32)
        sf.write(dest, audio, RATE, subtype="PCM_16")
        return len(audio) / RATE


def speaker_from_env() -> Speaker | None:
    """The voice this worker reads with, or None when it has none."""
    engine = os.environ.get("TTS_ENGINE", "").strip().lower()
    if engine == "off":
        return None
    if engine == "tone":
        return ToneSpeaker()
    model = os.environ.get("TTS_VOICE", "").strip()
    if not model:
        log.info("no voice for the word bank's sentences (TTS_VOICE is not set)")
        return None
    if not Path(model).is_file():
        log.error("TTS_VOICE %s does not exist — the word bank's sentences will not be read", model)
        return None
    try:
        return PiperSpeaker(model)
    except Exception:
        log.exception("could not load the voice %s — the word bank's sentences will not be read", model)
        return None


def example_hash(example: str) -> str:
    """The same as Postgres' md5(), which the batch compares against."""
    return hashlib.md5(example.encode("utf-8")).hexdigest()


def audio_key(word: str, digest: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", word.lower()).strip("-") or "word"
    return f"wordbank/{slug}-{digest[:8]}.mp3"


def encode_mp3(wav: Path, mp3: Path) -> None:
    """Small enough that three thousand sentences are a few tens of megabytes."""
    result = subprocess.run(
        ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(wav),
         "-ac", "1", "-b:a", "64k", "-f", "mp3", str(mp3)],
        capture_output=True,
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode(errors="replace").strip() or "ffmpeg failed")


@dataclass
class Narrator:
    """A speaker, and the sentences it failed on in this process.

    A sentence that cannot be read is not tried again until the worker
    restarts: otherwise it would come first in every batch, forever, and hold
    up the rest of the bank behind it.
    """

    speaker: Speaker
    failed: set[str]
    # Only the words some learner has been given, not the whole bank.
    only_given: bool

    def __init__(self, speaker: Speaker, only_given: bool = False) -> None:
        self.speaker = speaker
        self.failed = set()
        self.only_given = only_given


def synthesize_batch(conn: psycopg.Connection, blobs: Storage, narrator: Narrator,
                     limit: int = BATCH) -> int:
    """Reads up to `limit` sentences that have no audio, or have stale audio.

    Returns how many were read. Several workers can share the work: the rows
    are taken `for update skip locked`.
    """
    with conn.transaction(), conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            select w.word, w.example, md5(w.example) as hash
            from wordbank w
            left join wordbank_audio a on a.word = w.word
            where (a.word is null or a.example_hash <> md5(w.example))
              and w.word <> all(%s)
              and (not %s or exists (select 1 from daily_words d where d.word = w.word))
            order by exists (select 1 from daily_words d where d.word = w.word) desc,
                     w.level, w.rank, w.word
            limit %s
            for update of w skip locked
            """,
            (list(narrator.failed), narrator.only_given, limit),
        )
        rows = cur.fetchall()
        done = 0
        with tempfile.TemporaryDirectory(prefix="shadowline-tts-") as tmp:
            wav, mp3 = Path(tmp) / "line.wav", Path(tmp) / "line.mp3"
            for row in rows:
                try:
                    seconds = narrator.speaker.synth(row["example"], wav)
                    encode_mp3(wav, mp3)
                    key = audio_key(row["word"], row["hash"])
                    blobs.put("clips", key, mp3, "audio/mpeg")
                except Exception:
                    log.exception("could not read the example of %r", row["word"])
                    narrator.failed.add(row["word"])
                    continue
                clip = cur.execute(
                    """
                    insert into clips (title, captions, audio_key, duration_seconds, end_seconds, kind)
                    values (%s, %s, %s, %s, %s, 'wordbank') returning id
                    """,
                    (row["example"], json.dumps([{"text": row["example"], "ipa": ""}]), key,
                     seconds, seconds),
                ).fetchone()["id"]
                cur.execute(
                    """
                    insert into wordbank_audio (word, clip_id, example_hash, voice)
                    values (%s, %s, %s, %s)
                    on conflict (word) do update
                      set clip_id = excluded.clip_id, example_hash = excluded.example_hash,
                          voice = excluded.voice, created_at = now()
                    """,
                    (row["word"], clip, row["hash"], narrator.speaker.voice),
                )
                done += 1
    if done:
        log.info("read %d example sentences aloud", done)
    return done
