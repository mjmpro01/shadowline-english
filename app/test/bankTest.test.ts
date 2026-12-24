import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  answered,
  bankLevelOf,
  clock,
  loadProgress,
  saveProgress,
  secondsLeft,
  spokenOf,
  verdictOf,
} from '../src/lib/bankTest'
import { reviewQuiz } from '../src/lib/mistakeQuiz'
import type { BankTest, Mistake } from '../src/repository'

const test: BankTest = {
  id: 'a1-t1',
  level: 'A1',
  title: 'Đề A1 số 1',
  minutes: 20,
  gv: [{ id: 'a1-gv-001', skill: 'grammar', tag: 'to-be', stem: 'She ___ a nurse.', options: ['is', 'are', 'am', 'be'] }],
  reading: { id: 'a1-rd-01', title: 'A note', text: 'Hi.', questions: [{ id: 'a1-rd-01-q1', kind: 'tf', q: 'Yes?', options: ['True', 'False', 'Not given'] }] },
  listening: { id: 'a1-ls-01', title: 'Café', questions: [{ id: 'a1-ls-01-q1', kind: 'choice', q: 'What?', options: ['Tea', 'Coffee'] }] },
  speaking: [
    { id: 'a1-sp-01', mode: 'read', text: 'My name is Linh and I live in Hanoi.', vi: 'Tên tôi là Linh.' },
    { id: 'a1-sp-13', mode: 'answer', text: 'Where do you live?', vi: 'Bạn sống ở đâu?', keywords: ['live', 'in'] },
  ],
}

describe('a bank test', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tests a stage at its level, Zero at A1 and Hero at B2', () => {
    expect(bankLevelOf('A0')).toBe('A1')
    expect(bankLevelOf('A2')).toBe('A2')
    expect(bankLevelOf('B2+')).toBe('B2')
  })

  it('passes at the mark and is nearly there within 20 points of it', () => {
    expect(verdictOf(70, 70)).toBe('pass')
    expect(verdictOf(55, 70)).toBe('near')
    expect(verdictOf(49, 70)).toBe('below')
  })

  it('counts the time down to zero, never below', () => {
    const start = 1_000_000
    expect(secondsLeft(start, 20, start)).toBe(1200)
    expect(secondsLeft(start, 20, start + 61_500)).toBe(1139)
    expect(secondsLeft(start, 20, start + 30 * 60_000)).toBe(0)
    expect(clock(605)).toBe('10:05')
  })

  it('marks a sentence read aloud by its words, and an answer by its keywords', () => {
    expect(spokenOf(test.speaking[0], 'my name is Linh and I live in Hanoi')).toEqual({ heard: 9, total: 9 })
    expect(spokenOf(test.speaking[0], 'my name is')).toEqual({ heard: 3, total: 9 })
    expect(spokenOf(test.speaking[1], 'I live in Hue')).toEqual({ heard: 2, total: 2 })
    expect(spokenOf(test.speaking[1], 'Hue')).toEqual({ heard: 0, total: 2 })
  })

  it('counts the questions answered, speaking aside', () => {
    expect(answered(test, {})).toEqual({ done: 0, total: 3 })
    expect(answered(test, { 'a1-gv-001': 0, 'a1-ls-01-q1': 1 })).toEqual({ done: 2, total: 3 })
  })

  it('keeps a test under way for the visit, and survives storage refused', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
    const progress = { attemptKey: 'k', startedAt: 1, answers: { x: 1 }, spoken: {}, section: 2, listens: 1 }
    saveProgress('a1-t1', progress)
    expect(loadProgress('a1-t1')).toEqual(progress)
    expect(loadProgress('a2-t1')).toBeNull()

    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(() => saveProgress('a1-t1', progress)).not.toThrow()
    expect(loadProgress('a1-t1')).toBeNull()
  })
})

describe('a bank question in Ôn lỗi sai', () => {
  it('is asked again as it was, with its options', () => {
    const m: Mistake = {
      id: 1,
      kind: 'bank',
      item: 'a1-gv-001',
      source: 'test',
      detail: { prompt: 'She ___ a nurse.', options: ['is', 'are', 'am', 'be'], answer: 'is', explain: 'Chủ ngữ số ít dùng is.' },
      misses: 1,
      streak: 0,
      dueAt: '',
      lastWrongAt: '',
      resolvedAt: null,
    }
    const [q] = reviewQuiz([m], { extras: [], mic: false, rand: () => 0.3 })
    expect(q.kind).toBe('choice')
    if (q.kind !== 'choice') return
    expect(q.q.kind).toBe('cloze')
    expect(q.q.prompt).toBe('She ___ a nurse.')
    expect(q.q.answer).toBe('is')
    expect([...q.q.options].sort()).toEqual(['am', 'are', 'be', 'is'])
  })
})
