import { describe, expect, it } from 'vitest'
import { answerIds, gapsOf, playsLeft, toeicAnswered, toeicPhoto } from '../src/lib/toeic'
import type { BankPart, BankTest } from '../src/repository'

const parts: BankPart[] = [
  { part: 1, listening: true, items: [{ id: 'toeic-p1-01', type: 'p1', part: 1, options: ['A', 'B', 'C', 'D'] }] },
  {
    part: 3,
    listening: true,
    items: [
      {
        id: 'toeic-p3-01',
        type: 'listening',
        part: 3,
        questions: [
          { id: 'toeic-p3-01-q1', kind: 'choice', q: 'Why?', options: ['a', 'b'] },
          { id: 'toeic-p3-01-q2', kind: 'choice', q: 'When?', options: ['a', 'b'] },
        ],
      },
    ],
  },
]

describe('the TOEIC mini tests', () => {
  it('keeps part 1, 2 and 5 answers under the item, the others under each question', () => {
    expect(answerIds(parts[0])).toEqual(['toeic-p1-01'])
    expect(answerIds(parts[1])).toEqual(['toeic-p3-01-q1', 'toeic-p3-01-q2'])
    const test = { parts } as BankTest
    expect(toeicAnswered(test, { 'toeic-p1-01': 2, 'toeic-p3-01-q2': 0 })).toEqual({ done: 2, total: 3 })
  })

  it('plays a recording once in a test, as often as wanted in practice', () => {
    expect(playsLeft(undefined, false)).toBe(1)
    expect(playsLeft(1, false)).toBe(0)
    expect(playsLeft(5, true)).toBeNull()
  })

  it("cuts part 6's text at its numbered gaps", () => {
    expect(gapsOf('We will be [1] on Saturday. [2], the lift')).toEqual(['We will be ', 1, ' on Saturday. ', 2, ', the lift'])
  })

  it('finds a photo by its image id', () => {
    expect(toeicPhoto('toeic-p1-01')).toBe('/toeic/p1/toeic-p1-01.webp')
  })
})
