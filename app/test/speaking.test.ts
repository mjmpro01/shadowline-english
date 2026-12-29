import { describe, expect, it } from 'vitest'
import { clock, heardOf, nextQuestion, pace } from '../src/lib/speaking'

describe('speaking', () => {
  it('goes through the three questions of a set', () => {
    expect(nextQuestion('answer', 'coffee-1')).toBe('coffee-2')
    expect(nextQuestion('answer', 'coffee-2')).toBe('coffee-3')
    expect(nextQuestion('answer', 'coffee-3')).toBeNull()
    expect(nextQuestion('info', 'workshop-1')).toBe('workshop-2')
    expect(nextQuestion('photo', 'photo-1')).toBeNull()
  })

  it('tells the pace only when there is enough to tell it from', () => {
    expect(pace('one two three four five six', 3)).toBe(120)
    expect(pace('one two', 3)).toBeNull()
    expect(pace('one two three four five', 0)).toBeNull()
  })

  it('counts the words heard', () => {
    expect(heardOf({ accuracy: 0.5, line: [{ text: 'main', heard: true }, { text: 'entrance.', heard: false }] })).toEqual({ heard: 1, total: 2 })
  })

  it('reads seconds as a clock, never below nothing', () => {
    expect(clock(44.2)).toBe('0:45')
    expect(clock(61)).toBe('1:01')
    expect(clock(-3)).toBe('0:00')
  })
})
