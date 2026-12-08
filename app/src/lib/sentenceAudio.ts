import { repository } from '../repository'
import { canSpeak, speak, stopSpeaking } from './speak'

/**
 * Playing a word bank example sentence: the server's recording when it has
 * one, the browser's own voice until then.
 *
 * The server reads every sentence once with an open voice, so it sounds the
 * same on every phone. A sentence a learner meets before the worker got to it
 * still plays, in whatever voice the browser has.
 */

/** Signed addresses, kept while the page is open: a sentence is played again
 *  and again, and its address does not change in that time. */
const urls = new Map<string, Promise<string | null>>()
let player: HTMLAudioElement | null = null

function urlOf(clipId: string): Promise<string | null> {
  let url = urls.get(clipId)
  if (!url) {
    url = repository.clipAudioURL(clipId).catch(() => {
      urls.delete(clipId)
      return null
    })
    urls.set(clipId, url)
  }
  return url
}

/** Whether a sentence can be played at all. */
export function canPlaySentence(clipId: string | null | undefined): boolean {
  return !!clipId || canSpeak()
}

/** Plays a sentence, stopping anything still playing. `slow` is for writing
 *  it down: three quarters of the speed. */
export async function playSentence(text: string, clipId: string | null | undefined, slow = false): Promise<void> {
  stopSentence()
  if (clipId) {
    const url = await urlOf(clipId)
    if (url) {
      player = new Audio(url)
      player.playbackRate = slow ? 0.75 : 1
      try {
        await player.play()
        return
      } catch {
        // Refused or failed: say it instead.
      }
    }
  }
  speak(text)
}

export function stopSentence() {
  player?.pause()
  player = null
  stopSpeaking()
}
