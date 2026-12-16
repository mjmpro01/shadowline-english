import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPortrait, meaningShown, setMeaningShown } from '../src/lib/meaning'

describe('meaning', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is hidden until the learner shows it, and remembered', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
    expect(meaningShown()).toBe(false)
    setMeaningShown(true)
    expect(meaningShown()).toBe(true)
    setMeaningShown(false)
    expect(meaningShown()).toBe(false)
  })

  it('stays hidden where storage refuses', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(() => setMeaningShown(true)).not.toThrow()
    expect(meaningShown()).toBe(false)
  })

  it('reads a clip as upright only when it is taller than wide', () => {
    expect(isPortrait(720, 1280)).toBe(true)
    expect(isPortrait(1280, 720)).toBe(false)
    expect(isPortrait(0, 0)).toBe(false)
  })
})
