import type { BankWord, DailyWords, DuelQuestion } from '../repository'

/** A quiz question about one of the day's words, with its answer beside it. */
export interface QuizQuestion extends DuelQuestion {
  word: string
  answer: string
  /** A question about what a whole line means, not a word. */
  line?: boolean
  /** A bank question: its id, and why its answer is right. */
  bank?: string
  explain?: string
}

/** The gap a cloze sentence has where its word was. */
export const GAP = '_____'

/** The example with the word blanked, or null when the example only has
 *  another form of it ("flowers" for "flower") — a blank that the answer
 *  would not fill. */
export function blank(example: string, word: string): string | null {
  if (!word.trim() || /[^a-z' -]/i.test(word)) return null
  const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
  const m = re.exec(example)
  if (!m) return null
  return example.slice(0, m.index) + GAP + example.slice(m.index + m[0].length)
}

/** Four options, the answer among them, shuffled, all different. */
function options(answer: string, pool: string[], rand: () => number): string[] {
  const seen = new Set([answer.toLowerCase()])
  const wrong: string[] = []
  for (const v of shuffle(pool, rand)) {
    if (!v || seen.has(v.toLowerCase())) continue
    seen.add(v.toLowerCase())
    wrong.push(v)
    if (wrong.length === 3) break
  }
  return shuffle([answer, ...wrong], rand)
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * One question for each word the learner did not already know, turn about:
 * what it means (in Vietnamese), which word was said, and which word fills the
 * example. The wrong answers are the day's other words and a few more of the
 * same level, so the last question is not a guess between what is left.
 */
export function buildQuiz(
  day: Pick<DailyWords, 'words' | 'extras'>,
  known: Set<string>,
  rand: () => number = Math.random,
): QuizQuestion[] {
  const all: { word: string; meaningVi: string }[] = [...day.words, ...day.extras]
  const words = all.map((w) => w.word)
  const meanings = all.map((w) => w.meaningVi)
  const out: QuizQuestion[] = []
  day.words
    .filter((w) => !known.has(w.word))
    .forEach((w: BankWord, i) => {
      const others = (list: string[], self: string) => list.filter((v) => v !== self)
      const turn = i % 3
      const gapped = turn === 2 ? blank(w.example, w.word) : null
      if (turn === 1) {
        out.push({
          kind: 'listen',
          prompt: '',
          say: w.word,
          word: w.word,
          answer: w.word,
          options: options(w.word, others(words, w.word), rand),
        })
      } else if (gapped) {
        out.push({
          kind: 'cloze',
          prompt: gapped,
          hint: w.exampleVi,
          word: w.word,
          answer: w.word,
          options: options(w.word, others(words, w.word), rand),
        })
      } else {
        out.push({
          kind: 'meaning',
          prompt: w.word,
          word: w.word,
          answer: w.meaningVi,
          options: options(w.meaningVi, others(meanings, w.meaningVi), rand),
        })
      }
    })
  return out
}

/** The day's sentences that have been read aloud, as clips, in the day's
 *  order: what "Shadow the sentences" goes through. */
export function dailyClips(words: Pick<BankWord, 'clipId'>[]): string[] {
  return words.flatMap((w) => (w.clipId ? [w.clipId] : []))
}

/** The sentence to shadow after this one, or null after the last — or when
 *  this clip is not one of the day's. */
export function nextDailyClip(words: Pick<BankWord, 'clipId'>[], clipId: string): string | null {
  const clips = dailyClips(words)
  const at = clips.indexOf(clipId)
  return at < 0 ? null : (clips[at + 1] ?? null)
}
