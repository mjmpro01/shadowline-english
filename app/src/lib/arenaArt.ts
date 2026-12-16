/**
 * The Arena's art, as the artist delivers it: one whole drawing per character
 * under /arena/characters/, described by /arena/manifest.json (see
 * docs/arena-sprites.md).
 *
 * A character may have one pose, a whole sheet of frames, or both: the sheet
 * animates them frame by frame, the pose is drawn still and moved by CSS, and
 * with neither FighterSprite draws its own stand-in in the character's
 * colours — so the Arena works before any art arrives.
 */

export type Animation = 'idle' | 'walk' | 'dash' | 'light' | 'heavy' | 'special' | 'block' | 'hit' | 'air' | 'ko' | 'win'

/** The moves a sheet has frames for. The others borrow a drawn row (`ALIAS`)
 *  and move by CSS. */
export type DrawnAnimation = 'idle' | 'dash' | 'light' | 'heavy' | 'hit' | 'air' | 'ko' | 'win' | 'special'



export interface AnimSpec {
  row: number
  frames: number
  fps: number
  /** Loops, or plays once and holds its last frame (a KO stays down). */
  loop?: boolean
}

/**
 * A sheet's rows, top to bottom; its columns are frames. Nine rows of at most
 * six frames, so a 128px sheet is 768 × 1152: dashing in, a six-frame combo,
 * thrown into the air, and the character's own six-frame skill last. Kept
 * identical to the manifest script (app/scripts/arenaManifest.mjs), which
 * writes it into the manifest.
 */
export const SHEET: Record<DrawnAnimation, Required<AnimSpec>> = {
  idle: { row: 0, frames: 4, fps: 6, loop: true },
  dash: { row: 1, frames: 4, fps: 14, loop: true },
  light: { row: 2, frames: 4, fps: 14, loop: false },
  heavy: { row: 3, frames: 6, fps: 14, loop: false },
  hit: { row: 4, frames: 2, fps: 10, loop: false },
  air: { row: 5, frames: 3, fps: 9, loop: false },
  ko: { row: 6, frames: 4, fps: 8, loop: false },
  win: { row: 7, frames: 4, fps: 8, loop: true },
  special: { row: 8, frames: 6, fps: 12, loop: false },
}

/** Moves with no row of their own, and the row they are drawn from. */
export const ALIAS: Record<Exclude<Animation, DrawnAnimation>, DrawnAnimation> = {
  walk: 'dash',
  block: 'idle',
}

export interface ArtManifest {
  /** The square frame size, in pixels. */
  frame: number
  /** Pixel art: enlarged with hard square pixels instead of smoothed. */
  pixel?: boolean
  animations: Partial<Record<Animation, AnimSpec>>
  /** A character's layer name ("character/beggar") to its single pose. */
  layers: Record<string, string>
  /** A character's layer name to its sheet of frames, for those that have one. */
  sheets?: Record<string, string>
  /** A duel background's id ("market") to its file, for those drawn. */
  stages?: Record<string, string>
  /** The duel's recorded sounds delivered, by name (public/arena/sfx/{name}.mp3). */
  sounds?: string[]
}

/** The duel backgrounds. Kept identical to STAGES in scripts/arenaManifest.mjs. */
export const STAGES = ['market', 'temple', 'tower', 'arena'] as const
export type Stage = (typeof STAGES)[number]

/** Where a duel is fought: the riverside market for floors 1–5, the mountain
 *  temple for 6–10, the tower's top for 11–15, and the ring for a duel against
 *  another learner or the week's boss. */
export function stageFor(kind: 'tower' | 'pvp' | 'boss', floor: number): Stage {
  // A shadow and the week's boss are fought in the ring.
  if (kind === 'pvp' || kind === 'boss') return 'arena'
  // The second chapter climbs the same places again, under a stormy sky.
  const within = ((Math.max(1, floor) - 1) % CHAPTER_FLOORS) + 1
  if (within <= 5) return 'market'
  if (within <= 10) return 'temple'
  return 'tower'
}

/** Floors in a chapter of the tower. */
export const CHAPTER_FLOORS = 15

/** The chapter a floor is in, counted from 1. */
export function chapterOf(floor: number): number {
  return Math.floor((Math.max(1, floor) - 1) / CHAPTER_FLOORS) + 1
}

/** Put on every art URL, so a new drawing is fetched on the next deploy. */
export const ART_VERSION = typeof __ARENA_ART__ === 'string' ? __ARENA_ART__ : ''

/** Where a file of the Arena's art is served. */
export function artURL(file: string): string {
  return ART_VERSION ? `/arena/${file}?v=${ART_VERSION}` : `/arena/${file}`
}

let loading: Promise<ArtManifest | null> | null = null

/** The manifest, asked for once; null when there is no art yet. */
export function loadArt(): Promise<ArtManifest | null> {
  loading ??= fetch(artURL('manifest.json'))
    .then((res) => (res.ok ? (res.json() as Promise<ArtManifest>) : null))
    .catch(() => null)
  return loading
}

/** How a fighter is drawn from the art. */
export interface Stack {
  /** Layer names, bottom first: one for a character drawn whole. */
  layers: string[]
  /** Their files, in the same order. */
  files: string[]
  /** There is art to draw. */
  complete: boolean
  /** It is a sheet, so the fighter is animated frame by frame. */
  sheet: boolean
}

type Art = Pick<ArtManifest, 'layers' | 'sheets'>

/** A whole drawing, by its layer name, when there is one: its sheet, else its
 *  pose. */
export function wholeStack(name: string, manifest: Art | null): Stack | null {
  const sheet = manifest?.sheets?.[name]
  if (sheet) return { layers: [name], files: [sheet], complete: true, sheet: true }
  const pose = manifest?.layers[name]
  if (pose) return { layers: [name], files: [pose], complete: true, sheet: false }
  return null
}

/** A character's drawing ("beggar" → character/beggar), or null while there
 *  is none. */
export function characterStack(id: string, manifest: Art | null): Stack | null {
  return wholeStack(`character/${id}`, manifest)
}

/** The frames a move is drawn from: its own row, or the row it borrows. */
export function animationOf(manifest: Pick<ArtManifest, 'animations'>, name: Animation): Required<AnimSpec> {
  const drawn: DrawnAnimation = name in SHEET ? (name as DrawnAnimation) : ALIAS[name as keyof typeof ALIAS]
  const spec = manifest.animations[drawn] ?? manifest.animations[name] ?? SHEET[drawn]
  return { loop: SHEET[drawn].loop, ...spec } as Required<AnimSpec>
}

/** Which frame a move is on, `elapsed` milliseconds after it started. Every
 *  layer of a fighter is drawn at this one frame. */
export function frameAt(elapsed: number, spec: Pick<AnimSpec, 'frames' | 'fps' | 'loop'>): number {
  if (spec.frames <= 1) return 0
  const step = Math.floor((Math.max(0, elapsed) * spec.fps) / 1000)
  return spec.loop === false ? Math.min(step, spec.frames - 1) : step % spec.frames
}
