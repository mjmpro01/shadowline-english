import { describe, expect, it } from 'vitest'
import { bossDaysLeft } from '../src/lib/duel'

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
