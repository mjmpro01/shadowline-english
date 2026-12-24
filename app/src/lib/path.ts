import { buildQuiz, type QuizQuestion } from './dailyQuiz'
import type { BankWord, PathBank, PathExam, PathLesson, PathLine, PathStage, PlacementStage, WrongAnswer } from '../repository'

/** A lesson's pass mark and an exam's, kept equal to the server's. */
export const LESSON_PASS = 70
export const EXAM_PASS = 80

/** The stars a passing score earns: 1 from the pass mark, 2 from 85, 3 from 95. */
export function starsFor(score: number): number {
  if (score >= 95) return 3
  if (score >= 85) return 2
  return score >= LESSON_PASS ? 1 : 0
}

/** A score out of 100, rounded. */
export function percentRight(right: number, total: number): number {
  return total > 0 ? Math.round((100 * right) / total) : 0
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** "What does this line mean?": the line, and four Vietnamese meanings from
 *  the other lines. */
export function lineQuestion(line: PathLine, others: PathLine[], rand: () => number): QuizQuestion | null {
  const wrong = shuffle(
    others.map((o) => o.vi).filter((v) => v && v !== line.vi),
    rand,
  ).filter((v, i, all) => all.indexOf(v) === i)
  if (wrong.length < 3) return null
  return {
    kind: 'meaning',
    prompt: line.en,
    word: line.en,
    line: true,
    answer: line.vi,
    options: shuffle([line.vi, ...wrong.slice(0, 3)], rand),
  }
}

/** A question got wrong, as the review keeps it: the word, the line, or the
 *  bank question. */
export function wrongAnswer(q: QuizQuestion): WrongAnswer {
  if (q.bank) return { kind: 'bank', item: q.bank }
  return q.line ? { kind: 'line', item: q.word } : { kind: 'meaning', item: q.word }
}

/** A bank question as a quiz asks it: the sentence with its gap, the four
 *  options shuffled; null when it is not one that can be asked. */
export function bankQuestion(b: PathBank, rand: () => number): QuizQuestion | null {
  if (!b.stem || b.options.length < 2 || !b.options.includes(b.answer)) return null
  return {
    kind: 'cloze',
    prompt: b.stem,
    word: b.id,
    answer: b.answer,
    options: shuffle(b.options, rand),
    bank: b.id,
    explain: b.explain,
  }
}

/** The bank questions that can be asked, up to n. */
function bankQuestions(bank: PathBank[] | undefined, n: number, rand: () => number): QuizQuestion[] {
  const out: QuizQuestion[] = []
  for (const b of bank ?? []) {
    if (out.length >= n) break
    const q = bankQuestion(b, rand)
    if (q) out.push(q)
  }
  return out
}

/** A word list as the daily-words quiz takes it. */
function asDay(words: BankWord[], extras: BankWord[]) {
  return { words, extras: extras.map((w) => ({ word: w.word, meaningVi: w.meaningVi })) }
}

/** How many of the bank's grammar questions a lesson asks. */
export const LESSON_BANK = 2

/**
 * A lesson's check: one question per word (its meaning, its sound, or the gap
 * in its example, turn about), two about what dialogue lines mean, then its
 * grammar questions from the bank.
 */
export function lessonQuiz(lesson: Pick<PathLesson, 'entries' | 'dialogue'> & { bank?: PathBank[] }, rand: () => number = Math.random): QuizQuestion[] {
  const words = buildQuiz(asDay(lesson.entries, []), new Set(), rand)
  const lines = lesson.dialogue.lines
  const picked = shuffle(lines, rand).slice(0, 2)
  const about = picked.flatMap((l) => {
    const q = lineQuestion(l, lines, rand)
    return q ? [q] : []
  })
  return [...words, ...about, ...bankQuestions(lesson.bank, LESSON_BANK, rand)]
}

/** How many questions a stage exam asks, and how many of them at most are
 *  the bank's grammar questions. */
export const EXAM_QUESTIONS = 20
export const EXAM_BANK = 8

/**
 * A stage's exam: up to eight grammar questions from the bank, and the rest
 * from all its lessons: words (their questions turn about as in a lesson),
 * then lines to understand, about two words to a line. Without the bank's,
 * words and lines ask all twenty.
 */
export function examQuiz(exam: Pick<PathExam, 'entries' | 'lines'> & { bank?: PathBank[] }, rand: () => number = Math.random): QuizQuestion[] {
  const grammar = bankQuestions(exam.bank, EXAM_BANK, rand)
  const rest = EXAM_QUESTIONS - grammar.length
  const pool = shuffle(exam.entries, rand)
  const asked = pool.slice(0, Math.round((rest * 14) / EXAM_QUESTIONS))
  const words = buildQuiz(asDay(asked, pool.slice(asked.length)), new Set(), rand)
  const lines = shuffle(exam.lines, rand)
  const about = lines.flatMap((l) => {
    const q = lineQuestion(l, lines, rand)
    return q ? [q] : []
  })
  return shuffle([...words, ...about].slice(0, rest).concat(grammar), rand).slice(0, EXAM_QUESTIONS)
}

/** The stage being walked, or the first one, for a map to open on. */
export function currentStage(stages: PathStage[]): PathStage | undefined {
  return stages.find((s) => s.state === 'current') ?? stages.find((s) => s.state === 'open') ?? stages[0]
}

/** The lines of a lesson to write down. */
export function dictationLines(lesson: Pick<PathLesson, 'dialogue' | 'dictation'>): PathLine[] {
  return lesson.dictation.flatMap((i) => (lesson.dialogue.lines[i] ? [lesson.dialogue.lines[i]] : []))
}

/** A run of a tip's lines that render as one thing. */
export type TipRun =
  | { kind: 'p' | 'ul' | 'ol'; lines: string[] }
  | { kind: 'table'; rows: string[][] }

/**
 * Splits a tip's small Markdown into paragraphs, bullet lists, numbered lists
 * and tables. Blank lines end a run; inside a block, a change of kind (a lead
 * line, then its bullets) starts a new one. A table's `| --- |` row is dropped.
 */
export function tipRuns(text: string): TipRun[] {
  const out: TipRun[] = []
  for (const block of text.split(/\n\s*\n/)) {
    let cur: TipRun | null = null
    for (const raw of block.split('\n')) {
      const line = raw.trim()
      if (!line) continue
      let kind: TipRun['kind'] = 'p'
      let body = line
      const bullet = /^-\s+(.*)$/.exec(line)
      const numbered = /^\d+\.\s+(.*)$/.exec(line)
      if (bullet) [kind, body] = ['ul', bullet[1]]
      else if (numbered) [kind, body] = ['ol', numbered[1]]
      else if (line.startsWith('|')) kind = 'table'
      if (!cur || cur.kind !== kind) {
        cur = kind === 'table' ? { kind, rows: [] } : { kind, lines: [] }
        out.push(cur)
      }
      if (cur.kind === 'table') {
        const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
        if (!cells.every((c) => /^:?-{3,}:?$/.test(c))) cur.rows.push(cells)
      } else cur.lines.push(body)
    }
  }
  return out.filter((r) => (r.kind === 'table' ? r.rows.length > 0 : r.lines.length > 0))
}

/** The placement test: questions per stage, and the share of them that moves
 *  it on to the next stage. Kept equal to the server's. */
export const PLACE_BLOCK = 4
export const PLACE_PASS = 75

/** How many of a placement block's questions are the bank's, when it has them. */
export const PLACE_BANK = 2

/**
 * One stage's block of the placement test: two of its words (their meaning,
 * sound or gap, turn about) and two grammar questions of its level from the
 * bank; without those (Zero), three words and what one of its lines means.
 */
export function placementBlock(stage: Pick<PlacementStage, 'entries' | 'lines'> & { bank?: PathBank[] }, rand: () => number = Math.random): QuizQuestion[] {
  const pool = shuffle(stage.entries, rand)
  const grammar = bankQuestions(stage.bank, PLACE_BANK, rand)
  if (grammar.length === PLACE_BANK) {
    const two = PLACE_BLOCK - PLACE_BANK
    const words = buildQuiz(asDay(pool.slice(0, two), pool.slice(two)), new Set(), rand)
    return [...words.slice(0, two), ...grammar]
  }
  const words = buildQuiz(asDay(pool.slice(0, PLACE_BLOCK - 1), pool.slice(PLACE_BLOCK - 1)), new Set(), rand)
  const lines = shuffle(stage.lines, rand)
  const about = lines.flatMap((l) => {
    const q = lineQuestion(l, lines, rand)
    return q ? [q] : []
  })
  return [...words, ...about].slice(0, PLACE_BLOCK)
}

/** Whether a block's score moves the test on to the next stage. */
export function placementGoesOn(score: number): boolean {
  return score >= PLACE_PASS
}

/**
 * The stage a test recommends, as the server works it out: the first stage
 * whose block scored below the mark, or the last when every one passed.
 */
export function recommendedStage(order: string[], scores: Record<string, number>): string | undefined {
  for (const id of order) {
    const score = scores[id]
    if (score === undefined) return undefined
    if (!placementGoesOn(score)) return id
  }
  return order[order.length - 1]
}
