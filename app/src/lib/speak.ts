/**
 * Saying an English phrase aloud, with the voice the browser already has.
 *
 * The tutor writes its examples in bold and italics — "**break the ice**",
 * "*I have been*" — and a learner reading "how do I say this" wants to hear it
 * said. The Web Speech API does that on every current browser with no request
 * and no cost; where it is missing the phrases simply stay text.
 */

/** Vietnamese letters English never uses. A phrase with any of these is the
 *  tutor's explanation, not an example to say. */
const VIETNAMESE = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i

/** Whether a phrase is English worth saying: Latin letters, no Vietnamese, not
 *  IPA in slashes, not a paragraph. */
export function sayable(text: string): boolean {
  const phrase = text.trim()
  if (!phrase || phrase.length > 120) return false
  if (phrase.startsWith('/') || VIETNAMESE.test(phrase)) return false
  // Mostly letters: "affect" and "I'll be there" are; "44" and "→" are not.
  const letters = phrase.match(/[a-z]/gi)?.length ?? 0
  return letters >= 2 && letters / phrase.replace(/\s/g, '').length > 0.6
}

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** The browser's English voices, US first then UK then the rest. */
function englishVoices(): SpeechSynthesisVoice[] {
  const rank = (v: SpeechSynthesisVoice) => (v.lang === 'en-US' ? 0 : v.lang === 'en-GB' ? 1 : 2)
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.startsWith('en'))
    .sort((a, b) => rank(a) - rank(b))
}

export interface SpeakOptions {
  /** Which of two people is talking, so a dialogue is two voices: the second
   *  takes the browser's next English voice, or the same one lower when there
   *  is only one. */
  voice?: 0 | 1
  /** How fast: 1 is the voice's own speed. */
  rate?: number
  /** Called when it has been said, or was stopped. Not when something else
   *  said after it cut it off. */
  onEnd?: () => void
}

/** What is being said now, so an utterance cut off by the next one does not
 *  report itself finished. */
let current: SpeechSynthesisUtterance | null = null

/** Says a phrase, stopping anything still being said. Slightly slow: it is
 *  said to be copied, not to be overheard. */
export function speak(text: string, { voice = 0, rate = 0.9, onEnd }: SpeakOptions = {}) {
  if (!canSpeak()) {
    onEnd?.()
    return
  }
  const phrase = text.replace(/["“”]/g, '').trim()
  const utterance = new SpeechSynthesisUtterance(phrase)
  utterance.lang = 'en-US'
  utterance.rate = rate
  const voices = englishVoices()
  const chosen = voices[Math.min(voice, voices.length - 1)]
  if (chosen) utterance.voice = chosen
  if (voice === 1 && voices.length < 2) utterance.pitch = 0.75
  const done = () => {
    if (current !== utterance) return
    current = null
    onEnd?.()
  }
  utterance.onend = done
  utterance.onerror = done
  current = utterance
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utterance)
}

/** Stops whatever is being said, without its onEnd. */
export function stopSpeaking() {
  current = null
  if (canSpeak()) window.speechSynthesis.cancel()
}

/** A piece of a spoken reply, and the voice it is said in. */
export interface VoiceSegment {
  text: string
  lang: 'en' | 'vi'
}

/** IPA between slashes: read aloud it is noise, so it is left out. */
const IPA_IN_SLASHES = /\/[^/\n]{0,40}[ɪæəʃʒθðŋɑɔʊʌɜˈˌː][^/\n]{0,40}\//g

/** The tutor's reply as words to say: no Markdown marks, IPA or emoji. */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(IPA_IN_SLASHES, ' ')
    .replace(/\*\*|__|[*#>|]/g, '')
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

/**
 * A reply cut into what each voice says. A sentence with Vietnamese in it is
 * Vietnamese, except the English the tutor puts in quotes inside it — "break
 * the ice" — which the English voice says, so the example sounds like English.
 * Neighbours in the same language are joined, so the voice does not stop and
 * start on every comma.
 */
export function voiceSegments(text: string): VoiceSegment[] {
  const out: VoiceSegment[] = []
  const add = (piece: string, lang: VoiceSegment['lang']) => {
    const said = piece.replace(/\s+/g, ' ').trim()
    if (!/[\p{L}\p{N}]/u.test(said)) return
    const last = out[out.length - 1]
    if (last && last.lang === lang) last.text += ' ' + said
    else out.push({ text: said, lang })
  }
  for (const sentence of speakable(text).split(/(?<=[.!?…])\s+|\n+/)) {
    if (!VIETNAMESE.test(sentence)) {
      add(sentence, 'en')
      continue
    }
    let at = 0
    for (const quote of sentence.matchAll(/["“]([^"”]+)["”]/g)) {
      const inner = quote[1]
      if (!sayable(inner)) continue
      add(sentence.slice(at, quote.index), 'vi')
      add(inner, 'en')
      at = (quote.index ?? 0) + quote[0].length
    }
    add(sentence.slice(at), 'vi')
  }
  return out
}

function vietnameseVoice(): SpeechSynthesisVoice | undefined {
  return window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('vi'))
}

let unlocked = false

/** A tenth of a second of silence, to wake the player from a tap. */
const SILENCE =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

/** The one player the cloud voice uses. One element for every sentence: a
 *  phone lets a page play sound from an element a tap has started once, and
 *  a new element each time would need a new tap. */
let player: HTMLAudioElement | null = null
function audio(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  player ??= new Audio()
  return player
}

/** Called from a tap: a phone's browser only lets a page speak once the
 *  person has touched it, and a reply is said seconds after the tap. */
export function unlockSpeech() {
  if (unlocked) return
  unlocked = true
  const element = audio()
  if (element) {
    element.src = SILENCE
    void element.play().catch(() => {})
  }
  if (!canSpeak()) return
  const silent = new SpeechSynthesisUtterance(' ')
  silent.volume = 0
  window.speechSynthesis.speak(silent)
}

/** Fetches a piece of a reply read by the cloud voice, as audio. Throws when
 *  it cannot: the reply is then said by the browser's voice. */
export type SpeechFetcher = (text: string, signal: AbortSignal) => Promise<Blob>

/** The longest piece sent to the cloud voice at once; longer ones are cut at
 *  sentences. */
const CLOUD_PIECE = 600

/** Pieces already read, so reading an answer again does not pay twice. */
const heardBefore = new Map<string, Promise<string>>()
const HEARD_BEFORE_MAX = 60

function cloudPieces(text: string): string[] {
  const out: string[] = []
  let piece = ''
  for (const sentence of speakable(text).split(/(?<=[.!?…])\s+|\n+/)) {
    if (!/[\p{L}\p{N}]/u.test(sentence)) continue
    if (piece && piece.length + sentence.length + 1 > CLOUD_PIECE) {
      out.push(piece)
      piece = ''
    }
    piece = piece ? `${piece} ${sentence}` : sentence
  }
  if (piece) out.push(piece.slice(0, CLOUD_PIECE * 2))
  return out
}

/** One piece waiting its turn: its audio on the way, and what to say if it
 *  never comes. */
interface CloudItem {
  url: Promise<string | null>
  text: string
}

/**
 * Saying a reply while it is still being written: each sentence is said once
 * it is complete, so the tutor starts talking after its first sentence, not
 * after its last — which is what makes it feel like a conversation.
 */
export class ReplySpeaker {
  private queued = 0
  private pending = 0
  private finished = false
  private stopped = false
  private readonly onDone: () => void
  // The cloud voice, while it works; null once it has failed, and the rest of
  // the reply is said by the browser.
  private fetcher: SpeechFetcher | null
  private readonly cloud: CloudItem[] = []
  private playing = false
  private readonly aborts = new AbortController()

  constructor(onDone: () => void = () => {}, fetcher: SpeechFetcher | null = null) {
    this.onDone = onDone
    this.fetcher = audio() ? fetcher : null
  }

  /** The reply so far; `final` once it is all there. */
  feed(reply: string, final = false) {
    if (this.stopped) return
    let upTo = reply.length
    if (!final) {
      // Up to the end of the last whole sentence: a period, ! or ? before a
      // space, or a line break.
      const ends = [...reply.slice(this.queued).matchAll(/[.!?…]["”)]?\s|\n/g)]
      if (!ends.length) return
      const last = ends[ends.length - 1]
      upTo = this.queued + (last.index ?? 0) + last[0].length
    }
    const chunk = reply.slice(this.queued, upTo)
    this.queued = upTo
    if (final) this.finished = true
    if (this.fetcher) for (const piece of cloudPieces(chunk)) this.fetch(piece)
    else this.sayInBrowser(chunk)
    this.settle()
  }

  /** Stops saying it, now and for whatever was still to come. */
  stop() {
    if (this.stopped) return
    this.stopped = true
    this.aborts.abort()
    if (this.playing) audio()?.pause()
    if (this.pending > 0 && canSpeak()) window.speechSynthesis.cancel()
    this.pending = 0
    this.cloud.length = 0
  }

  private sayInBrowser(text: string, then?: () => void) {
    const segments = canSpeak() ? voiceSegments(text) : []
    if (!segments.length) {
      then?.()
      return
    }
    let left = segments.length
    for (const segment of segments)
      this.say(segment, () => {
        left -= 1
        if (left === 0) then?.()
      })
  }

  /** Asks the cloud voice for a piece now, so it is ready by its turn. */
  private fetch(text: string) {
    const fetcher = this.fetcher
    if (!fetcher) return
    let url = heardBefore.get(text)
    if (!url) {
      url = fetcher(text, this.aborts.signal).then((blob) => URL.createObjectURL(blob))
      heardBefore.set(text, url)
      url.catch(() => heardBefore.delete(text))
      if (heardBefore.size > HEARD_BEFORE_MAX) {
        const [oldest] = heardBefore.keys()
        heardBefore.delete(oldest)
      }
    }
    this.pending += 1
    this.cloud.push({ url: url.catch(() => null), text })
    void this.playNext()
  }

  /** Plays the pieces in order, one at a time. A piece whose audio did not
   *  come is said by the browser, and so is the rest of the reply. */
  private async playNext() {
    if (this.playing || this.stopped) return
    const item = this.cloud.shift()
    if (!item) return
    this.playing = true
    const url = await item.url
    if (this.stopped) return
    const element = audio()
    const finish = () => {
      if (this.stopped) return
      this.playing = false
      this.pending -= 1
      this.settle()
      void this.playNext()
    }
    if (!url || !element) {
      this.fetcher = null
      this.sayInBrowser(item.text, finish)
      return
    }
    element.onended = finish
    element.onerror = () => {
      this.fetcher = null
      this.sayInBrowser(item.text, finish)
    }
    element.src = url
    try {
      await element.play()
    } catch {
      if (this.stopped) return
      element.onended = null
      element.onerror = null
      this.fetcher = null
      this.sayInBrowser(item.text, finish)
    }
  }

  get speaking(): boolean {
    return !this.stopped && (this.pending > 0 || !this.finished)
  }

  private say({ text, lang }: VoiceSegment, then?: () => void) {
    const utterance = new SpeechSynthesisUtterance(text)
    if (lang === 'vi') {
      utterance.lang = 'vi-VN'
      const voice = vietnameseVoice()
      if (voice) utterance.voice = voice
    } else {
      utterance.lang = 'en-US'
      utterance.rate = 0.95
      const voice = englishVoices()[0]
      if (voice) utterance.voice = voice
    }
    const done = () => {
      if (this.stopped) return
      this.pending -= 1
      this.settle()
      then?.()
    }
    utterance.onend = done
    utterance.onerror = done
    this.pending += 1
    current = null
    window.speechSynthesis.speak(utterance)
  }

  private settle() {
    if (!this.stopped && this.finished && this.pending === 0) {
      this.stopped = true
      this.onDone()
    }
  }
}
