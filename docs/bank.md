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

## In the path

The path's quizzes ask the bank's `gv` questions alongside its words and lines.
They are marked in the browser, as the rest of the path is, so the server sends
each with its answer and explanation.

| Quiz | Bank questions | Drawn from |
| --- | --- | --- |
| A lesson's check | 2 | the lesson's `tags` in `path.json` |
| A stage exam (20 questions) | 8 | every tag of the stage's lessons |
| A placement block (4 questions) | 2 | the stage's level, any tag |

- **The level** is the stage's: A1, A2, B1 or B2, and B2 for Hero. Zero asks
  none, so its placement block keeps 3 words and a line.
- **The order** is `store.BankPick`: questions on the tags that no full test
  uses come first, then the tags' questions that a test does use, then the
  level's others when the tags run short.
- **A wrong one** shows its Vietnamese explanation. Finishing the lesson or exam
  sends its id (`{"kind": "bank", "item": "a1-gv-004"}`), and it becomes a
  `bank` mistake in Ôn lỗi sai. The server keeps only ids of `gv` questions at
  the stage's level.

## In the Arena and the day

- **Arena duels** ask a `grammar` question: one of the bank's `gv` questions at
  the floor's (or the rating's) levels, with the stem's gap shown and 4
  options. It is marked on the server like the other kinds and gets 4 seconds
  more (`arena.GrammarExtra`). Floors 1–2 never ask one; floors 26 and up ask it
  twice as often. A wrong answer shows the explanation and becomes a `bank`
  mistake from `duel`.
- **Câu hỏi hôm nay** (`GET`/`POST /api/today/question`, table
  `daily_questions`, migration `00067`): one bank question a day on the Today
  card, at the path's level (A1 before a path is chosen; B2 for Hero), never one
  asked in the last 60 days while others are left. It is answered once: the
  answer and the explanation come back only then. Right is 1 point
  (`daily_question`); wrong is a `bank` mistake from `daily`. A question removed
  from the bank by a reseed is drawn again if it was not answered.
- **Từ mới hôm nay** ends its quiz with one `vocab` question of the bank whose
  answer is one of the day's words, when one is (`bank` in `GET
  /api/daily-words`). A wrong one is sent with the finish (`wrong`) and becomes a
  `bank` mistake from `daily`.

## Luyện đề TOEIC (`toeic.json`)

Twelve **mini tests of 50 questions**, 30 minutes each, and three full tests (below), in the seven parts of the
TOEIC Listening and Reading test and in its proportions. They were written for
Shadowline: none of them is taken from ETS's books or from another site. They
are seeded with the levels (level `TOEIC`, migration `00066_bank_toeic`).

| Part | Item type | Per test |
| --- | --- | --- |
| 1 Photographs | `p1`: a photo, four statements heard | 3 |
| 2 Question–response | `p2`: a question and three replies heard | 7 |
| 3 Conversations | `listening`, 3 questions a set | 3 sets |
| 4 Talks | `listening`, 3 questions a set | 2 sets |
| 5 Incomplete sentences | `gv` | 12 |
| 6 Text completion | `p6`: a text with gaps `[1]`–`[4]` | 1 text |
| 7 Reading | `reading`, 2 to 4 questions a text | 9 questions |

That is 25 questions to listen to and 25 to read. Ids are `toeic-p<part>-<n>`;
`bank.Parse` checks every part's counts (`bank.ToeicParts`).

- **Heard, not shown.** As in the real test, parts 1 and 2's statements and
  replies are only heard: the test sends their options as letters. Their
  `lines` are what the worker reads (the options with their letters, the
  replies in the second voice), and the result shows them.
- **Each recording plays once**, unless the learner ticks "luyện tập" before
  starting, which allows replays.
- **Photos** are `app/public/toeic/p1/<item id>.webp` (4:3, 640 × 480 or
  larger). Until a photo is there, its scene is shown in words. Prompts to make
  them are in `docs/toeic-photo-prompts.md`: an original scene, no text, logos
  or real people.
- **The score is an estimate** (`bank.MarkTOEIC`): each half's right answers
  out of 25 read off a table to 5–495, the total 10–990. ETS's conversion is
  not published and changes with each form, so the app always says "ước tính".
- Part 5 sentences answered wrong become `bank` mistakes for Ôn lỗi sai.

### Full tests

Three **full tests of 200 questions** (`toeic-full-1`…`3`, `"form": "full"`,
120 minutes) follow the real test's shape (`bank.ToeicFullParts`):

| Part | Per test |
| --- | --- |
| 1 | 6 photos |
| 2 | 25 questions |
| 3 | 13 conversations × 3 |
| 4 | 10 talks × 3 |
| 5 | 30 sentences |
| 6 | 4 texts × 4 gaps |
| 7 | 10 single texts (29 questions), 2 double and 3 triple sets of 5 |

- **Multiple-passage sets** are `reading` items with `texts` (two or three
  `{kind, title, text}`) in place of `text`, and exactly five questions; only
  a full test may have them. The app shows the texts stacked, numbered, beside
  the questions.
- **By half.** A learner can take the whole test, or only its Listening (parts
  1–4, 45 minutes) or Reading (parts 5–7, 75 minutes). `finish` then carries
  `"half": "listening"` or `"reading"`: only that half's answers are accepted
  (`test.badSheet` otherwise), only its parts are marked and shown, and its
  estimate stands alone (5–495), with no total out of 990. A half on a mini
  test is refused (`test.badHalf`).
- **The list** shows a full test's best whole score (`best`), and its best
  Listening and best Reading from whole tests or halves (`bestListening`,
  `bestReading`).
- Ids carry on from the minis (`toeic-p1-37`…, `toeic-p5-145`…); the worker
  reads their recordings like the minis', by item type.

## Luyện theo Part

Luyện riêng từng Part của TOEIC, lấy từ các mục TOEIC của ngân hàng (cũng là các mục của đề). Mở ở **Luyện đề → TOEIC → Luyện theo Part**.

- **Một lượt:**

  | Part | Số mục mỗi lượt |
  | --- | --- |
  | 1 | 6 tranh |
  | 2 | 10 câu |
  | 3 | 3 đoạn hội thoại |
  | 4 | 3 bài nói |
  | 5 | 15 câu |
  | 6 | 2 đoạn văn |
  | 7 | đủ ít nhất 8 câu hỏi |

  Lượt mới lấy các mục chưa làm trước (ngẫu nhiên), rồi các mục làm lâu nhất.
- **Chấm:** từng mục được chấm ngay khi bấm "Kiểm tra", hiện đáp án, giải thích và lời thoại (Part 1–4). Bản ghi âm nghe lại bao nhiêu lần cũng được.
- **Câu sai:**
  - mục nào lần gần nhất làm sai sẽ chờ ở "Làm lại câu sai" của Part đó, cho đến khi làm đúng;
  - câu Part 5 sai cũng vào Ôn lỗi sai, nguồn "Luyện Part" (`toeic_part`).
- **Điểm:** lượt đầu tiên làm xong mỗi ngày được +5 điểm.
- **Lưu trữ:** migration `00070`, gồm `toeic_practice` (mỗi lượt), `toeic_practice_checks` (mỗi mục đã chấm, nên tải lại trang vẫn làm tiếp được) và `toeic_practice_items` (kết quả của người học với từng mục).
- **API:**
  - `GET /api/toeic-practice`;
  - `POST /api/toeic-practice` với `{part, mode: "new"|"wrong"}`;
  - `GET /api/toeic-practice/{id}`;
  - `POST /api/toeic-practice/{id}/check` với `{item, answers}`.
