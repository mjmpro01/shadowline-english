import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDraft, loadDraft, saveDraft, scoreTone, wordCount } from '../src/lib/writing'

describe('writing', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('counts words the way the server does', () => {
    expect(wordCount('')).toBe(0)
    expect(wordCount('   \n ')).toBe(0)
    expect(wordCount(' Hi Minh,\n\nI can come.  ')).toBe(5)
  })

  it('reads a score as good, fair or low', () => {
    expect(scoreTone(90)).toBe('good')
    expect(scoreTone(60)).toBe('fair')
    expect(scoreTone(20)).toBe('low')
  })

  it('keeps a draft for each task until it is cleared', () => {
    saveDraft('email-team-lunch', 'Hi Minh', '')
    expect(loadDraft('email-team-lunch')).toEqual({ text: 'Hi Minh', topic: '' })
    expect(loadDraft('free')).toEqual({ text: '', topic: '' })
    clearDraft('email-team-lunch')
    expect(loadDraft('email-team-lunch').text).toBe('')
    localStorage.setItem('shadowline.writing.draft.free', '{not json')
    expect(loadDraft('free')).toEqual({ text: '', topic: '' })
  })
})
