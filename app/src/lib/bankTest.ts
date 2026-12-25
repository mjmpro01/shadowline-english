import { reading } from './dialogue'
import type { BankLevel, BankSectionName, BankSpoken, BankTest, ToeicHalf } from '../repository'

/**
 * The question bank's tests, as the app takes them: the sections in order, the
 * time left, a reading of what was said aloud, and the answers kept for the
 * length of the visit so a reload does not lose them. Marking is the server's.
 */

export const SECTIONS: BankSectionName[] = ['gv', 'reading', 'listening', 'speaking']

/** How often a listening recording can be played in a test. */
export const LISTENS = 2

/** A path stage's level as the bank's: Zero is tested at A1, Hero at B2. */
export function bankLevelOf(stageLevel: string): BankLevel {
  switch (stageLevel) {
    case 'A2':
    case 'B1':
    case 'B2':
      return stageLevel
    case 'B2+':
      return 'B2'
    default:
      return 'A1'
  }
}

export type Verdict = 'pass' | 'near' | 'below'

/** Đạt at the pass mark, gần đạt within 20 points of it. */
export function verdictOf(total: number, pass: number): Verdict {
  if (total >= pass) return 'pass'
  if (total >= pass - 20) return 'near'
  return 'below'
}

/** Seconds left of a test started at `startedAt`, never below zero. */
export function secondsLeft(startedAt: number, minutes: number, now: number): number {
  return Math.min(minutes * 60, Math.max(0, Math.ceil((startedAt + minutes * 60_000 - now) / 1000)))
}

/** "12:05" */
export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

const plain = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `

/** How much of a speaking item was said: the words of a sentence read aloud,
 *  or the keywords of an answer. */
export function spokenOf(item: BankTest['speaking'][number], said: string): BankSpoken {
  if (item.mode === 'answer') {
    const keywords = item.keywords ?? []
    const heard = plain(said)
    return { heard: keywords.filter((k) => heard.includes(plain(k))).length, total: keywords.length }
  }
  const r = reading(said, item.text)
  return { heard: r.heard, total: r.total }
}

/** How many of a test's questions have an answer, and how many there are. */
export function answered(test: BankTest, answers: Record<string, number>): { done: number; total: number } {
  const ids = [
    ...test.gv.map((q) => q.id),
    ...test.reading.questions.map((q) => q.id),
    ...test.listening.questions.map((q) => q.id),
  ]
  return { done: ids.filter((id) => id in answers).length, total: ids.length }
}

/** A test under way, kept for the visit. */
export interface Progress {
  attemptKey: string
  startedAt: number
  answers: Record<string, number>
  spoken: Record<string, BankSpoken>
  section: number
  listens: number
  /** TOEIC: how often each recording was played, by item id. */
  heard?: Record<string, number>
  /** TOEIC: practice, with replays, rather than the real test's one hearing. */
  practice?: boolean
  /** TOEIC: a full test's half taken alone. */
  half?: ToeicHalf
}

const progressKey = (id: string) => `shadowline.test.${id}`

export function newAttemptKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  // An old browser: random enough to tell one attempt from another.
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))
}

export function loadProgress(id: string): Progress | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(progressKey(id))
    return raw ? (JSON.parse(raw) as Progress) : null
  } catch {
    return null
  }
}

export function saveProgress(id: string, progress: Progress): void {
  try {
    globalThis.sessionStorage?.setItem(progressKey(id), JSON.stringify(progress))
  } catch {
    // Private windows and full storage: the test goes on, unsaved.
  }
}

export function clearProgress(id: string): void {
  try {
    globalThis.sessionStorage?.removeItem(progressKey(id))
  } catch {
    // Nothing kept, nothing to clear.
  }
}
