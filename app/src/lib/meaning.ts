/**
 * Whether Practice shows a line's Vietnamese meaning under it, for clips cut
 * from a script that gave one. Hidden by default, so a learner can try the
 * line first; the choice is remembered on this device only.
 */
const KEY = 'shadowline.showMeaning'

export function meaningShown(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export function setMeaningShown(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Private windows and blocked storage: shown or hidden for this visit only.
  }
}

/** Whether a picture is taller than it is wide: a clip filmed for a phone. */
export function isPortrait(width: number, height: number): boolean {
  return width > 0 && height > width
}
