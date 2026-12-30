import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { askedAgain, PRACTICE, practiceOf, sentence, stepsOf } from '../src/lib/look'
import { ACTIONS } from '../src/lib/lookActions'
import type { LookPicture, LookUnit } from '../src/repository'

const units = (JSON.parse(readFileSync(new URL('../../server/internal/look/units.json', import.meta.url), 'utf8')) as LookUnit[]).map(
  (u) => ({ ...u, known: [] }) as LookUnit,
)

/** The same numbers every time. */
function seeded(seed: number) {
  let n = seed
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}

describe('Nhìn là hiểu', () => {
  it('can draw everything the lessons talk about', () => {
    for (const verb of units.flatMap((u) => u.verbs)) {
      expect(ACTIONS[verb.id], verb.id).toBeTypeOf('function')
      for (const object of Object.keys(verb.objects)) expect(ACTIONS[verb.id](object, 'man').pose, `${verb.id} ${object}`).toBeTruthy()
    }
  })

  it('says what is in a picture', () => {
    const say = (verb: string, picture: Omit<LookPicture, 'verb'>) =>
      sentence(units.flatMap((u) => u.verbs).find((v) => v.id === verb)!, { ...picture, verb })
    expect(say('eat', { who: 'girl', object: 'apple' })).toBe('The girl is eating an apple.')
    expect(say('puton', { who: 'man', object: 'glasses' })).toBe('The man is putting on his glasses.')
    expect(say('give', { who: 'man', object: 'flower' })).toBe('The man is giving the woman a flower.')
    expect(say('shake', { who: 'girl', object: '' })).toBe('The girl is shaking hands with the boy.')
    expect(say('run', { who: 'boy', object: '' })).toBe('The boy is running.')
  })

  it('shows each action twice before it is asked, and never two answers', () => {
    for (let seed = 1; seed < 40; seed++) {
      units.forEach((unit, i) => {
        const lesson = { ...unit, known: units.slice(0, i).flatMap((u) => u.verbs) }
        const met: Record<string, number> = {}
        const steps = stepsOf(lesson, seeded(seed * 97 + i))
        for (const s of steps) {
          if (s.kind === 'meet') met[s.verb.id] = (met[s.verb.id] ?? 0) + 1
          if (s.kind !== 'pick' && s.kind !== 'say') continue
          if (unit.verbs.some((v) => v.id === s.verb)) expect(met[s.verb]).toBe(2)
          expect(s.options[s.answer]).toBeTruthy()
          expect(new Set(s.options.map((o) => JSON.stringify(o))).size, JSON.stringify(s)).toBe(s.options.length)
          if (s.kind === 'pick' && !s.story) {
            const right = s.options[s.answer]
            expect(sentence(unit.verbs.find((v) => v.id === s.verb)!, right)).toBe(s.text)
          }
        }
        expect(Object.values(met)).toEqual([2, 2, 2, 2, 2])
        expect(steps.filter((s) => s.kind === 'story')).toHaveLength(6)
      })
    }
  })

  it('makes practice of every lesson, other questions each time, and each with one answer', () => {
    const verbs = units.flatMap((u) => u.verbs)
    const texts = new Set<string>()
    for (let seed = 1; seed < 80; seed++) {
      // Of one lesson alone, too: the least there is to choose from.
      for (const from of [verbs, units[seed % units.length].verbs]) {
        const steps = practiceOf(from, seeded(seed * 131))
        expect(steps).toHaveLength(PRACTICE)
        for (const s of steps) {
          if (s.kind !== 'pick' && s.kind !== 'say') throw new Error(s.kind)
          texts.add(s.text)
          expect(s.text).not.toMatch(/undefined|\{|  /)
          expect(s.options.length, s.text).toBeGreaterThan(1)
          expect(s.options[s.answer], s.text).toBeTruthy()
          expect(new Set(s.options.map((o) => JSON.stringify(o))).size, JSON.stringify(s)).toBe(s.options.length)
          if (s.kind === 'say') expect(s.told).toMatch(/^(He|She) is /)
          // Somebody reading is sitting as well.
          if (s.text.includes('sitting') && s.kind === 'pick')
            expect(s.options.filter((o) => ['read', 'write', 'type', 'sew', 'raise'].includes(o.verb))).toEqual([])
        }
      }
    }
    expect(texts.size).toBeGreaterThan(400)
  })

  it('asks a missed question once more, before the story', () => {
    const steps = stepsOf(units[1], seeded(5))
    const at = steps.findIndex((s) => s.kind === 'pick')
    const more = askedAgain(steps, at)
    const again = more.findIndex((s) => 'again' in s)
    expect(more).toHaveLength(steps.length + 1)
    expect(more[again + 1].kind).toBe('story')
    expect(askedAgain(more, again)).toBe(more)
    const practice = practiceOf(units[0].verbs, seeded(3))
    expect(askedAgain(practice, 0).at(-1)).toMatchObject({ again: true, text: (practice[0] as { text: string }).text })
    const inStory = steps.findIndex((s) => s.kind === 'pick' && s.story)
    expect(askedAgain(steps, inStory)[inStory + 1]).toMatchObject({ again: true })
  })
})
