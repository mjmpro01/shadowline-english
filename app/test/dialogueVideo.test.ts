import { describe, expect, it } from 'vitest'
import { hasVideo, mutedFor } from '../src/lib/dialogueVideo'
import type { DialogueLine } from '../src/repository'

const line = (speaker: 'A' | 'B', clipId?: string): DialogueLine => ({ speaker, name: speaker, text: 'Hi.', vi: 'Chào.', clipId })

describe('a video dialogue', () => {
  it('is one whose lines have clips', () => {
    expect(hasVideo([line('A', 'c1'), line('B', 'c2')])).toBe(true)
    expect(hasVideo([line('A'), line('B')])).toBe(false)
  })

  it("plays the learner's own lines muted, the other side with sound", () => {
    expect(mutedFor(line('A', 'c1'), 'A')).toBe(true)
    expect(mutedFor(line('B', 'c2'), 'A')).toBe(false)
    expect(mutedFor(line('A', 'c1'), '')).toBe(false)
  })
})
