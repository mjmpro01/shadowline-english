import { buildQuiz, type QuizQuestion } from './dailyQuiz'
import type { BankWord, PathExam, PathLesson, PathLine, PathStage, PlacementStage, WrongAnswer } from '../repository'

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

/** A question got wrong, as the review keeps it: the word, or the line. */
export function wrongAnswer(q: QuizQuestion): WrongAnswer {
  return q.line ? { kind: 'line', item: q.word } : { kind: 'meaning', item: q.word }
}

/** A word list as the daily-words quiz takes it. */
function asDay(words: BankWord[], extras: BankWord[]) {
  return { words, extras: extras.map((w) => ({ word: w.word, meaningVi: w.meaningVi })) }
}

/**
 * A lesson's check: one question per word (its meaning, its sound, or the gap
 * in its example, turn about), then two about what dialogue lines mean.
 */
export function lessonQuiz(lesson: Pick<PathLesson, 'entries' | 'dialogue'>, rand: () => number = Math.random): QuizQuestion[] {
  const words = buildQuiz(asDay(lesson.entries, []), new Set(), rand)
  const lines = lesson.dialogue.lines
  const picked = shuffle(lines, rand).slice(0, 2)
  const about = picked.flatMap((l) => {
    const q = lineQuestion(l, lines, rand)
    return q ? [q] : []
  })
  return [...words, ...about]
}

/** How many questions a stage exam asks. */
export const EXAM_QUESTIONS = 20

/**
 * A stage's exam: words from all its lessons (fourteen, their questions turn
 * about as in a lesson), then six lines to understand.
 */
export function examQuiz(exam: Pick<PathExam, 'entries' | 'lines'>, rand: () => number = Math.random): QuizQuestion[] {
  const pool = shuffle(exam.entries, rand)
  const asked = pool.slice(0, 14)
  const words = buildQuiz(asDay(asked, pool.slice(14)), new Set(), rand)
  const lines = shuffle(exam.lines, rand)
  const about = lines.slice(0, EXAM_QUESTIONS - words.length).flatMap((l) => {
    const q = lineQuestion(l, lines, rand)
    return q ? [q] : []
  })
  return shuffle([...words, ...about], rand).slice(0, EXAM_QUESTIONS)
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

/**
 * One stage's block of the placement test: three of its words (their meaning,
 * sound or gap, turn about) and what one of its lines means.
 */
export function placementBlock(stage: Pick<PlacementStage, 'entries' | 'lines'>, rand: () => number = Math.random): QuizQuestion[] {
  const pool = shuffle(stage.entries, rand)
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
