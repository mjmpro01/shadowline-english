"""Reading the word bank's example sentences aloud."""

import os
import shutil
import threading

import psycopg
import pytest
import soundfile as sf

from shadowline.audio import decode_to_mono
from shadowline.pitch import ANALYSIS_RATE, track_pitch
from shadowline.tts import (
    Narrator,
    PiperSpeaker,
    ToneSpeaker,
    audio_key,
    example_hash,
    speaker_from_env,
    synthesize_batch,
)
from tests.conftest import admin_dsn

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg")


def test_the_tone_voice_lasts_longer_for_a_longer_sentence(tmp_path):
    short = ToneSpeaker().synth("Hello there.", tmp_path / "a.wav")
    long = ToneSpeaker().synth("Can I borrow your pen for a minute, please?", tmp_path / "b.wav")
    assert 0.8 < short < long < 5


def test_the_tone_voice_has_a_pitch_to_shadow(tmp_path):
    ToneSpeaker().synth("We had a lovely walk by the river.", tmp_path / "a.wav")
    _, rate = sf.read(tmp_path / "a.wav", dtype="float32")
    assert rate == 22050
    contour = track_pitch(decode_to_mono((tmp_path / "a.wav").read_bytes()), ANALYSIS_RATE)
    assert contour.voiced_frames > len(contour.hz) * 0.4, "most of it is voiced"
    assert 120 < contour.median_hz < 280


def test_the_voice_is_chosen_from_the_environment(monkeypatch, tmp_path):
    monkeypatch.setenv("TTS_ENGINE", "tone")
    assert isinstance(speaker_from_env(), ToneSpeaker)
    monkeypatch.setenv("TTS_ENGINE", "off")
    assert speaker_from_env() is None
    monkeypatch.delenv("TTS_ENGINE")
    monkeypatch.delenv("TTS_VOICE", raising=False)
    assert speaker_from_env() is None
    monkeypatch.setenv("TTS_VOICE", str(tmp_path / "missing.onnx"))
    assert speaker_from_env() is None


def test_a_key_is_safe_for_any_word():
    digest = example_hash("It is in May.")
    assert audio_key("May", digest) == f"wordbank/may-{digest[:8]}.mp3"
    assert audio_key("look after", digest).startswith("wordbank/look-after-")
    assert audio_key("café", digest).startswith("wordbank/caf-")


@pytest.mark.skipif(not os.environ.get("TTS_VOICE"), reason="set TTS_VOICE to a Piper voice to hear it")
def test_the_piper_voice_reads_a_sentence(tmp_path):
    speaker = PiperSpeaker(os.environ["TTS_VOICE"])
    seconds = speaker.synth("Can I borrow your pen for a minute?", tmp_path / "a.wav")
    assert 1 < seconds < 5
    assert speaker.voice.startswith("piper:")


def a_word(db, word, example, level="A1", rank=1):
    db.execute(
        """insert into wordbank (word, pos, level, topic, rank, meaning_vi, example, example_vi)
           values (%s, 'noun', %s, 'everyday', %s, 'nghĩa', %s, 'ví dụ')""",
        (word, level, rank, example),
    )


def audio_of(db, word):
    return db.execute(
        """select a.clip_id, a.example_hash, a.voice, c.kind, c.title, c.captions, c.audio_key,
                  c.duration_seconds, c.end_seconds
           from wordbank_audio a join clips c on c.id = a.clip_id where a.word = %s""",
        (word,),
    ).fetchone()


@needs_ffmpeg
def test_a_sentence_becomes_a_clip_kept_out_of_the_library(db, blobs):
    store, root = blobs
    a_word(db, "pen", "Can I borrow your pen?")
    assert synthesize_batch(db, store, Narrator(ToneSpeaker())) == 1

    clip, digest, voice, kind, title, captions, key, duration, end = audio_of(db, "pen")
    assert kind == "wordbank"
    assert title == "Can I borrow your pen?"
    assert captions == [{"text": "Can I borrow your pen?", "ipa": ""}]
    assert digest == example_hash("Can I borrow your pen?")
    assert voice == "tone"
    assert duration == end and 1 < duration < 4
    assert key == audio_key("pen", digest)
    assert (root / "clips" / key).read_bytes()[:3] in (b"ID3", b"\xff\xfb", b"\xff\xf3")
    decoded = decode_to_mono((root / "clips" / key).read_bytes())
    assert len(decoded) / ANALYSIS_RATE == pytest.approx(duration, abs=0.15)


@needs_ffmpeg
def test_reading_again_does_nothing(db, blobs):
    store, _ = blobs
    a_word(db, "pen", "Can I borrow your pen?")
    narrator = Narrator(ToneSpeaker())
    assert synthesize_batch(db, store, narrator) == 1
    first = audio_of(db, "pen")
    assert synthesize_batch(db, store, narrator) == 0
    assert audio_of(db, "pen") == first


@needs_ffmpeg
def test_an_edited_sentence_is_read_again_and_the_old_clip_stays(db, blobs):
    store, _ = blobs
    a_word(db, "pen", "Can I borrow your pen?")
    narrator = Narrator(ToneSpeaker())
    synthesize_batch(db, store, narrator)
    old = audio_of(db, "pen")[0]

    db.execute("update wordbank set example = 'This pen is out of ink.' where word = 'pen'")
    assert synthesize_batch(db, store, narrator) == 1
    new = audio_of(db, "pen")
    assert new[0] != old
    assert new[4] == "This pen is out of ink."
    assert db.execute("select count(*) from clips where id = %s", (old,)).fetchone()[0] == 1


@needs_ffmpeg
def test_words_a_learner_has_been_given_come_first(db, blobs):
    store, _ = blobs
    for i, word in enumerate(["apple", "bread", "chair"]):
        a_word(db, word, f"The {word} is on the table.", rank=i + 1)
    user = db.execute("insert into users (email) values ('a@example.com') returning id").fetchone()[0]
    db.execute("insert into daily_words (user_id, day, position, word) values (%s, current_date, 1, 'chair')",
               (user,))

    assert synthesize_batch(db, store, Narrator(ToneSpeaker()), limit=1) == 1
    assert audio_of(db, "chair") is not None
    assert audio_of(db, "apple") is None


@needs_ffmpeg
def test_toeic_words_come_after_the_given_ones_and_before_the_rest(db, blobs):
    store, _ = blobs
    for i, word in enumerate(["apple", "bread", "chair"]):
        a_word(db, word, f"The {word} is on the table.", rank=i + 1)
    db.execute("insert into toeic_words (word, topic, position) values ('chair', 'office', 1)")
    user = db.execute("insert into users (email) values ('a@example.com') returning id").fetchone()[0]
    db.execute("insert into daily_words (user_id, day, position, word) values (%s, current_date, 1, 'bread')",
               (user,))

    narrator = Narrator(ToneSpeaker())
    assert synthesize_batch(db, store, narrator, limit=1) == 1
    assert audio_of(db, "bread") is not None
    assert synthesize_batch(db, store, narrator, limit=1) == 1
    assert audio_of(db, "chair") is not None
    assert audio_of(db, "apple") is None


@needs_ffmpeg
def test_only_the_given_words_when_asked(db, blobs):
    store, _ = blobs
    a_word(db, "apple", "An apple a day.", rank=1)
    a_word(db, "bread", "Fresh bread smells good.", rank=2)
    user = db.execute("insert into users (email) values ('a@example.com') returning id").fetchone()[0]
    db.execute("insert into daily_words (user_id, day, position, word) values (%s, current_date, 1, 'bread')",
               (user,))
    narrator = Narrator(ToneSpeaker(), only_given=True)
    assert synthesize_batch(db, store, narrator) == 1
    assert synthesize_batch(db, store, narrator) == 0
    assert audio_of(db, "apple") is None


class Broken:
    voice = "broken"

    def synth(self, text, dest):
        raise RuntimeError("no voice today")


@needs_ffmpeg
def test_a_sentence_that_cannot_be_read_does_not_hold_up_the_rest(db, blobs):
    store, _ = blobs
    a_word(db, "apple", "An apple a day.", rank=1)
    a_word(db, "bread", "Fresh bread smells good.", rank=2)
    narrator = Narrator(Broken())
    assert synthesize_batch(db, store, narrator, limit=1) == 0
    assert narrator.failed == {"apple"}

    narrator.speaker = ToneSpeaker()
    assert synthesize_batch(db, store, narrator, limit=1) == 1
    assert audio_of(db, "bread") is not None
    assert audio_of(db, "apple") is None


@needs_ffmpeg
def test_two_workers_never_read_the_same_sentence(db, blobs):
    store, _ = blobs
    for i in range(6):
        a_word(db, f"word{i}", f"This is sentence number {i}.", rank=i)
    dsn = admin_dsn().rsplit("/", 1)[0] + "/" + db.info.dbname
    counts = []

    def work():
        with psycopg.connect(dsn, autocommit=True) as conn:
            counts.append(synthesize_batch(conn, store, Narrator(ToneSpeaker()), limit=6))

    threads = [threading.Thread(target=work) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sum(counts) == 6
    assert db.execute("select count(*) from clips where kind = 'wordbank'").fetchone()[0] == 6


def test_the_worker_step_is_skipped_without_a_voice(monkeypatch):
    monkeypatch.setenv("TTS_ENGINE", "off")
    assert speaker_from_env() is None
