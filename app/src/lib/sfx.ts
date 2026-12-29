/**
 * The duel's sounds, made on the spot with Web Audio: no files to fetch, and
 * nothing at all where there is no Web Audio, or when the learner turned the
 * sound off. iOS lets a page make sound only after a tap, so `unlockSound` is
 * called from one before the first sound is wanted.
 */

const KEY = 'shadowline.arena.sound'

export type Sfx =
  | 'light'
  | 'heavy'
  | 'special'
  | 'block'
  | 'hit'
  | 'ko'
  | 'win'
  | 'tick'
  // Each skill sounds like what it does; 'special' is the one they share.
  | 'special:crit'
  | 'special:combo'
  | 'special:drain'
  | 'special:heal'
  | 'special:stun'
  | 'special:focus'
  // The ultimate's cut-in: a rising chord, then a boom.
  | 'ultimate'
  // Fighting up close: a dash, a blade, two blows meeting, a body thrown up
  // and landing.
  | 'dash'
  | 'slash'
  | 'clash'
  | 'launch'
  | 'land'
  // The quick games' answers: short, so the word said after is heard.
  | 'right'
  | 'wrong'

/** Whether the duel makes sound: on unless the learner turned it off. */
export function soundOn(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundOn(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // A private window may refuse; the sound then follows this visit only.
  }
}

type AudioCtor = typeof AudioContext
let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  if (!soundOn() || typeof window === 'undefined') return null
  const Ctor: AudioCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext
  if (!Ctor) return null
  try {
    ctx ??= new Ctor()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** Called from a tap, so later sounds are allowed. */
export function unlockSound(): void {
  audio()
}

function tone(a: AudioContext, at: number, from: number, to: number, seconds: number, type: OscillatorType, volume: number) {
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(from, at)
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + seconds)
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  osc.connect(gain).connect(a.destination)
  osc.start(at)
  osc.stop(at + seconds + 0.02)
}

function noise(a: AudioContext, at: number, seconds: number, volume: number, cutoff: number) {
  const length = Math.max(1, Math.floor(a.sampleRate * seconds))
  const buffer = a.createBuffer(1, length, a.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
  const src = a.createBufferSource()
  src.buffer = buffer
  const filter = a.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  const gain = a.createGain()
  gain.gain.value = volume
  src.connect(filter).connect(gain).connect(a.destination)
  src.start(at)
}

/**
 * Recorded sounds, when they have been delivered: the manifest names the files
 * in public/arena/sfx/, each decoded once, on the first tap. A sound with no
 * file is made here as before.
 */
const recorded = new Map<string, AudioBuffer>()
let loading: Promise<void> | null = null

/** The file a sound is recorded in: 'special:crit' is crit.mp3. */
export function fileFor(sfx: Sfx): string {
  return sfx.startsWith('special:') ? sfx.slice('special:'.length) : sfx
}

/** Fetches and decodes the recorded sounds the manifest lists. */
export function loadRecorded(names: readonly string[], base = '/arena/sfx/'): Promise<void> {
  const a = audio()
  if (!a || loading) return loading ?? Promise.resolve()
  loading = Promise.all(
    names.map(async (name) => {
      try {
        const res = await fetch(`${base}${name}.mp3`)
        if (!res.ok) return
        recorded.set(name, await a.decodeAudioData(await res.arrayBuffer()))
      } catch {
        // A sound that will not load is made instead.
      }
    }),
  ).then(() => undefined)
  return loading
}

/** For tests: forget what was loaded, and the audio context it was loaded for. */
export function forgetRecorded(): void {
  recorded.clear()
  loading = null
  ctx = null
}

/** Plays the recorded sound when there is one; false when there is none. */
function playRecorded(a: AudioContext, sfx: Sfx): boolean {
  const buffer = recorded.get(fileFor(sfx))
  if (!buffer) return false
  const src = a.createBufferSource()
  src.buffer = buffer
  const gain = a.createGain()
  gain.gain.value = 0.8
  src.connect(gain).connect(a.destination)
  src.start()
  return true
}

/** Plays one of the duel's sounds. */
export function play(sfx: Sfx): void {
  const a = audio()
  if (!a) return
  const t = a.currentTime + 0.01
  try {
    if (playRecorded(a, sfx)) return
    switch (sfx) {
      case 'right':
        tone(a, t, 660, 660, 0.07, 'triangle', 0.12)
        tone(a, t + 0.07, 990, 990, 0.1, 'triangle', 0.12)
        break
      case 'wrong':
        tone(a, t, 220, 150, 0.18, 'triangle', 0.18)
        break
      case 'dash':
        noise(a, t, 0.18, 0.3, 5000)
        tone(a, t, 600, 1500, 0.15, 'sine', 0.05)
        break
      case 'slash':
        noise(a, t, 0.12, 0.45, 7000)
        tone(a, t, 2400, 600, 0.14, 'sawtooth', 0.08)
        tone(a, t + 0.05, 110, 40, 0.25, 'sine', 0.7)
        break
      case 'clash':
        tone(a, t, 1600, 1500, 0.25, 'square', 0.1)
        tone(a, t, 2350, 2200, 0.3, 'triangle', 0.14)
        noise(a, t, 0.06, 0.4, 8000)
        break
      case 'launch':
        tone(a, t, 120, 380, 0.25, 'sine', 0.35)
        noise(a, t, 0.2, 0.3, 3000)
        break
      case 'land':
        tone(a, t, 90, 35, 0.3, 'sine', 0.7)
        noise(a, t, 0.25, 0.35, 600)
        break
      case 'light':
        noise(a, t, 0.08, 0.35, 2500)
        tone(a, t, 140, 70, 0.1, 'sine', 0.5)
        break
      case 'heavy':
        noise(a, t, 0.16, 0.5, 1800)
        tone(a, t, 100, 40, 0.22, 'sine', 0.7)
        break
      case 'special':
        tone(a, t, 180, 1100, 0.35, 'sawtooth', 0.18)
        noise(a, t + 0.3, 0.2, 0.5, 3000)
        tone(a, t + 0.3, 90, 35, 0.3, 'sine', 0.7)
        break
      case 'ultimate':
        ;[220, 277, 330, 440, 554].forEach((f, i) => tone(a, t + i * 0.12, f, f * 1.5, 0.9 - i * 0.1, 'sawtooth', 0.06))
        noise(a, t, 0.9, 0.12, 5000)
        tone(a, t + 0.95, 80, 25, 0.6, 'sine', 0.9)
        noise(a, t + 0.95, 0.4, 0.7, 1600)
        break
      case 'special:crit':
        // A whoosh as it flies, then a heavy crack on landing.
        noise(a, t, 0.4, 0.25, 4000)
        tone(a, t, 300, 1400, 0.35, 'sawtooth', 0.12)
        noise(a, t + 0.5, 0.25, 0.7, 2200)
        tone(a, t + 0.5, 110, 30, 0.4, 'sine', 0.8)
        break
      case 'special:combo':
        ;[0.2, 0.56].forEach((d, i) => {
          noise(a, t + d, 0.08, 0.5, 3200)
          tone(a, t + d, 220 + i * 90, 90, 0.12, 'square', 0.18)
        })
        break
      case 'special:drain':
        tone(a, t, 260, 60, 0.9, 'sawtooth', 0.12)
        tone(a, t + 0.1, 263, 62, 0.8, 'triangle', 0.12)
        noise(a, t + 0.5, 0.2, 0.35, 900)
        tone(a, t + 0.85, 300, 900, 0.4, 'sine', 0.12)
        break
      case 'special:heal':
        ;[523, 659, 784, 1047, 1319].forEach((f, i) => tone(a, t + i * 0.08, f, f, 0.3, 'sine', 0.12))
        noise(a, t + 0.55, 0.12, 0.3, 2500)
        break
      case 'special:stun':
        noise(a, t + 0.28, 0.3, 0.6, 6000)
        tone(a, t + 0.3, 1800, 200, 0.25, 'square', 0.1)
        tone(a, t + 0.55, 160, 120, 0.15, 'sine', 0.6)
        ;[0.75, 0.9, 1.05].forEach((d) => tone(a, t + d, 1400, 1700, 0.1, 'triangle', 0.08))
        break
      case 'special:focus':
        ;[0, 0.12].forEach((d) => tone(a, t + d, 1800, 1800, 0.04, 'square', 0.08))
        tone(a, t + 0.2, 400, 1600, 0.5, 'sine', 0.15)
        tone(a, t + 0.2, 404, 1610, 0.5, 'triangle', 0.08)
        noise(a, t + 0.55, 0.15, 0.4, 2500)
        break
      case 'block':
        tone(a, t, 1250, 1100, 0.12, 'square', 0.12)
        tone(a, t, 1870, 1700, 0.18, 'triangle', 0.15)
        break
      case 'hit':
        tone(a, t, 170, 80, 0.14, 'sine', 0.55)
        noise(a, t, 0.1, 0.3, 900)
        break
      case 'ko':
        tone(a, t, 420, 70, 0.7, 'triangle', 0.3)
        break
      case 'win':
        ;[523, 659, 784, 1047].forEach((f, i) => tone(a, t + i * 0.11, f, f, 0.16, 'triangle', 0.22))
        break
      case 'tick':
        tone(a, t, 880, 880, 0.04, 'sine', 0.08)
        break
    }
  } catch {
    // A sound that cannot be made is no reason to stop the duel.
  }
}
