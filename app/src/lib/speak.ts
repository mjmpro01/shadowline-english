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
  /** Called when it has been said, or was stopped. Not when something else
   *  said after it cut it off. */
  onEnd?: () => void
}

/** What is being said now, so an utterance cut off by the next one does not
 *  report itself finished. */
let current: SpeechSynthesisUtterance | null = null

/** Says a phrase, stopping anything still being said. Slightly slow: it is
 *  said to be copied, not to be overheard. */
export function speak(text: string, { voice = 0, onEnd }: SpeakOptions = {}) {
  if (!canSpeak()) {
    onEnd?.()
    return
  }
  const phrase = text.replace(/["“”]/g, '').trim()
  const utterance = new SpeechSynthesisUtterance(phrase)
  utterance.lang = 'en-US'
  utterance.rate = 0.9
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

/** Called from a tap: a phone's browser only lets a page speak once the
 *  person has touched it, and a reply is said seconds after the tap. */
export function unlockSpeech() {
  if (unlocked || !canSpeak()) return
  unlocked = true
  const silent = new SpeechSynthesisUtterance(' ')
  silent.volume = 0
  window.speechSynthesis.speak(silent)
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

  constructor(onDone: () => void = () => {}) {
    this.onDone = onDone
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
    if (canSpeak()) for (const segment of voiceSegments(chunk)) this.say(segment)
    this.settle()
  }

  /** Stops saying it, now and for whatever was still to come. */
  stop() {
    if (this.stopped) return
    this.stopped = true
    if (this.pending > 0 && canSpeak()) window.speechSynthesis.cancel()
    this.pending = 0
  }

  get speaking(): boolean {
    return !this.stopped && (this.pending > 0 || !this.finished)
  }

  private say({ text, lang }: VoiceSegment) {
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
