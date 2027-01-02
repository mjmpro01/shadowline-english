import type { QuizQuestion } from './dailyQuiz'
import { reading } from './dialogue'
import type { Mistake } from '../repository'
import { unaccented } from './text'

/**
 * Ôn lỗi sai: one question per mistake, asked the way it was got wrong.
 *
 * - a word's meaning, as its meaning or as the word heard (turn about);
 * - a line, as its words put back in order, with its translation beside;
 * - a word written wrong, heard and typed;
 * - a word not said, said aloud — or, with no microphone, heard and picked.
 */
export type ReviewQuestion =
  | { mistake: Mistake; kind: 'choice'; q: QuizQuestion }
  | { mistake: Mistake; kind: 'spell'; word: string }
  | { mistake: Mistake; kind: 'say'; word: string }

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Four options, the answer among them, all different. */
function four(answer: string, pool: string[], rand: () => number): string[] | null {
  const seen = new Set([answer.toLowerCase()])
  const wrong: string[] = []
  for (const v of shuffle(pool, rand)) {
    if (!v || seen.has(v.toLowerCase())) continue
    seen.add(v.toLowerCase())
    wrong.push(v)
    if (wrong.length === 3) break
  }
  return wrong.length === 3 ? shuffle([answer, ...wrong], rand) : null
}

/** The words of a line, as tiles to put back in order. */
export function lineWords(line: string): string[] {
  return line.split(/\s+/).filter((w) => w !== '')
}

/** A line put back in order, as compared: the words joined, no capitals or
 *  punctuation. */
export function lineKey(text: string): string {
  return unaccented(text).toLowerCase().replace(/[^a-z0-9']/g, '')
}

/** "Which word did you hear?": the word, and three other words. */
function listenQuestion(m: Mistake, words: string[], rand: () => number): QuizQuestion | null {
  const options = four(m.item, words, rand)
  return options && { kind: 'listen', prompt: '', say: m.item, word: m.item, answer: m.item, options }
}

export interface ReviewExtras {
  extras: { word: string; meaningVi: string }[]
  /** The browser can hear the learner. */
  mic: boolean
  rand?: () => number
}

/** The review's questions, one per mistake, in the order given. */
export function reviewQuiz(items: Mistake[], { extras, mic, rand = Math.random }: ReviewExtras): ReviewQuestion[] {
  const words = extras.map((e) => e.word)
  const meanings = extras.map((e) => e.meaningVi)
  let turn = 0
  const out: ReviewQuestion[] = []
  for (const m of items) {
    switch (m.kind) {
      case 'meaning': {
        const meaning = m.detail.meaningVi ?? ''
        const options = meaning ? four(meaning, meanings, rand) : null
        const byMeaning = options && turn++ % 2 === 0
        const q: QuizQuestion | null = byMeaning
          ? { kind: 'meaning', prompt: m.item, word: m.item, answer: meaning, options }
          : listenQuestion(m, words, rand)
        if (q) out.push({ mistake: m, kind: 'choice', q })
        break
      }
      case 'line': {
        const tiles = lineWords(m.item)
        if (tiles.length < 2) break
        let options = shuffle(tiles, rand)
        // Never already in order.
        if (options.join(' ') === tiles.join(' ')) options = [...options.slice(1), options[0]]
        out.push({
          mistake: m,
          kind: 'choice',
          q: { kind: 'scramble', prompt: m.detail.vi ?? '', word: m.item, answer: tiles.join(''), options, line: true },
        })
        break
      }
      case 'spell':
        out.push({ mistake: m, kind: 'spell', word: m.item })
        break
      case 'bank': {
        // A test's question, asked again as it was, its options shuffled.
        const { prompt, options, answer } = m.detail
        if (!prompt || !answer || !options || options.length < 2) break
        out.push({
          mistake: m,
          kind: 'choice',
          q: { kind: 'cloze', prompt, word: m.item, answer, options: shuffle(options, rand) },
        })
        break
      }
      case 'say': {
        if (mic) {
          out.push({ mistake: m, kind: 'say', word: m.item })
          break
        }
        const q = listenQuestion(m, words, rand)
        if (q) out.push({ mistake: m, kind: 'choice', q })
        break
      }
    }
  }
  return out
}

/** Whether an answer to a choice question is right: a line by its words in
 *  order, anything else as it reads. */
export function choiceRight(q: QuizQuestion, given: string): boolean {
  return q.line ? lineKey(given) === lineKey(q.answer) : given === q.answer
}

/** Whether a word was written right: no capitals, spaces or curly quotes. */
export function spellRight(typed: string, word: string): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/[.,!?;:"]/g, '')
  return norm(typed) === norm(word)
}

/** Whether a word was heard said. */
export function sayRight(said: string, word: string): boolean {
  return reading(said, word).heard > 0
}
