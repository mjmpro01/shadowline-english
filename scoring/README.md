# Shadowline scoring worker

Scores recorded takes against the clip they shadow. Claims jobs from the
Postgres table the Go API writes them to, reads both recordings from object
storage, and writes the score and contour back.

```bash
pip install -r requirements-dev.txt
DATABASE_URL=postgres://... DISK_ROOT=/var/lib/shadowline/blobs python -m shadowline.worker
```

Needs `ffmpeg` on the path. `docker compose up` in `../server` runs it alongside
the API.

## Tests

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres pytest
```

The scoring tests run without a database; the worker tests create one of their
own and apply the Go server's migration file directly, rather than keeping a
copy of the schema that would drift.

## Did they say it?

The four metrics are prosody: where the pitch goes, where the stress lands, how
much the voice moves. None of them looks at what was actually said, which meant
a learner could hum the melody of a line and score ninety on it.

So the take is transcribed with the same Whisper the cutter uses, matched
against the clip's own caption, and the result goes back two ways: the headline
score is scaled by how much of the line came through, and `analysis.words`
carries the line word by word with a flag for each. "You dropped 'about'" is
something to act on; "82%" is not.

`shadowline/words.py` is the matching, and it is written around one fact: a
transcriber is not a phonetician. A word marked unheard is a word Whisper did
not hear, which is evidence and not a verdict — the screens say it that way,
and every judgement call in that file goes towards letting a word through. An
empty transcript is not a score of zero, because an empty transcript is a quiet
room at least as often as it is silence.

The floor is `words.FLOOR`: saying none of the line keeps 40% of the prosody
score rather than none of it. The four metrics did measure something real, and
a transcriber that heard the wrong words is sometimes a transcriber that was
wrong.

**This changed what the headline number means.** A take scored before this
existed and one scored after are not on the same scale, and a history that
spans the change has a step in it. The old number was wrong — it said a hum was
a good delivery — and there is no way to restate the old takes, because their
recordings were never transcribed.

The model is loaded lazily and at most twice: two failures before it has ever
produced anything are taken as "there is no model on this machine", and the
worker stops asking rather than spending ten seconds per take on a check that
was never going to happen. `WORD_CHECK=0` turns it off outright, for a
deployment that would rather not carry a few hundred megabytes of model per
scoring replica.

## Generous by design

What `compare.py` measures and what a learner is shown are two layers, and
only the second is meant to change. The four metrics stay pinned to the
archived browser scorer (see below); `shadowline/ease.py` turns them into the
mark:

- every score — the headline and each of the four — is lifted along one
  curve, `100 · (raw/100) ** 0.4`. Raw 50 is shown as 76, 60 as 82, 80 as 91;
  0 and 100 stay put, and a better take always still scores higher;
- hearing 80% of the line counts as all of it;
- the word check forgives what a transcriber writes differently: a letter off
  a long word ("walkin'"), contractions and their long form ("it's" / "it
  is", "gonna" / "going to"), digits and number words. Short words still have
  to match exactly.

Saying the line is still the point. A hummed take keeps 40% of its eased
score, so a tune with no words stays low.

Shadowing is practice, and the old scale put a decent take at 55–65, below
the gold band at 75 — a number telling people who did the thing that they had
not. The raw scale is kept on every take under `analysis.raw`, so the marking
can be tuned again without a single recording.

### Marking the history again

`takes.scoring_version` says which rules marked a take (`ease.SCORING_VERSION`,
now 2). Whenever its queue is empty, the worker marks a batch of older takes
again from what they stored — the four metrics and the words heard — with
`shadowline/rescore.py`. No recording, no transcriber, no manual step: after a
deploy the backlog drains on its own, new takes always first, and replicas
share it through `for update skip locked`. Change the marking, raise the
version, and the whole history follows.

## Reading the word bank aloud

When there is nothing to score or mark again, the worker reads a few of the word
bank's example sentences aloud (`shadowline/tts.py`), today's words first, and
keeps each as a clip of kind `wordbank`: learners hear it, write it down and
shadow it, and a take of it is scored like any other. The voice is Piper's
"Kristin" (public domain), downloaded by the Dockerfile; `piper-tts` is GPL-3.0
and only ever runs here. `TTS_ENGINE=tone` is a stand-in voice for the tests,
`TTS_ENGINE=off` turns it off. See `docs/wordbank.md`.

## Parity with the browser

This worker replaces `app/src/lib/dsp/`, which scored takes in the browser. The
risk in that swap is silence: a take scored 82 there and 74 here would leave a
learner's practice history incomparable, and nothing on screen would say the
measuring stick had moved.

So the algorithm is **ported, not replaced**. Praat (via parselmouth) is a
better pitch tracker than the YIN implementation here, and switching to it would
have changed every score in every history. What is here is the same YIN, the same
semitone normalisation, the same banded DTW and the same four formulas.

`tests/fixtures/` holds synthesised tones with known melodies and the scores the
TypeScript produced for them, written by `app/test/fixtures.gen.test.ts`.
`tests/test_parity.py` asserts this worker reproduces all of them — currently
every metric of every case, exactly, not within a tolerance.

Parity alone would pass if both implementations were wrong in the same way, so
`tests/test_properties.py` separately asserts what the scores are supposed to
mean: an identical delivery is 100, the same melody an octave down is still 100,
a monotone reading of a melodic line is marked down, a slow take keeps its
intonation and loses rhythm.

## What the scores measure

- **Intonation** — mean semitone distance between the contours on a shared time
  axis. Measured on shape rather than on the warped alignment, so a monotone
  reading cannot hide behind time warping.
- **Rhythm** — how far the alignment wandered from the diagonal, plus how closely
  the two utterances match in length.
- **Stress** — correlation of the two loudness envelopes at the aligned points.
- **Variation** — the ratio of the two pitch ranges (10th–90th percentile).

Both contours are in semitones around each speaker's own median, so a low voice
shadowing a high one is judged on delivery, not register.

## A limitation worth stating

The pitch tracker degrades sharply with background noise: at around 35% noise it
loses a quarter of its voiced frames and Intonation collapses. A learner
recording in a loud room is marked down for a recording the app genuinely cannot
measure. `test_heavy_noise_degrades_the_measurement_rather_than_faking_one` pins
this so it is a known limit rather than a surprise.

## Failure, and what the learner sees

A take that cannot be scored is not given a score. `queue.fail` retries three
times — enough to cover a worker crashing mid-job — and then marks the take
`failed` with the reason, which the Practice and Analysis screens show. The
alternative, leaving it `pending`, is a screen that says "Measuring your pitch…"
forever.

A recording with no speech in it, and a clip whose source audio has gone missing,
both land here. Neither is a bad delivery, and neither gets a number.

If the database goes away the worker waits and reconnects rather than exiting:
stopping would leave every take recorded in the meantime sitting pending until
something restarted it.

## Scaling

One replica scores roughly one take a second — a six-second clip measures in
about 200ms — so worker CPU, not message throughput, is the limit worth
watching. Add replicas until `select count(*) from scoring_jobs where state =
'queued'` stops growing. See `../server/README.md` for why the queue is a table
and not Kafka.

## Layout

```
shadowline/pitch.py     YIN pitch tracking, ported from the browser
shadowline/compare.py   DTW and the four metrics
shadowline/ease.py      the generous scale the learner is shown
shadowline/rescore.py   marking older takes again from what they stored
shadowline/tts.py       reading the word bank's example sentences aloud (Piper)
shadowline/words.py     did they say the line, not just the tune
shadowline/audio.py     ffmpeg: whatever the browser recorded -> mono 8kHz
shadowline/queue.py     claim / complete / fail, against the Postgres table
shadowline/storage.py   reading audio from S3/MinIO or from a directory
shadowline/worker.py    the loop
shadowline/ipa.py       CMUdict -> IPA, for transcripts and word lookups
shadowline/gloss.py     what a tapped word means, and which source said so
shadowline/dictionary.py  Merriam-Webster's Learner's Dictionary
shadowline/glossqueue.py  claim / complete / fail, for lookups
shadowline/glosser.py   the lookup loop
shadowline/seedwords.py   filling the cache before anybody taps anything
shadowline/data/        the 12,000 commonest words, and a definition for most
reference/              the archived TypeScript scorer, for the fixtures
```

## Looking words up

`python -m shadowline.glosser` answers "what does this word mean" for words a
learner taps in a caption. The pronunciation is a CMUdict lookup — free,
offline, the same every run. The meaning is asked for in order, cheapest first:

1. **Merriam-Webster's Learner's Dictionary** (`DICTIONARY_API_KEY`). Free for
   non-commercial use at 1,000 lookups a day, and the one dictionary written
   for people learning English rather than for people who already have it.
2. **The Claude API** (`ANTHROPIC_API_KEY`, `GLOSS_MODEL`), for the words it has
   no entry for — `gonna`, names, anything coined recently — and the only source
   that reads the sentence the word was tapped in.

```bash
DATABASE_URL=postgres://... \
DICTIONARY_API_KEY=... ANTHROPIC_API_KEY=sk-ant-... \
  python -m shadowline.glosser
```

Both keys are optional and the worker says at startup which ones it has. With
neither, words get their pronunciation and no meaning, which is what the browser
tests run against. A gloss is written once and read for ever, so the model is
priced per distinct word that reaches it — about $0.002 on the default model,
a fifth of that on `claude-haiku-4-5`.

### Seeding the cache

An empty cache means the first learner to tap each word waits for it — which,
at the start, is every word. Two files ship beside the worker:

- `shadowline/data/common_words.txt` — the 12,000 commonest English words in
  frequency order, every one of them in CMUdict.
- `shadowline/data/glosses.tsv` — a definition for 10,761 of them: the
  FreeTalk Dictionary, plus the contractions and possessives written in
  `tools/contractions.py` because no dictionary we found files a word with an
  apostrophe in it, and `it's`, `don't` and `i'm` are what captions of real
  speech are made of.

```bash
python -m shadowline.seedwords               # 12,000 pronunciations + 10,761 definitions
python -m shadowline.seedwords --meanings    # queue the ~1,200 left, which need a key
python -m shadowline.seedwords --meanings --limit 2000
```

The first line takes about a second, needs no key and touches no network. It is
what the browser tests run, and what `docker compose` deployments should run
once before opening the doors.

**Licence.** Those definitions are **CC BY-NC 4.0**: free for personal and
research use, and a product that makes money needs a licence from
freetalk.fun. The app credits the source under every definition it wrote,
because attribution is a condition rather than a courtesy, and
`shadowline/data/FREETALK_LICENSE` travels with the data. If that does not
suit:

```bash
python -m shadowline.seedwords --requeue-source freetalk
```

sends every one of those words back through Merriam-Webster and the model, and
the file can then be deleted. The old meaning stays until the new one lands, so
nothing goes blank in front of a learner while the queue drains.

Meanings produced by the paid sources only have to be produced once, by
anybody:

```bash
python -m shadowline.seedwords --export data/glosses.tsv   # after the glosser has run
python -m shadowline.seedwords --import data/glosses.tsv   # anywhere else, instantly
```

`--requeue-empty` is the one to run after turning a key on. A glosser with no
source of meanings still answers taps — it writes the pronunciation and settles
the word, because the alternative is a popup that spins for ever — so words met
during that time need asking about again.

`tools/build_wordlist.py` rebuilds the word list from `wordfreq` and
`tools/build_seed_glosses.py` rebuilds the definitions from a
freetalk-dictionary-v1 checkout. Both are checked in rather than generated at
runtime, so seeding needs nothing but this repository and two deployments a
year apart hold the same words.

WordNet was tried first and measured: 93% coverage, and unusable at the top of
the frequency list, where it indexes chemical symbols and state abbreviations
as ordinary words. It defines `was` as a state in the Pacific northwest and
`be` as a brittle grey metal. The reasoning is in
`tools/build_seed_glosses.py`.

`python -m shadowline.dictionary <word>` prints Merriam-Webster's raw answer
beside what the parser made of it. It exists because the network this was
written on blocks `dictionaryapi.com`: the parsing follows their published JSON
shape rather than a response anybody here had seen, and one command against a
real key settles it. Being wrong about the shape costs a fall-through to the
model and nothing else — every unexpected shape, missing field and network
error returns "no definition from here" rather than raising.

Why not Oxford: no free plan any more. A 500-call sandbox to evaluate with, 403
on v2 for free accounts, then £50 a month billed annually. Why not the keyless
`dictionaryapi.dev`: its own status page reports 93.8% uptime over thirty days
and a seven-day mean response of twenty-one seconds. The full design is in
`../server/README.md`.
