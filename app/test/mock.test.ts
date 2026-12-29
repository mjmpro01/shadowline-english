import { beforeEach, describe, expect, it, vi } from 'vitest'
import { byKind, catchUp, loadRun, nextSection, resumeAt, runOver, saveRun, sectionOf, startRun } from '../src/lib/mock'
import type { Mock, MockPaper } from '../src/repository'

const paper: MockPaper = {
  id: 'writing-1',
  skill: 'writing',
  number: 1,
  minutes: 60,
  sections: [
    { kind: 'sentence', first: 1, last: 5, seconds: 480 },
    { kind: 'email', first: 6, last: 6, seconds: 600 },
    { kind: 'opinion', first: 7, last: 7, seconds: 1800 },
  ],
  items: [],
}

describe('a writing test under way', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    })
  })

  it('goes on to the next section when the time is up, and not before', () => {
    const run = startRun(paper, 1000)
    expect(catchUp(paper, run, 1000 + 479_999)).toBe(run)
    expect(catchUp(paper, run, 1000 + 480_000)).toMatchObject({ section: 1, endsAt: 1000 + 1_080_000 })
  })

  it('does not wait for a closed tab', () => {
    const run = startRun(paper, 0)
    expect(catchUp(paper, run, 1_100_000)).toMatchObject({ section: 2, endsAt: 2_880_000 })
    expect(runOver(paper, catchUp(paper, run, 9_999_999))).toBe(true)
  })

  it('gives the next section its whole time when moved on early', () => {
    const run = nextSection(paper, { ...startRun(paper, 0), texts: { 1: 'Hi' } }, 60_000)
    expect(run).toEqual({ section: 1, endsAt: 660_000, texts: { 1: 'Hi' } })
  })

  it('is kept on the device until it is forgotten', () => {
    const run = startRun(paper, 5)
    saveRun(paper.id, run)
    expect(loadRun(paper.id)).toEqual(run)
    saveRun(paper.id, null)
    expect(loadRun(paper.id)).toBeNull()
    localStorage.setItem('shadowline.mock.writing-1', '{oops')
    expect(loadRun(paper.id)).toBeNull()
  })
})

describe('a mock test', () => {
  it('goes on after the last question answered, skipped ones left behind', () => {
    const answers = (numbers: number[]) => ({ answers: numbers.map((number) => ({ number })) }) as unknown as Mock
    expect(resumeAt(answers([]))).toBe(1)
    expect(resumeAt(answers([1, 2, 4]))).toBe(5)
  })

  it('knows the section of a question', () => {
    expect(sectionOf(paper, 5)?.kind).toBe('sentence')
    expect(sectionOf(paper, 6)?.kind).toBe('email')
    expect(sectionOf(paper, 8)).toBeUndefined()
  })

  it('adds up each kind, without what could not be processed', () => {
    const mark = { max: 3, comment: '', corrections: [], better: '' }
    expect(
      byKind([
        { ...mark, number: 1, kind: 'read', score: 3 },
        { ...mark, number: 2, kind: 'read', score: 0, missing: 'blank' },
        { ...mark, number: 3, kind: 'photo', score: 0, missing: 'failed' },
      ]),
    ).toEqual([{ kind: 'read', score: 3, max: 6 }])
  })
})
