import type { CSSProperties, ReactNode } from 'react'

/**
 * The app's drawn pieces (public/ui): achievement emblems, medals, the
 * streak's flame and freeze, and the knight for screens with nothing on them.
 * All decoration: each one says what it shows only where no text beside it
 * already does.
 */

const DRAWN_TRACKS = new Set(['takes', 'score', 'streak', 'goal', 'dictation', 'perfect', 'words', 'dialogue', 'tutor', 'medal'])

/** An achievement track's emblem, ringed in the metal of the rung reached:
 *  bronze, silver, gold, then diamond; faded before the first. */
export function AchievementBadge({ track, tier, size = 40 }: { track: string; tier: number; size?: number }) {
  const file = DRAWN_TRACKS.has(track) ? track : 'medal'
  return (
    <span className="ach-badge" data-tier={Math.min(tier, 4)} style={{ '--ach': `${size}px` } as CSSProperties} aria-hidden="true">
      <img src={`/ui/ach-${file}.webp`} alt="" decoding="async" />
    </span>
  )
}

const MEDALS = ['gold', 'silver', 'bronze'] as const

/** A weekly medal for places 1 to 3. */
export function Medal({ place, size = 22, label }: { place: number; size?: number; label?: string }) {
  const kind = MEDALS[place - 1]
  if (!kind) return null
  return (
    <img
      className="ui-medal"
      src={`/ui/medal-${kind}.webp`}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      style={{ height: size }}
      decoding="async"
    />
  )
}

export type UiIcon = 'streak-flame' | 'streak-freeze' | 'goal-trophy' | 'rating'

/** A small drawn icon beside a number: the streak, a freeze, the day's goal, a rating. */
export function UiIconImg({ name, size = 18 }: { name: UiIcon; size?: number }) {
  return <img className="ui-icon" src={`/ui/${name}.webp`} alt="" aria-hidden="true" style={{ height: size }} decoding="async" />
}

export type KnightMood = 'sleep' | 'done' | 'search' | 'offline' | 'news' | 'hurry'

/** A screen with nothing on it, or one that failed: the knight, and a word. */
export function KnightNote({ mood, size = 120, children }: { mood: KnightMood; size?: number; children: ReactNode }) {
  return (
    <div className="knight-note" data-mood={mood}>
      <img src={`/ui/knight-${mood}.webp`} alt="" aria-hidden="true" style={{ height: size }} decoding="async" />
      <div className="knight-note-text">{children}</div>
    </div>
  )
}
