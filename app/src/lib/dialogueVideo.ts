import type { DialogueLine } from '../repository'

/**
 * A video dialogue: one imported as a conversation video, each line played
 * from its own clip of it rather than in the browser's voices.
 */
export function hasVideo(lines: readonly DialogueLine[]): boolean {
  return lines.some((line) => !!line.clipId)
}

/**
 * Whether a line plays without its sound: the learner's own, when they play
 * one side, so they say it over the character — dubbing them.
 */
export function mutedFor(line: DialogueLine, role: '' | 'A' | 'B'): boolean {
  return role !== '' && line.speaker === role
}

/** How long to keep listening after a muted line ends, for a learner still
 *  finishing it. */
export const DUB_GRACE_MS = 1500
