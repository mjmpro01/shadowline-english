import { beforeEach, describe, expect, it } from 'vitest'
import { landsOnArena, noteFirstToday, resetLanding, takeArenaLanding } from '../src/lib/landing'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

describe('the Arena as the first screen of the day', () => {
  beforeEach(() => {
    resetLanding()
    localStorage.clear()
  })

  it('lands once, after the day’s first open', () => {
    expect(takeArenaLanding()).toBe(false)
    noteFirstToday(true)
    expect(takeArenaLanding()).toBe(true)
    expect(takeArenaLanding()).toBe(false)
  })

  it('a later answer that is not first does not undo the first', () => {
    noteFirstToday(true)
    noteFirstToday(false)
    noteFirstToday(undefined)
    expect(takeArenaLanding()).toBe(true)
  })

  it('can be switched off in this browser', () => {
    localStorage.setItem('shadowline.arenaLanding', 'off')
    noteFirstToday(true)
    expect(takeArenaLanding()).toBe(false)
  })
})

describe('which opens the Arena may take over', () => {
  it('only the Dashboard the app lands on by default', () => {
    expect(landsOnArena('/dashboard', '')).toBe(true)
    expect(landsOnArena('/dashboard', '?from=push&n=12')).toBe(false)
    expect(landsOnArena('/vocabulary/today', '')).toBe(false)
    expect(landsOnArena('/library/abc/practice', '?daily=1')).toBe(false)
  })
})
