import { describe, expect, it } from 'vitest'
import { betterTry, saidWhole, voiceOn } from '../src/lib/voiceDuel'

describe('a voice duel', () => {
  it('keeps the better try, and the later of two as good', () => {
    const line = 'What time does it start?'
    expect(betterTry(line, 'what time', 'what time does it')).toBe('what time does it')
    expect(betterTry(line, 'what time does it', 'what')).toBe('what time does it')
    expect(betterTry(line, 'what time does it', '')).toBe('what time does it')
    expect(betterTry(line, '', '')).toBe('')
    expect(betterTry(line, 'xyzzy', 'plugh')).toBe('plugh')
  })

  it('knows a line said whole, whatever its capitals and marks', () => {
    expect(saidWhole('What time is it?', 'what time is it')).toBe(true)
    expect(saidWhole('What time is it?', 'what time is')).toBe(false)
    expect(saidWhole('What time is it?', '')).toBe(false)
  })

  it('is off where the browser cannot hear', () => {
    expect(voiceOn()).toBe(false)
  })
})
