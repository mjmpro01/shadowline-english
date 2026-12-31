import { describe, expect, it } from 'vitest'
import { dotsOf, partsOf, practiceFor, standing, weakest } from '../src/lib/toeicProgress'
import type { ToeicPart, ToeicScore, ToeicSkill } from '../src/repository'

const score = (skill: ToeicSkill, n: number): ToeicScore => ({ skill, score: n, at: '2026-12-01T00:00:00Z', mini: false })
const part = (skill: ToeicSkill, name: string, got: number, of: number): ToeicPart => ({ skill, part: name, got, of })

describe('TOEIC progress', () => {
  it('stands at the latest score, and at both halves together', () => {
    const scores = [score('listening', 200), score('speaking', 90), score('listening', 300)]
    expect(standing(scores, 'speaking')).toBe(90)
    expect(standing(scores, 'writing')).toBeNull()
    expect(standing(scores, 'listeningReading')).toBeNull()
    expect(standing([...scores, score('reading', 250)], 'listeningReading')).toBe(550)
  })

  it('names the weakest kind only when there is one', () => {
    expect(weakest([part('reading', 'p5', 1, 10)])).toBeNull()
    expect(weakest([part('reading', 'p5', 9, 10), part('reading', 'p6', 19, 20)])).toBeNull()
    expect(weakest([part('reading', 'p5', 6, 10), part('reading', 'p6', 10, 20)])?.part).toBe('p6')
  })

  it('lists the kinds in the order of the exam, each with somewhere to practise', () => {
    const parts = [part('writing', 'opinion', 1, 5), part('reading', 'p7', 1, 2), part('writing', 'sentence', 1, 3)]
    const writing = partsOf({ goal: { listeningReading: null, speaking: null, writing: null, examOn: null, minutes: null }, daysLeft: null, scores: [], parts }, 'writing')
    expect(writing.map((p) => p.part)).toEqual(['sentence', 'opinion'])
    expect(writing.map(practiceFor)).toEqual(['/mocks', '/writing'])
    expect(practiceFor(part('listening', 'p3', 1, 3))).toBe('/toeic/practice/3')
  })

  it('draws the last twelve scores on the scale of the skill', () => {
    const box = { left: 0, right: 110, top: 0, bottom: 100 }
    const dots = dotsOf(Array.from({ length: 15 }, (_, i) => score('writing', i * 10)), 'writing', box)
    expect(dots).toHaveLength(12)
    expect(dots[0]).toMatchObject({ x: 0, score: 30, y: 85 })
    expect(dots[11]).toMatchObject({ x: 110, score: 140 })
  })
})
