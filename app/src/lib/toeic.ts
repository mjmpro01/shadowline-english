import type { BankPart, BankTest } from '../repository'

/**
 * The TOEIC mini tests, as the app takes them: 50 questions in the real
 * test's seven parts, 25 heard and 25 read. As in the real test each
 * recording plays once, unless the learner chose to practise with replays.
 * Marking, and the estimated score, are the server's.
 */

/** Questions in each half of a mini test. */
export const TOEIC_HALF = 25

/** How the photo of a part 1 item is found: app/public/toeic/p1. Until it is
 *  there, the scene is shown in words. */
export function toeicPhoto(image: string): string {
  return `/toeic/p1/${encodeURIComponent(image)}.webp`
}

/** The ids a part's answers are kept under: an item's own for parts 1, 2
 *  and 5, otherwise each question's. */
export function answerIds(part: BankPart): string[] {
  return part.items.flatMap((it) => (it.questions && it.questions.length > 0 ? it.questions.map((q) => q.id) : [it.id]))
}

/** How many of a mini test's questions have an answer, and how many there are. */
export function toeicAnswered(test: BankTest, answers: Record<string, number>): { done: number; total: number } {
  const ids = (test.parts ?? []).flatMap(answerIds)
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
