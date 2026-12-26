import { describe, expect, it } from 'vitest'
import { accuracy, itemAnswerIds, itemAnswered, nextItem, setQuestions, setScore } from '../src/lib/toeicPractice'
import type { BankItem, BankToeicItem, ToeicCheck } from '../src/repository'

const p5: BankToeicItem = { id: 'p5-1', type: 'gv', part: 5, stem: 'A ___ B', options: ['a', 'b', 'c', 'd'] }
const p3: BankToeicItem = {
  id: 'p3-1',
  type: 'listening',
  part: 3,
  questions: [
    { id: 'q1', kind: 'choice', q: 'Why?', options: ['a', 'b', 'c', 'd'] },
    { id: 'q2', kind: 'choice', q: 'Who?', options: ['a', 'b', 'c', 'd'] },
  ],
}
const check = (right: number, asked: number): ToeicCheck => ({ item: {} as BankItem, answers: {}, right, asked })

describe('part practice', () => {
  it('keeps an item’s answers under the item or its questions', () => {
    expect(itemAnswerIds(p5)).toEqual(['p5-1'])
    expect(itemAnswerIds(p3)).toEqual(['q1', 'q2'])
    expect(setQuestions([p5, p3])).toBe(3)
  })

  it('knows when an item is fully answered', () => {
    expect(itemAnswered(p3, { q1: 0 })).toBe(false)
    expect(itemAnswered(p3, { q1: 0, q2: 3 })).toBe(true)
    expect(itemAnswered(p5, { 'p5-1': 0 })).toBe(true)
  })

  it('works out the accuracy, none before an answer', () => {
    expect(accuracy({ asked: 0, right: 0 })).toBeNull()
    expect(accuracy({ asked: 3, right: 2 })).toBe(67)
  })

  it('moves on to the first item not checked', () => {
    expect(nextItem({ items: [p5, p3], checked: {} })).toBe(0)
    expect(nextItem({ items: [p5, p3], checked: { 'p5-1': check(1, 1) } })).toBe(1)
    expect(nextItem({ items: [p5, p3], checked: { 'p5-1': check(1, 1), 'p3-1': check(1, 2) } })).toBe(2)
  })

  it('adds up a set', () => {
    expect(setScore({ checked: { a: check(1, 1), b: check(1, 2) } })).toEqual({ right: 2, asked: 3 })
  })
})
