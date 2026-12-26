import { describe, expect, it } from 'vitest'
import { statusCounts, topicProgress, topicState, TOEIC_TOPIC_MARK } from '../src/lib/toeicWords'
import { TOEIC_TOPICS } from '../src/repository'

describe('TOEIC topics', () => {
  it('give each topic a mark', () => {
    for (const t of TOEIC_TOPICS) expect(TOEIC_TOPIC_MARK[t]).toBeTruthy()
  })

  it('count progress as words started out of the topic', () => {
    expect(topicProgress({ started: 0, total: 50 })).toBe(0)
    expect(topicProgress({ started: 10, total: 50 })).toBe(20)
    expect(topicProgress({ started: 50, total: 50 })).toBe(100)
    expect(topicProgress({ started: 60, total: 50 })).toBe(100)
    expect(topicProgress({ started: 3, total: 0 })).toBe(0)
  })

  it('say whether a topic is new, under way or done', () => {
    expect(topicState({ started: 0, total: 50 })).toBe('new')
    expect(topicState({ started: 1, total: 50 })).toBe('started')
    expect(topicState({ started: 50, total: 50 })).toBe('done')
  })

  it('count words by status', () => {
    expect(statusCounts([{ status: 'new' }, { status: 'known' }, { status: 'new' }])).toEqual({
      new: 2,
      learning: 0,
      known: 1,
    })
  })
})
