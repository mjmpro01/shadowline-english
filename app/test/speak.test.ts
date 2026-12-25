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

describe('ReplySpeaker with the cloud voice', () => {
  const browser: string[] = []
  let played: string[] = []
  let element: {
    src: string
    onended: (() => void) | null
    onerror: (() => void) | null
    play: () => Promise<void>
    pause: () => void
  }
  const install = () => {
    played = []
    element = {
      src: '',
      onended: null,
      onerror: null,
      play: () => {
        played.push(element.src)
        return Promise.resolve()
      },
      pause: () => {},
    }
    vi.stubGlobal('Audio', function Audio() {
      return element
    })
    vi.stubGlobal('URL', { createObjectURL: (b: Blob & { text?: string }) => `blob:${(b as unknown as { said: string }).said}` })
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
        speak: (u: Utterance) => {
          browser.push(u.text)
          setTimeout(() => u.onend?.(), 0)
        },
        cancel: vi.fn(),
      },
    })
  }
  const tick = () => new Promise((r) => setTimeout(r, 0))
  afterEach(() => {
    browser.length = 0
    vi.unstubAllGlobals()
  })

  it('plays each piece in turn, without its Markdown, and is done after the last', async () => {
    install()
    const asked: string[] = []
    const fetcher = (text: string) => {
      asked.push(text)
      return Promise.resolve({ said: text } as unknown as Blob)
    }
    const done = vi.fn()
    const speaker = new ReplySpeaker(done, fetcher)
    speaker.feed('Say **cloud one**. Then')
    speaker.feed('Say **cloud one**. Then cloud two!', true)
    await tick()
    expect(asked).toEqual(['Say cloud one.', 'Then cloud two!'])
    expect(played).toEqual(['blob:Say cloud one.'])
    element.onended?.()
    await tick()
    expect(played).toEqual(['blob:Say cloud one.', 'blob:Then cloud two!'])
    expect(done).not.toHaveBeenCalled()
    element.onended?.()
    await tick()
    expect(done).toHaveBeenCalledOnce()
    expect(browser).toEqual([])
  })

  it('says a piece the cloud could not read, and the rest, in the browser voice', async () => {
    install()
    let calls = 0
    const fetcher = () => {
      calls += 1
      return Promise.reject(new Error('the day is used up'))
    }
    const done = vi.fn()
    const speaker = new ReplySpeaker(done, fetcher)
    speaker.feed('Failing piece one. ')
    await tick()
    await tick()
    speaker.feed('Failing piece one. Then two.', true)
    for (let i = 0; i < 6; i++) await tick()
    expect(calls).toBe(1)
    expect(browser).toEqual(['Failing piece one.', 'Then two.'])
    expect(played).toEqual([])
    expect(done).toHaveBeenCalledOnce()
  })
})
