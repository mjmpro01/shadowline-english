import type { SpeakingWords } from '../repository'

/** The task after this one in its set of questions ("coffee-1" → "coffee-2"),
 *  null after the last. A set has three (tutor.answerSet and infoSet on the server). */
export function nextQuestion(kind: string, task: string): string | null {
  const found = kind === 'answer' || kind === 'info' ? /^(.+)-([12])$/.exec(task) : null
  return found ? `${found[1]}-${Number(found[2]) + 1}` : null
}

/** How fast somebody spoke, in words a minute; null when there is too little
 *  to tell. */
export function pace(transcript: string, seconds: number): number | null {
  const words = transcript.trim().split(/\s+/).filter(Boolean).length
  if (words < 5 || seconds < 2) return null
  return Math.round((words / seconds) * 60)
}

/** How many words of the text were heard, and of how many. */
export function heardOf(words: SpeakingWords): { heard: number; total: number } {
  return { heard: words.line.filter((w) => w.heard).length, total: words.line.length }
}

/** Seconds as a clock: 5 → "0:05". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
