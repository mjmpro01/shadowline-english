import type { BankPart, BankTest, BankToeicItem, ToeicHalf } from '../repository'

/**
 * The TOEIC tests, as the app takes them, in the real test's seven parts:
 * mini tests of 50 questions in 30 minutes, and full tests of 200 in two
 * hours, which can also be taken one half at a time (Listening in 45
 * minutes, Reading in 75). As in the real test each recording plays once,
 * unless the learner chose to practise with replays. Marking, and the
 * estimated score, are the server's.
 */

/** Minutes for a full test's half taken alone, as in the real test. */
export const HALF_MINUTES: Record<ToeicHalf, number> = { listening: 45, reading: 75 }

/** The parts asked: all of them, or a full test's half. */
export function halfParts(parts: BankPart[], half?: ToeicHalf): BankPart[] {
  if (!half) return parts
  return parts.filter((p) => p.listening === (half === 'listening'))
}

/** The time allowed: the test's, or a full test's half's. */
export function halfMinutes(test: BankTest, half?: ToeicHalf): number {
  return test.form === 'full' && half ? HALF_MINUTES[half] : test.minutes
}

/** How the photo of a part 1 item is found: app/public/toeic/p1. Until it is
 *  there, the scene is shown in words. */
export function toeicPhoto(image: string): string {
  return `/toeic/p1/${encodeURIComponent(image)}.webp`
}

/** The ids an item's answers are kept under: its own for parts 1, 2 and 5,
 *  otherwise each question's. */
export function itemIds(item: BankToeicItem): string[] {
  return item.questions && item.questions.length > 0 ? item.questions.map((q) => q.id) : [item.id]
}

/** Every id a part's answers are kept under. */
export function answerIds(part: BankPart): string[] {
  return part.items.flatMap(itemIds)
}

/** How many of a test's (or half's) questions have an answer, and how many there are. */
export function toeicAnswered(
  test: BankTest,
  answers: Record<string, number>,
  half?: ToeicHalf,
): { done: number; total: number } {
  const ids = halfParts(test.parts ?? [], half).flatMap(answerIds)
  return { done: ids.filter((id) => id in answers).length, total: ids.length }
}

/** Plays left of a recording: once in a test, as often as wanted in practice. */
export function playsLeft(played: number | undefined, practice: boolean): number | null {
  return practice ? null : Math.max(0, 1 - (played ?? 0))
}

/** Part 6's text, cut at its numbered gaps: [text, gap number, text, …]. */
export function gapsOf(text: string): (string | number)[] {
  return text.split(/\[(\d)\]/).map((piece, i) => (i % 2 === 1 ? Number(piece) : piece))
}
