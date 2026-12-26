import type { BankToeicItem, ToeicPartCard, ToeicPractice } from '../repository'

/** The ids an item's answers are kept under: its own for parts 1, 2 and 5,
 *  otherwise each of its questions'. */
export function itemAnswerIds(item: BankToeicItem): string[] {
  return item.questions && item.questions.length > 0 ? item.questions.map((q) => q.id) : [item.id]
}

/** Whether every question of an item has an answer. */
export function itemAnswered(item: BankToeicItem, answers: Record<string, number>): boolean {
  return itemAnswerIds(item).every((id) => id in answers)
}

/** A part's accuracy in percent, or null before anything is answered. */
export function accuracy(card: Pick<ToeicPartCard, 'asked' | 'right'>): number | null {
  return card.asked > 0 ? Math.round((card.right * 100) / card.asked) : null
}

/** The first item of a set not checked yet; the set's length when all are. */
export function nextItem(set: Pick<ToeicPractice, 'items' | 'checked'>): number {
  const i = set.items.findIndex((it) => !(it.id in set.checked))
  return i < 0 ? set.items.length : i
}

/** A set's questions right and asked so far. */
export function setScore(set: Pick<ToeicPractice, 'checked'>): { right: number; asked: number } {
  let right = 0
  let asked = 0
  for (const c of Object.values(set.checked)) {
    right += c.right
    asked += c.asked
  }
  return { right, asked }
}

/** How many questions a set asks in all. */
export function setQuestions(items: BankToeicItem[]): number {
  return items.reduce((n, it) => n + itemAnswerIds(it).length, 0)
}
