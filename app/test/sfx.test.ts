import { afterEach, describe, expect, it, vi } from 'vitest'
import { fileFor, forgetRecorded, loadRecorded, play, setSoundOn, soundOn, unlockSound } from '../src/lib/sfx'

describe('the duel’s sounds', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('make nothing, and break nothing, where there is no Web Audio', () => {
    expect(() => {
      unlockSound()
      play('heavy')
      play('win')
    }).not.toThrow()
  })

  it('are on until turned off, and stay off', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
    expect(soundOn()).toBe(true)
    setSoundOn(false)
    expect(soundOn()).toBe(false)
    setSoundOn(true)
    expect(soundOn()).toBe(true)
  })

  it('stay on when storage refuses', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('private window')
      },
      setItem: () => {
        throw new Error('private window')
      },
    })
    expect(soundOn()).toBe(true)
    expect(() => setSoundOn(false)).not.toThrow()
  })
})

describe('recorded sounds', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    forgetRecorded()
  })

  it('are named after their file: a skill by the skill', () => {
    expect(fileFor('special:crit')).toBe('crit')
    expect(fileFor('dash')).toBe('dash')
  })

  it('are fetched later when there was no sound to fetch them for at first', async () => {
    let fetched = 0
    vi.stubGlobal('fetch', async () => {
      fetched++
      return { ok: false }
    })
    await loadRecorded(['crit'])
    expect(fetched).toBe(0)
    vi.stubGlobal('window', {
      AudioContext: class {
        state = 'running'
        resume() {}
      },
    })
    await loadRecorded(['crit'])
    expect(fetched).toBe(1)
  })

  it('play from their file when delivered, and are made when not', async () => {
    const started: string[] = []
    const made: string[] = []
    const node = () => ({ connect: (n: unknown) => n ?? node(), gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} } })
    class FakeAudio {
      state = 'running'
      currentTime = 0
      sampleRate = 8000
      destination = {}
      resume() {}
      decodeAudioData(buf: ArrayBuffer) {
        return Promise.resolve({ name: new TextDecoder().decode(buf) })
      }
      createBufferSource() {
        const src = { buffer: null as { name: string } | null, connect: () => node(), start: () => started.push(src.buffer!.name) }
        return src
      }
      createGain = node
      createBiquadFilter = () => ({ ...node(), type: '', frequency: { value: 0 } })
      createBuffer = () => ({ getChannelData: () => new Float32Array(4) })
      createOscillator() {
        return {
          type: '',
          frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
          connect: () => node(),
          start: () => made.push('tone'),
          stop() {},
        }
      }
    }
    vi.stubGlobal('window', { AudioContext: FakeAudio })
    vi.stubGlobal('fetch', async (url: string) => {
      const name = url.split('/').pop()!.replace('.mp3', '')
      if (name === 'missing') return { ok: false }
      return { ok: true, arrayBuffer: async () => new TextEncoder().encode(name).buffer }
    })
    await loadRecorded(['crit', 'dash', 'missing'])
    play('special:crit')
    play('dash')
    expect(started).toEqual(['crit', 'dash'])
    expect(made).toEqual([])
    play('clash')
    expect(made.length).toBeGreaterThan(0)
  })
})
