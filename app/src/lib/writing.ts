/** How a writing's score reads: good, fair, or one to work on. */
export function scoreTone(score: number): 'good' | 'fair' | 'low' {
  if (score >= 75) return 'good'
  if (score >= 50) return 'fair'
  return 'low'
}

/** Words as the server counts them: runs of anything but space. */
export function wordCount(text: string): number {
  const words = text.trim().split(/\s+/)
  return words[0] === '' ? 0 : words.length
}

/** The least the server marks. */
export const MIN_WORDS = 20

const draftKey = (task: string) => `shadowline.writing.draft.${task}`

/** A text being written, kept on this device so a reload or a failed
 *  marking does not lose it. */
export function loadDraft(task: string): { text: string; topic: string } {
  try {
    const raw = localStorage.getItem(draftKey(task))
    if (!raw) return { text: '', topic: '' }
    const draft = JSON.parse(raw) as { text?: unknown; topic?: unknown }
    return {
      text: typeof draft.text === 'string' ? draft.text : '',
      topic: typeof draft.topic === 'string' ? draft.topic : '',
    }
  } catch {
    return { text: '', topic: '' }
  }
}

export function saveDraft(task: string, text: string, topic: string) {
  try {
    if (text === '' && topic === '') localStorage.removeItem(draftKey(task))
    else localStorage.setItem(draftKey(task), JSON.stringify({ text, topic }))
  } catch {
    // Storage full or off: the text is still on the screen.
  }
}

export function clearDraft(task: string) {
  try {
    localStorage.removeItem(draftKey(task))
  } catch {
    // Nothing to clear.
  }
}
