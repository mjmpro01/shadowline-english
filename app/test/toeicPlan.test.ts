import { describe, expect, it } from 'vitest'
import { en } from '../src/i18n/en'
import { stageOf, taskPath } from '../src/lib/toeicPlan'
import type { ToeicTask } from '../src/repository'

const task = (t: Partial<ToeicTask> & Pick<ToeicTask, 'kind'>): ToeicTask => ({ minutes: 10, need: 1, ...t })

describe('the TOEIC plan', () => {
  it('leads to where each task is done', () => {
    expect(taskPath(task({ kind: 'part', part: 5 }))).toBe('/toeic/practice/5')
    expect(taskPath(task({ kind: 'words', topic: 'office' }))).toBe('/vocabulary/toeic/office')
    expect(taskPath(task({ kind: 'test', test: 'toeic-t1' }))).toBe('/tests/toeic-t1')
    expect(taskPath(task({ kind: 'mistakes' }))).toBe('/review')
    expect(taskPath(task({ kind: 'mockWriting' }))).toBe('/mocks')
  })

  it('says what each stretch before the exam is for', () => {
    const stages = [null, -3, 0, 1, 2, 14, 15, 28, 29].map((daysLeft) => stageOf({ daysLeft, tasks: [] }).split('.')[2])
    expect(stages).toEqual(['open', 'past', 'exam', 'eve', 'last', 'last', 'full', 'full', 'build'])
    for (const s of stages) expect(en).toHaveProperty([`toeicPlan.stage.${s}`])
  })
})
