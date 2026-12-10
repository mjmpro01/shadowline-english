/**
 * The pure parts of a duel on screen: the clock, and putting scrambled letters
 * back in order. No React, so they are tested on their own.
 */

import type { DuelTurn, SkillKind } from '../repository'

/** How much of the time is left, 1 → 0. */
export function timeShare(issuedAt: number, deadline: number, now: number): number {
  const total = deadline - issuedAt
  if (total <= 0) return 0
  return Math.min(1, Math.max(0, (deadline - now) / total))
}

/** The letters picked so far, as indexes into the shuffled ones. */
export type Picks = number[]

/** Picks the tile at index i, if it is not picked already. */
export function pickTile(picks: Picks, i: number): Picks {
  return picks.includes(i) ? picks : [...picks, i]
}

/** Picks the first unpicked tile showing this letter (typing on a keyboard). */
export function pickLetter(letters: string[], picks: Picks, letter: string): Picks {
  const want = letter.toLowerCase()
  const i = letters.findIndex((l, idx) => l === want && !picks.includes(idx))
  return i < 0 ? picks : [...picks, i]
}

/** The word spelled by the picks. */
export function spelled(letters: string[], picks: Picks): string {
  return picks.map((i) => letters[i]).join('')
}

/** A number key 1–4 as an option index, or -1. */
export function optionKey(key: string, options: number): number {
  const n = Number(key)
  return Number.isInteger(n) && n >= 1 && n <= options ? n - 1 : -1
}

/** A share of a bar, as a whole percent between 0 and 100. */
export function percent(value: number, max: number): number {
  if (max <= 0) return 0
  return Math.round(Math.min(1, Math.max(0, value / max)) * 100)
}

/** How hard a right answer hits for the share of the time it left, 0–100:
 *  the server's 1.6 at once down to 0.6 at the buzzer, to one decimal. */
export function swing(speed: number): number {
  const used = 1 - Math.min(100, Math.max(0, speed)) / 100
  return Math.round((1.6 - used) * 10) / 10
}

/** Days of practice to earn `short` coins at a learner's rate, counting at
 *  least the daily goal's 20 a day; 0 when nothing is short. */
export function daysToEarn(short: number, perDay: number): number {
  if (short <= 0) return 0
  return Math.ceil(short / Math.max(20, perDay))
}

/** What a blow looks like on the stage: a skill's own effect, or a plain
 *  heavy or light hit, thrown by the learner (`me`) or the opponent. */
export type FxKind = SkillKind | 'heavy' | 'light'
export interface Fx {
  kind: FxKind
  from: 'me' | 'opp'
  /** The once-a-duel finishing move: the same skill, drawn bigger. */
  ultimate?: boolean
}

/** The effects a turn plays: the first blow, and the opponent's counter that
 *  follows a late right answer. A missed big attack is the opponent's own
 *  skill, landing on the learner. */
export function fxFor(
  turn: Pick<DuelTurn, 'move' | 'skill' | 'countered' | 'taken' | 'shielded'>,
  block: boolean,
  theirSkill: SkillKind,
): { first: Fx | null; counter: Fx | null } {
  let first: Fx | null
  switch (turn.move) {
    case 'special':
      first = { kind: turn.skill ?? 'crit', from: 'me' }
      break
    case 'ultimate':
      first = { kind: turn.skill ?? 'crit', from: 'me', ultimate: true }
      break
    case 'heavy':
      first = { kind: 'heavy', from: 'me' }
      break
    case 'light':
    case 'block':
      first = { kind: 'light', from: 'me' }
      break
    case 'hit':
      first = block ? { kind: theirSkill, from: 'opp' } : { kind: 'light', from: 'opp' }
      break
    default:
      first = null
  }
  const counter: Fx | null = turn.countered && turn.taken > 0 && !turn.shielded ? { kind: 'light', from: 'opp' } : null
  return { first, counter }
}

/** Whole days until the week's boss leaves, counting today. */
export function bossDaysLeft(endsAt: string, now = Date.now()): number {
  const left = new Date(endsAt).getTime() - now
  return Math.max(1, Math.ceil(left / 86_400_000))
}

/** Who stands on a duel's stage, for how big they are drawn. */
export type FighterRole = 'fighter' | 'boss' | 'worldBoss'

/**
 * How big a fighter is drawn on a duel's stage, in pixels, for a viewport.
 * Computed rather than squeezed by CSS, so the art is drawn at the size of its
 * box and never cropped. Phones get small fighters, so the question and its
 * answers fit on one screen with the stage.
 */
export function fighterSize(width: number, height: number, role: FighterRole): number {
  if (width < 700) {
    const short = height < 720
    if (role === 'fighter') return short ? 96 : 112
    return short ? 112 : 128
  }
  if (width < 1024) return role === 'fighter' ? 160 : role === 'boss' ? 176 : 192
  return role === 'fighter' ? 176 : role === 'boss' ? 200 : 224
}
