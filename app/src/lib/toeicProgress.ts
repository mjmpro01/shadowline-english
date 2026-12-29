import type { ToeicPart, ToeicProgress, ToeicScore, ToeicSkill } from '../repository'

export const TOEIC_SKILLS: ToeicSkill[] = ['listening', 'reading', 'speaking', 'writing']

/** The exam's scale for a skill. */
export const SCALE: Record<ToeicSkill, { min: number; max: number }> = {
  listening: { min: 5, max: 495 },
  reading: { min: 5, max: 495 },
  speaking: { min: 0, max: 200 },
  writing: { min: 0, max: 200 },
}

/** How many scores a chart draws: the latest ones. */
const DRAWN = 12

export const scoresOf = (scores: ToeicScore[], skill: ToeicSkill) => scores.filter((s) => s.skill === skill)

export const latest = (scores: ToeicScore[], skill: ToeicSkill): number | null => scoresOf(scores, skill).at(-1)?.score ?? null

export type Target = 'listeningReading' | 'speaking' | 'writing'
export const TARGETS: Target[] = ['listeningReading', 'speaking', 'writing']

/** Where a learner stands on a target now. Listening and reading are one
 *  target, known only once both halves have a score. */
export function standing(scores: ToeicScore[], target: Target): number | null {
  if (target !== 'listeningReading') return latest(scores, target)
  const listening = latest(scores, 'listening')
  const reading = latest(scores, 'reading')
  return listening === null || reading === null ? null : listening + reading
}

/** The kind of question a skill goes worst at: none before there are two to
 *  compare, or while they all go well. */
export function weakest(parts: ToeicPart[]): ToeicPart | null {
  if (parts.length < 2) return null
  const low = parts.reduce((a, b) => (b.got / b.of < a.got / a.of ? b : a))
  return low.got / low.of < 0.85 ? low : null
}

const ORDER = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'read', 'photo', 'answer', 'info', 'sentence', 'email', 'opinion']

/** A skill's kinds of question, in the exam's order. */
export const partsOf = (progress: ToeicProgress, skill: ToeicSkill) =>
  progress.parts.filter((p) => p.skill === skill).sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part))

/** Where a kind of question is practised. */
export function practiceFor(part: ToeicPart): string {
  if (part.skill === 'listening') return '/dictation'
  if (part.skill === 'speaking') return '/speaking'
  if (part.skill === 'writing') return part.part === 'sentence' ? '/mocks' : '/writing'
  return part.part === 'p7' ? '/tests' : '/vocabulary/toeic'
}

export interface Dot extends ToeicScore {
  x: number
  y: number
}

/** A skill's latest scores as points in a box, evenly spaced: what matters is
 *  one test after another, not the days between them. */
export function dotsOf(scores: ToeicScore[], skill: ToeicSkill, box: { left: number; right: number; top: number; bottom: number }): Dot[] {
  const drawn = scoresOf(scores, skill).slice(-DRAWN)
  const { min, max } = SCALE[skill]
  return drawn.map((s, i) => ({
    ...s,
    x: box.left + (i / Math.max(1, drawn.length - 1)) * (box.right - box.left),
    y: box.bottom - ((s.score - min) / (max - min)) * (box.bottom - box.top),
  }))
}
