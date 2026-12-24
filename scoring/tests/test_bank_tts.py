"""Reading the question bank's listening scripts aloud."""

import json
import shutil

import pytest

from shadowline.audio import decode_to_mono
from shadowline.pitch import ANALYSIS_RATE
from shadowline.tts import Narrator, ToneSpeaker, second_speaker_from_env, synthesize_bank

needs_ffmpeg = pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="needs ffmpeg")

LINES = [
    {"speaker": "A", "name": "Waiter", "text": "Hello! What would you like?"},
    {"speaker": "B", "name": "Lan", "text": "A hot chocolate, please."},
    {"speaker": "A", "name": "Waiter", "text": "Small or large?"},
]


def a_script(db, item_id="a1-ls-01", lines=LINES, level="A1", position=1):
    content = {"id": item_id, "type": "listening", "title": "At the café", "lines": lines, "questions": []}
    db.execute(
        """insert into bank_items (id, level, type, content, position) values (%s, %s, 'listening', %s, %s)
           on conflict (id) do update set content = excluded.content""",
        (item_id, level, json.dumps(content), position),
    )


def audio_of(db, item_id):
    return db.execute(
        """select a.clip_id, a.voice, c.kind, c.title, c.captions, c.audio_key, c.duration_seconds
           from bank_audio a join clips c on c.id = a.clip_id where a.item_id = %s""",
        (item_id,),
    ).fetchone()


def two_voices():
    return Narrator(ToneSpeaker(), speaker_b=ToneSpeaker(pitch=0.72))


@needs_ffmpeg
def test_a_script_becomes_one_recording_in_two_voices(db, blobs):
    store, root = blobs
    a_script(db)
    assert synthesize_bank(db, store, two_voices()) == 1

    clip, voice, kind, title, captions, key, duration = audio_of(db, "a1-ls-01")
    assert kind == "bank" and title == "At the café"
    assert voice == "tone+tone:0.72"
    assert [c["text"] for c in captions] == [line["text"] for line in LINES]
    # Three lines and two pauses: longer than the lines alone.
    alone = sum(ToneSpeaker().synth(line["text"], root / f"x{i}.wav") for i, line in enumerate(LINES))
    assert duration == pytest.approx(alone + 2 * 0.6, abs=0.05)
    decoded = decode_to_mono((root / "clips" / key).read_bytes())
    assert len(decoded) / ANALYSIS_RATE == pytest.approx(duration, abs=0.15)
    # Not in the library.
    assert db.execute("select count(*) from clips where kind = 'library'").fetchone()[0] == 0


@needs_ffmpeg
def test_a_script_is_read_once_and_again_when_it_changes(db, blobs):
    store, _ = blobs
    a_script(db)
    narrator = two_voices()
    assert synthesize_bank(db, store, narrator) == 1
    assert synthesize_bank(db, store, narrator) == 0
    first = audio_of(db, "a1-ls-01")[0]

    a_script(db, lines=LINES + [{"speaker": "B", "name": "Lan", "text": "Large, please."}])
    assert synthesize_bank(db, store, narrator) == 1
    assert audio_of(db, "a1-ls-01")[0] != first


@needs_ffmpeg
def test_without_a_second_voice_both_are_read_in_the_first(db, blobs):
    store, _ = blobs
    a_script(db)
    assert synthesize_bank(db, store, Narrator(ToneSpeaker())) == 1
    assert audio_of(db, "a1-ls-01")[1] == "tone"


def test_the_second_voice_is_chosen_from_the_environment(monkeypatch, tmp_path):
    monkeypatch.setenv("TTS_ENGINE", "tone")
    assert second_speaker_from_env().voice == "tone:0.72"
    monkeypatch.setenv("TTS_ENGINE", "off")
    assert second_speaker_from_env() is None
    monkeypatch.delenv("TTS_ENGINE")
    monkeypatch.setenv("TTS_VOICE_B", str(tmp_path / "missing.onnx"))
    assert second_speaker_from_env() is None
