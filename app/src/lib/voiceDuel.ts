import { reading } from './dialogue'
import { canListen } from './listen'

/** Đấu giọng nói: whether this browser's tower duels are fought by speaking. */
const KEY = 'shadowline.arena.voice'

/** On only where the browser can hear, and the learner turned it on. */
export function voiceOn(): boolean {
  try {
    return canListen() && globalThis.localStorage?.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export function setVoiceOn(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // A private window may refuse: the choice then lasts as long as the page.
  }
}

/** The better of two tries at a line: the one with more of its words. The
 *  server does the judging; this only picks what to send it. */
export function betterTry(line: string, before: string, now: string): string {
  return reading(now, line).heard >= reading(before, line).heard ? now || before : before
}

/** Whether every word was heard, so there is nothing to try again for. */
export function saidWhole(line: string, said: string): boolean {
  const r = reading(said, line)
  return r.total > 0 && r.heard === r.total
}
