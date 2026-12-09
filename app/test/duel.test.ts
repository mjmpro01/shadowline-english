import { describe, expect, it } from 'vitest'
import { daysToEarn, fxFor, optionKey, percent, pickLetter, pickTile, spelled, swing, timeShare } from '../src/lib/duel'

describe('a duel on screen', () => {
  it('counts the time down from the whole to nothing', () => {
    expect(timeShare(0, 10_000, 0)).toBe(1)
    expect(timeShare(0, 10_000, 2_500)).toBe(0.75)
    expect(timeShare(0, 10_000, 12_000)).toBe(0)
    expect(timeShare(5, 5, 5)).toBe(0)
  })

  it('puts letters back in order, tapped or typed', () => {
    const letters = ['t', 'a', 'c', 'a']
    let picks = pickTile([], 2)
    picks = pickLetter(letters, picks, 'A')
    picks = pickLetter(letters, picks, 'a')
    picks = pickTile(picks, 2)
    picks = pickLetter(letters, picks, 't')
    expect(spelled(letters, picks)).toBe('caat')
    expect(pickLetter(letters, picks, 'z')).toBe(picks)
  })

  it('reads 1–4 as a choice and nothing else', () => {
    expect(optionKey('1', 4)).toBe(0)
    expect(optionKey('4', 4)).toBe(3)
    expect(optionKey('5', 4)).toBe(-1)
    expect(optionKey('a', 4)).toBe(-1)
  })

  it('fills a bar by its share', () => {
    expect(percent(19, 38)).toBe(50)
    expect(percent(-3, 38)).toBe(0)
    expect(percent(50, 38)).toBe(100)
    expect(percent(1, 0)).toBe(0)
  })

  it('says how hard an answer hit for how quick it was, like the server', () => {
    expect(swing(100)).toBe(1.6)
    expect(swing(50)).toBe(1.1)
    expect(swing(0)).toBe(0.6)
    expect(swing(140)).toBe(1.6)
  })

  it('says how many days of practice a character is away', () => {
    expect(daysToEarn(0, 50)).toBe(0)
    expect(daysToEarn(150, 50)).toBe(3)
    // Nothing earned lately: the daily goal's 20 coins a day.
    expect(daysToEarn(150, 0)).toBe(8)
  })
})

describe('what a turn draws on the stage', () => {
  const turn = (move: 'light' | 'heavy' | 'special' | 'block' | 'hit', more = {}) => ({
    move,
    taken: 0,
    countered: false,
    shielded: false,
    ...more,
  })

  it('a skill flies from the learner to the opponent', () => {
    expect(fxFor(turn('special', { skill: 'drain' }), false, 'stun').first).toEqual({ kind: 'drain', from: 'me' })
  })

  it('plain blows are a heavy or a light burst', () => {
    expect(fxFor(turn('heavy'), false, 'stun').first).toEqual({ kind: 'heavy', from: 'me' })
    expect(fxFor(turn('light'), false, 'stun').first).toEqual({ kind: 'light', from: 'me' })
    expect(fxFor(turn('block'), true, 'stun').first).toEqual({ kind: 'light', from: 'me' })
  })

  it('a missed big attack is the opponent’s own skill landing on the learner', () => {
    expect(fxFor(turn('hit', { taken: 9 }), true, 'stun').first).toEqual({ kind: 'stun', from: 'opp' })
    expect(fxFor(turn('hit', { taken: 4 }), false, 'stun').first).toEqual({ kind: 'light', from: 'opp' })
  })

  it('a late right answer is hit back, unless a stun shield took it', () => {
    expect(fxFor(turn('light', { countered: true, taken: 3 }), false, 'crit').counter).toEqual({ kind: 'light', from: 'opp' })
    expect(fxFor(turn('light', { countered: true, taken: 3, shielded: true }), false, 'crit').counter).toBeNull()
    expect(fxFor(turn('light'), false, 'crit').counter).toBeNull()
  })
})

describe('the ultimate on the stage', () => {
  it('is the skill, from the learner, drawn bigger', () => {
    const turn = { move: 'ultimate' as const, skill: 'stun' as const, taken: 0, countered: false, shielded: false }
    expect(fxFor(turn, false, 'crit').first).toEqual({ kind: 'stun', from: 'me', ultimate: true })
    expect(fxFor(turn, true, 'crit').first).toEqual({ kind: 'stun', from: 'me', ultimate: true })
  })
})
