"""Listening to a spoken answer, against a real database and real files."""

import shutil
from pathlib import Path

import pytest

from shadowline.queue import MAX_ATTEMPTS
from shadowline.speaking import FixedTranscriber, claim, listen_once, transcriber_from_env

FIXTURES = Path(__file__).parent / "fixtures"

LINE = "Guided tours begin every hour at the main entrance."


class Broken:
    def transcribe(self, path):
        raise RuntimeError("the model fell over")


def seed(conn, root: Path, *, line="", audio="identical.take.wav"):
    user = conn.execute(
        "insert into users (email, name) values ('learner@example.com', 'Learner') returning id"
    ).fetchone()[0]
    key = "speaking/one/audio.wav"
    if audio:
        (root / "takes/speaking/one").mkdir(parents=True, exist_ok=True)
        shutil.copy(FIXTURES / audio, root / "takes" / key)
    return conn.execute(
        """insert into speakings (user_id, task, kind, title, prompt, line, audio_key)
           values (%s, 'a-task', %s, 'A task', 'Say it', %s, %s) returning id""",
        (user, "read" if line else "photo", line, key),
    ).fetchone()[0]


def row(conn, id):
    return conn.execute(
        "select status, error, seconds, transcript, words, attempts from speakings where id = %s", (id,)
    ).fetchone()


def test_an_answer_is_written_down(db, blobs, tmp_path):
    store, root = blobs
    id = seed(db, root)
    assert listen_once(db, store, FixedTranscriber("I see many fruit"), tmp_path)
    status, error, seconds, transcript, words, _ = row(db, id)
    assert (status, error, transcript, words) == ("heard", "", "I see many fruit", None)
    assert seconds > 0.5
    assert not listen_once(db, store, FixedTranscriber("again"), tmp_path), "it was heard once already"
    assert not list(tmp_path.glob("speaking-*")), "the recording is left behind"


def test_a_text_read_aloud_says_which_words_were_heard(db, blobs, tmp_path):
    store, root = blobs
    id = seed(db, root, line=LINE)
    listen_once(db, store, FixedTranscriber("guided tours begin every hour at the main"), tmp_path)
    status, _, _, _, words, _ = row(db, id)
    assert status == "heard"
    assert words["missed"] == ["entrance"]
    assert words["accuracy"] == pytest.approx(8 / 9, abs=0.001)
    assert words["line"][-1] == {"text": "entrance.", "heard": False}


@pytest.mark.parametrize(
    "audio, transcriber, code",
    [
        ("identical.take.wav", FixedTranscriber(""), "silent"),
        ("identical.take.wav", None, "noTranscriber"),
        (None, FixedTranscriber("hello"), "unreadable"),
    ],
)
def test_what_cannot_be_marked_says_why_at_once(db, blobs, tmp_path, audio, transcriber, code):
    store, root = blobs
    id = seed(db, root, audio=audio)
    listen_once(db, store, transcriber, tmp_path)
    assert row(db, id)[:2] == ("failed", code)


def test_a_failure_is_tried_again_and_then_given_up(db, blobs, tmp_path):
    store, root = blobs
    id = seed(db, root)
    for attempt in range(1, MAX_ATTEMPTS + 1):
        assert listen_once(db, store, Broken(), tmp_path)
        assert row(db, id)[0] == "pending"
        assert row(db, id)[5] == attempt
    assert not listen_once(db, store, Broken(), tmp_path)
    assert row(db, id)[:2] == ("failed", "error")


def test_one_worker_at_a_time(db, blobs):
    _, root = blobs
    seed(db, root)
    assert claim(db) is not None
    assert claim(db) is None
    db.execute("update speakings set locked_at = now() - interval '10 minutes'")
    assert claim(db).attempts == 2, "a worker that died lets go of it"


def test_the_browser_tests_choose_what_is_heard(monkeypatch):
    whisper = object()
    monkeypatch.delenv("SPEAKING_HEARD", raising=False)
    assert transcriber_from_env(whisper) is whisper
    monkeypatch.setenv("SPEAKING_HEARD", "hello there")
    assert transcriber_from_env(None).text == "hello there"
