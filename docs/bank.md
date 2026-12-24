# Ngân hàng đề (the question bank)

One bank of questions by level, **A1, A2, B1 and B2**, in four skills. Every
feature that asks about English, rather than about one word, draws from it.

| Type | Per level | What it is |
| --- | --- | --- |
| `gv`: grammar & vocabulary | about 90 | A sentence with one `___`, four options, the answer, a Vietnamese explanation, a `skill` (`grammar` or `vocab`) and a `tag` (the grammar point or topic: `present-simple`, `prepositions-time`, `collocations`…). |
| `reading` | 6 | A passage (a note, an email, a notice, an article…) with 5 questions: multiple choice, or True / False / Not given. |
| `listening` | 6 | A dialogue or announcement of 4–10 lines, two speakers at most, read aloud by the worker, with 5 questions. |
| `speaking` | 16 | 12 sentences to read aloud (`read`), and 4 questions to answer aloud (`answer`), each with a model answer and its keywords. |

Each level also has **3 full tests** of 20 grammar/vocabulary items, a reading,
a listening and 4 speaking items: about 20–30 minutes. They use about 60% of
the bank; the rest is for the other features (below), so they do not simply
repeat the tests.

## The files

`server/internal/db/data/bank/{a1,a2,b1,b2}.json`, written for Shadowline and
reviewable here. Ids are stable (`a2-gv-017`, `b1-rd-03`, `b1-rd-03-q2`), so
mistakes and attempts survive an edit.

The server checks every file when it starts (`internal/bank`, `bank.Parse`), and
refuses one that breaks a rule:

- ids are unique, of the level, and a test lists only items of its level, each
  in one test at most;
- a grammar item has exactly one `___`, four distinct options and its answer
  among them;
- every explanation is in Vietnamese;
- a passage or script has its 5 questions; a script's speakers are `A` and `B`;
- an answer prompt's keywords are all in its model answer.

`db/seed_bank.go` loads the files into `bank_items` and `bank_tests` once per
version of them, the same way as the path (`seed_path.go`): an item taken out
of the files goes, with its audio; attempts keep the answers given.

To add an item, add it to its level's file with the next free id; to add a
test, list 20 grammar items, a reading, a listening and 4 speaking items that
no other test uses.

## Listening

The worker reads every script aloud once (`scoring/shadowline/tts.py`,
`synthesize_bank`): one recording each, the lines 0.6 s apart, speaker A in
"Kristin" and speaker B in **"Joe"**. Both are open Piper voices: Kristin is
trained on public-domain LibriVox recordings, Joe is CC0. The image downloads
both (`TTS_VOICE`, `TTS_VOICE_B`). Each recording is a clip of kind `bank`,
kept out of the library, linked from `bank_audio` with the script's hash, so an
edited script is read again. Until a script has its recording, the browser
reads it in its own voices. A recording can be played twice in a test.

## Đề thi (`/tests`)

From Luyện tập, and from each stage of the path ("Thi thử A2").

- **The test** (`/tests/:id`): the four parts in any order, a countdown that
  hands the test in at zero, the answers kept for the visit
  (`sessionStorage`), so a reload loses nothing.
- **Marking** is the server's (`bank.Mark`): each part in percent, the total
  their average. Speaking counts only where the browser could listen
  (the words of a sentence heard, or the keywords of an answer); otherwise it is
  left out of the total, not marked zero. **70 passes** ("Đạt A2"); within 20
  points of it is "Gần đạt".
- **The result** shows each part, the grammar points to go over, and every
  answer with its explanation and the listening script. Attempts are kept
  (`bank_attempts`); a finish sent twice is one attempt.
- The day's first test finished is worth **15 points**.
- **Ôn lỗi sai:** grammar and vocabulary items answered wrong become `bank`
  mistakes (source `test`), asked again as they were, with the explanation
  after answering.

API: `GET /api/bank/tests`, `GET /api/bank/tests/{id}` (no answers),
`POST /api/bank/tests/{id}/finish`, `GET /api/bank/attempts/{id}`.
