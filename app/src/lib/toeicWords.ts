import type { ToeicTopic, ToeicTopicCard, ToeicWordStatus } from '../repository'

/** A picture for each TOEIC topic, shown on its card. */
export const TOEIC_TOPIC_MARK: Record<ToeicTopic, string> = {
  office: '🗂️',
  meetings: '🤝',
  hiring: '🧑‍💼',
  finance: '💰',
  marketing: '📣',
  shopping: '🛍️',
  shipping: '📦',
  manufacturing: '🏭',
  travel: '✈️',
  dining: '🍽️',
  property: '🏢',
  technology: '💻',
  photos: '🖼️',
  general: '⭐',
}

/** How far into a topic the learner is, in percent of its words started. */
export function topicProgress(c: Pick<ToeicTopicCard, 'started' | 'total'>): number {
  if (c.total <= 0) return 0
  return Math.round((Math.min(c.started, c.total) / c.total) * 100)
}

/** Where a topic stands: not begun, under way, or every word in the notebook. */
export function topicState(c: Pick<ToeicTopicCard, 'started' | 'total'>): 'new' | 'started' | 'done' {
  if (c.started <= 0) return 'new'
  return c.started >= c.total ? 'done' : 'started'
}

/** Counts of a topic's words by status, for the list's filter. */
export function statusCounts(words: { status: ToeicWordStatus }[]): Record<ToeicWordStatus, number> {
  const out: Record<ToeicWordStatus, number> = { new: 0, learning: 0, known: 0 }
  for (const w of words) out[w.status]++
  return out
}

/** The tag a word's status shows. */
export const STATUS_TAG: Record<ToeicWordStatus, string> = {
  new: 'tag-outline',
  learning: 'tag-neutral',
  known: 'tag-good',
}
