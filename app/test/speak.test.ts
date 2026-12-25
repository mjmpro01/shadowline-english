import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReplySpeaker, sayable, speakable, voiceSegments } from '../src/lib/speak'

describe('which phrases in an answer can be heard', () => {
  it('English words and sentences can', () => {
    expect(sayable('affect')).toBe(true)
    expect(sayable("I'll be there for you")).toBe(true)
    expect(sayable('break the ice')).toBe(true)
  })

  it('Vietnamese, IPA, numbers and long passages cannot', () => {
    expect(sayable('Mẹo:')).toBe(false)
    expect(sayable('từ vựng toán học')).toBe(false)
    expect(sayable('/ðə/')).toBe(false)
    expect(sayable('44')).toBe(false)
    expect(sayable('a '.repeat(80))).toBe(false)
  })
})

describe('speakable', () => {
  it('leaves out Markdown, IPA and emoji', () => {
    expect(speakable('Say **think** /θɪŋk/ with your tongue out 👅')).toBe('Say think with your tongue out')
    expect(speakable('- one\n- two')).toBe('one\ntwo')
  })
  it('keeps slashes that are not IPA', () => {
    expect(speakable('and/or')).toBe('and/or')
  })
})

describe('voiceSegments', () => {
  it('says English in English', () => {
    expect(voiceSegments('Nice! Where did you go?')).toEqual([{ text: 'Nice! Where did you go?', lang: 'en' }])
  })
  it('says the quoted English inside Vietnamese in the English voice', () => {
    expect(voiceSegments('Bạn có thể nói "break the ice" khi mới gặp ai đó.')).toEqual([
      { text: 'Bạn có thể nói', lang: 'vi' },
      { text: 'break the ice', lang: 'en' },
      { text: 'khi mới gặp ai đó.', lang: 'vi' },
    ])
  })
  it('keeps a quote that is not English in the Vietnamese voice', () => {
    expect(voiceSegments('Chữ "ơ" khó đấy.')).toEqual([{ text: 'Chữ "ơ" khó đấy.', lang: 'vi' }])
  })
  it('switches voice sentence by sentence', () => {
    expect(voiceSegments('Đúng rồi. Try it again!')).toEqual([
      { text: 'Đúng rồi.', lang: 'vi' },
      { text: 'Try it again!', lang: 'en' },
    ])
  })
})

describe('ReplySpeaker', () => {
  const said: SpeechSynthesisUtterance[] = []
  const install = () => {
    class Utterance {
      text: string
      lang = ''
      rate = 1
      volume = 1
      voice: unknown = null
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
    vi.stubGlobal('window', {
      speechSynthesis: {
        getVoices: () => [],
        speak: (u: SpeechSynthesisUtterance) => said.push(u),
        cancel: vi.fn(),
      },
    })
  }
  afterEach(() => {
    said.length = 0
    vi.unstubAllGlobals()
  })

  it('says each sentence once it is complete, and tells when it is done', () => {
    install()
    const done = vi.fn()
    const speaker = new ReplySpeaker(done)
    speaker.feed('Oh, you went')
    expect(said).toHaveLength(0)
    speaker.feed('Oh, you went to the beach? Nice')
    expect(said.map((u) => u.text)).toEqual(['Oh, you went to the beach?'])
    speaker.feed('Oh, you went to the beach? Nice! Who with?', true)
    expect(said.map((u) => u.text)).toEqual(['Oh, you went to the beach?', 'Nice! Who with?'])
    said[0].onend?.(new Event('end') as SpeechSynthesisEvent)
    expect(done).not.toHaveBeenCalled()
    said[1].onend?.(new Event('end') as SpeechSynthesisEvent)
    expect(done).toHaveBeenCalledOnce()
    expect(said[0].lang).toBe('en-US')
  })

  it('says Vietnamese in a Vietnamese voice', () => {
    install()
    new ReplySpeaker().feed('Câu này đúng rồi.', true)
    expect(said[0].lang).toBe('vi-VN')
  })

  it('says nothing more and reports nothing once stopped', () => {
    install()
    const done = vi.fn()
    const speaker = new ReplySpeaker(done)
    speaker.feed('One. ')
    speaker.stop()
    speaker.feed('One. Two.', true)
    said[0].onend?.(new Event('end') as SpeechSynthesisEvent)
    expect(said).toHaveLength(1)
    expect(done).not.toHaveBeenCalled()
  })

  it('is done at once when there is nothing to say', () => {
    install()
    const done = vi.fn()
    new ReplySpeaker(done).feed('👍', true)
    expect(done).toHaveBeenCalledOnce()
  })
})
