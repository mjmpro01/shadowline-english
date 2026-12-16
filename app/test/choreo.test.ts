import { describe, expect, it } from 'vitest'
import { flashColour, script, type ChoreoContext } from '../src/lib/choreo'
import type { DuelTurn } from '../src/repository'

type Turn = Pick<DuelTurn, 'move' | 'skill' | 'countered' | 'taken' | 'dealt' | 'shielded'>
const turn = (t: Partial<Turn>): Turn => ({ move: 'light', dealt: 10, taken: 0, ...t })
const ctx = (c: Partial<ChoreoContext> = {}): ChoreoContext => ({ block: false, over: false, ultimateLands: 1200, ...c })

const ALL: Array<[string, Turn, Partial<ChoreoContext>]> = [
  ['light', turn({}), {}],
  ['heavy', turn({ move: 'heavy' }), {}],
  ['late light', turn({ countered: true, taken: 4 }), {}],
  ['late heavy', turn({ move: 'heavy', countered: true, taken: 4 }), {}],
  ['parry', turn({ move: 'block' }), { block: true }],
  ['punished', turn({ move: 'hit', dealt: 0, taken: 8 }), {}],
  ['shielded', turn({ move: 'hit', dealt: 0, taken: 0, shielded: true }), {}],
  ['smashed', turn({ move: 'hit', dealt: 0, taken: 15 }), { block: true }],
  ['ultimate', turn({ move: 'ultimate', skill: 'crit' }), {}],
  ...(['crit', 'combo', 'drain', 'heal', 'stun', 'focus'] as const).map(
    (skill): [string, Turn, Partial<ChoreoContext>] => [`special ${skill}`, turn({ move: 'special', skill }), {}],
  ),
]

describe('a turn fought up close', () => {
  it.each(ALL)('%s ends with both fighters back on their marks, in time', (_, t, c) => {
    const s = script(t, ctx(c))
    const last = { me: 'home', opp: 'home' }
    for (const b of s.beats) {
      if (b.me) last.me = b.me.at
      if (b.opp) last.opp = b.opp.at
    }
    expect(last).toEqual({ me: 'home', opp: 'home' })
    expect(s.beats.every((b, i) => i === 0 || b.at >= s.beats[i - 1].at)).toBe(true)
    expect(s.length).toBeGreaterThan(s.beats[s.beats.length - 1].at)
    // Nothing on the stage outlasts the turn by much.
    expect(s.length).toBeLessThanOrEqual(t.move === 'ultimate' ? 1200 + 1800 : 2000)
  })

  it.each(ALL)('%s makes a sound on every blow, and shows each number once', (_, t, c) => {
    const s = script(t, ctx(c))
    for (const b of s.beats) if (b.spark) expect(b.sfx?.length ?? 0).toBeGreaterThan(0)
    const dealt = s.beats.filter((b) => b.pop === 'dealt').length
    const taken = s.beats.filter((b) => b.pop === 'taken').length
    expect(dealt).toBe(t.dealt > 0 ? 1 : 0)
    expect(taken).toBe(t.taken > 0 ? 1 : 0)
  })

  it('dashes in for a quick blow and lands two jabs', () => {
    const s = script(turn({}), ctx())
    expect(s.kind).toBe('light')
    expect(s.beats[0].me).toMatchObject({ at: 'close', ghost: true })
    expect(s.beats.filter((b) => b.hits?.side === 'me').map((b) => b.hits?.n)).toEqual([1, 2])
  })

  it('throws the opponent up with the last of a heavy string, and lets them land', () => {
    const s = script(turn({ move: 'heavy' }), ctx())
    const launch = s.beats.find((b) => b.opp?.air)
    expect(launch?.hits?.n).toBe(3)
    expect(s.beats.find((b) => b.sfx?.includes('land'))?.at).toBeGreaterThan(launch!.at)
  })

  it('answers a late blow after it lands', () => {
    const s = script(turn({ move: 'heavy', countered: true, taken: 5 }), ctx())
    const dealt = s.beats.find((b) => b.pop === 'dealt')!
    const taken = s.beats.find((b) => b.pop === 'taken')!
    expect(taken.at).toBeGreaterThan(dealt.at)
    expect(taken.fx).toBe('counter')
  })

  it('vanishes behind the opponent for a critical blow', () => {
    const s = script(turn({ move: 'special', skill: 'crit' }), ctx())
    expect(s.beats.some((b) => b.me?.at === 'behind')).toBe(true)
    expect(s.beats.find((b) => b.pop === 'dealt')?.flash).toBe('skill')
  })

  it('lands five blows in a flurry', () => {
    const s = script(turn({ move: 'special', skill: 'combo' }), ctx())
    expect(Math.max(...s.beats.map((b) => b.hits?.n ?? 0))).toBe(5)
  })

  it('throws a beam from range: no dash', () => {
    const s = script(turn({ move: 'special', skill: 'focus' }), ctx())
    expect(s.beats.every((b) => !b.me || b.me.at === 'home')).toBe(true)
  })

  it('plays a missed big attack as the opponent’s own skill', () => {
    const s = script(turn({ move: 'hit', dealt: 0, taken: 15 }), ctx({ block: true }))
    expect(s.kind).toBe('smashed')
    expect(s.beats.some((b) => b.flash === 'theirSkill')).toBe(true)
    expect(s.beats.some((b) => b.me?.air)).toBe(true)
  })

  it('parries a blocked big attack, then hits back', () => {
    const s = script(turn({ move: 'block' }), ctx({ block: true }))
    expect(s.kind).toBe('parry')
    const parry = s.beats.find((b) => b.me?.anim === 'block')!
    expect(parry.sfx).toContain('clash')
    expect(s.beats.find((b) => b.pop === 'dealt')!.at).toBeGreaterThan(parry.at)
  })

  it('starts the ultimate with its cut-in, and lands it when the cut-in clears', () => {
    const s = script(turn({ move: 'ultimate', skill: 'heal' }), ctx({ ultimateLands: 900 }))
    expect(s.beats[0]).toMatchObject({ at: 0, cutIn: true })
    expect(s.beats.filter((b) => !b.cutIn).every((b) => b.at >= 900)).toBe(true)
    expect(s.beats.some((b) => b.sfx?.includes('special:heal'))).toBe(true)
  })

  it('plays the fight’s last blow slowly, and waits for it', () => {
    const fast = script(turn({ move: 'heavy' }), ctx())
    const slow = script(turn({ move: 'heavy' }), ctx({ over: true }))
    const last = slow.beats.find((b) => b.pop === 'dealt')!
    expect(last).toMatchObject({ slow: true, zoom: 'opp' })
    expect(slow.length).toBeGreaterThan(fast.length)
  })

  it('stands still for a viewer who wants less motion', () => {
    for (const [, t, c] of ALL) {
      const s = script(t, ctx({ ...c, reduced: true }))
      expect(s.kind).toBe('plain')
      expect(s.beats.every((b) => (!b.me || b.me.at === 'home') && (!b.opp || b.opp.at === 'home'))).toBe(true)
      expect(s.beats.some((b) => b.hitstop || b.zoom || b.shake)).toBe(false)
    }
  })

  it('colours a flash by whose skill it is', () => {
    expect(flashColour('skill', '#f00', '#00f')).toBe('#f00')
    expect(flashColour('theirSkill', '#f00', '#00f')).toBe('#00f')
    expect(flashColour('#fff', '#f00', '#00f')).toBe('#fff')
    expect(flashColour(undefined, '#f00', '#00f')).toBeUndefined()
  })
})
