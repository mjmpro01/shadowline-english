import { describe, expect, it } from 'vitest'
import { bossDaysLeft, fighterSize } from '../src/lib/duel'

describe('bossDaysLeft', () => {
  const ends = '2026-12-14T00:00:00+07:00'
  it('counts today among the days left', () => {
    expect(bossDaysLeft(ends, new Date('2026-12-07T00:00:00+07:00').getTime())).toBe(7)
    expect(bossDaysLeft(ends, new Date('2026-12-10T12:00:00+07:00').getTime())).toBe(4)
  })
  it('says one day on the last day, and never less', () => {
    expect(bossDaysLeft(ends, new Date('2026-12-13T23:00:00+07:00').getTime())).toBe(1)
    expect(bossDaysLeft(ends, new Date('2026-12-15T00:00:00+07:00').getTime())).toBe(1)
  })
})

describe('fighterSize', () => {
  it('draws small fighters on phones, smaller still on short ones', () => {
    expect(fighterSize(390, 844, 'fighter')).toBe(112)
    expect(fighterSize(390, 844, 'worldBoss')).toBe(128)
    expect(fighterSize(360, 640, 'fighter')).toBe(96)
  })
  it('grows with the screen, a boss a little bigger than a fighter', () => {
    expect(fighterSize(800, 1000, 'fighter')).toBe(160)
    expect(fighterSize(1280, 900, 'fighter')).toBe(176)
    expect(fighterSize(1280, 900, 'boss')).toBe(200)
    expect(fighterSize(1280, 900, 'worldBoss')).toBe(224)
  })
})
