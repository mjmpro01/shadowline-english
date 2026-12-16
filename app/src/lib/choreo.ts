/**
 * How a duel's turn is fought on the stage, up close, the way 2D anime
 * fighters fight: a dash in, a string of blows with a beat of hit-stop on
 * each, the target knocked back or thrown into the air, and both back to their
 * marks before the next question.
 *
 * The server has already decided the turn (who hit, how hard, with what); this
 * only turns that into beats in time. Pure, so it can be tested, and the same
 * turn always plays the same way.
 */
import type { Animation } from './arenaArt'
import type { Sfx } from './sfx'
import type { DuelTurn, SkillKind } from '../repository'

/** Where a fighter stands: their own mark, up against the other, behind the
 *  other (a vanish), or knocked back from their mark. */
export type Place = 'home' | 'close' | 'behind' | 'back'
export type Side = 'me' | 'opp'

export interface Pose {
  at: Place
  anim: Animation
  /** Thrown up: in the air until a later pose puts them down. */
  air?: boolean
  /** Moving too fast to see: afterimages trail behind. */
  ghost?: boolean
  /** Struck: a white flash on the one hit. */
  flash?: boolean
}

export interface Beat {
  /** When, in milliseconds from the start of the turn. */
  at: number
  me?: Pose
  opp?: Pose
  /** The world stops for a moment on a blow, so it lands. */
  hitstop?: number
  shake?: 'light' | 'strong'
  /** The camera leans in on one fighter, or back out. */
  zoom?: Side | 'off'
  /** A flash over the stage: a colour, or the skill's own colour. */
  flash?: string | 'skill' | 'theirSkill'
  /** The blow drawn across the stage (fxFor's first, or the counter). */
  fx?: 'first' | 'counter'
  sfx?: Sfx[]
  /** The combo counter of the side landing the blows. */
  hits?: { side: Side; n: number }
  /** The damage numbers show on the blow that deals them. */
  pop?: 'dealt' | 'taken'
  /** A spark on the one hit, dust at someone's feet. */
  spark?: Side
  dust?: Side
  /** The last blow of the fight plays slowly. */
  slow?: boolean
  /** The ultimate's cut-in. */
  cutIn?: boolean
}

export type ChoreoKind = 'light' | 'heavy' | 'special' | 'ultimate' | 'parry' | 'punished' | 'smashed' | 'plain'

export interface Script {
  kind: ChoreoKind
  beats: Beat[]
  /** How long the turn plays before the next question. */
  length: number
}

export interface ChoreoContext {
  /** This turn was the opponent's big attack. */
  block: boolean
  /** The fight ends on this turn. */
  over: boolean
  /** When the ultimate's blow lands after its cut-in starts. */
  ultimateLands: number
  /** The viewer asked for less motion: one move each, no dashes. */
  reduced?: boolean
}

type Turn = Pick<DuelTurn, 'move' | 'skill' | 'countered' | 'taken' | 'dealt' | 'shielded'>

const home = (anim: Animation = 'idle'): Pose => ({ at: 'home', anim })

/** The learner's blows: a dash in, `n` blows, the last one heavier, and back. */
function strike(n: number, launch: boolean): Beat[] {
  const beats: Beat[] = [{ at: 0, me: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash'], dust: 'me' }]
  for (let i = 0; i < n; i++) {
    const last = i === n - 1
    const at = 180 + i * 170
    beats.push({
      at,
      me: { at: 'close', anim: last && n > 2 ? 'heavy' : 'light' },
      opp: { at: last ? 'back' : 'home', anim: 'hit', flash: true, air: last && launch },
      hitstop: last ? 90 : 60,
      sfx: last && launch ? ['heavy', 'launch'] : [last && n > 2 ? 'heavy' : 'light'],
      spark: 'opp',
      hits: { side: 'me', n: i + 1 },
      fx: i === 0 ? 'first' : undefined,
      pop: last ? 'dealt' : undefined,
      shake: last ? 'light' : undefined,
      flash: last && n > 2 ? '#ffffff' : undefined,
    })
  }
  const end = 180 + (n - 1) * 170
  if (launch) beats.push({ at: end + 300, opp: { at: 'back', anim: 'hit' }, sfx: ['land'], dust: 'opp' })
  beats.push({ at: end + (launch ? 420 : 260), me: { at: 'home', anim: 'walk' } })
  beats.push({ at: end + (launch ? 600 : 420), me: home(), opp: home() })
  return beats
}

/** The opponent's answer to a late blow: a clash, and the learner thrown back. */
function counter(from: number): Beat[] {
  return [
    {
      at: from,
      opp: { at: 'home', anim: 'light' },
      me: { at: 'back', anim: 'hit', flash: true },
      sfx: ['clash', 'hit'],
      fx: 'counter',
      spark: 'me',
      hitstop: 70,
      shake: 'light',
      pop: 'taken',
      hits: { side: 'opp', n: 1 },
    },
    { at: from + 300, me: { at: 'home', anim: 'walk' } },
    { at: from + 460, me: home(), opp: home() },
  ]
}

/** A skill, each in its own way. */
function special(skill: SkillKind): Beat[] {
  const cast: Sfx = `special:${skill}`
  switch (skill) {
    case 'crit':
      // Gone in a blur, and there behind them.
      return [
        { at: 0, me: { at: 'home', anim: 'special' }, sfx: [cast] },
        { at: 240, me: { at: 'behind', anim: 'special', ghost: true }, sfx: ['dash'] },
        {
          at: 420,
          me: { at: 'behind', anim: 'heavy' },
          opp: { at: 'home', anim: 'hit', flash: true },
          fx: 'first',
          sfx: ['slash'],
          hitstop: 110,
          shake: 'strong',
          flash: 'skill',
          spark: 'opp',
          zoom: 'opp',
          pop: 'dealt',
          hits: { side: 'me', n: 1 },
        },
        { at: 700, opp: { at: 'back', anim: 'hit' } },
        { at: 1000, me: { at: 'home', anim: 'walk', ghost: true }, zoom: 'off', sfx: ['dash'] },
        { at: 1300, me: home(), opp: home() },
      ]
    case 'combo': {
      // A flurry: five blows faster than the eye.
      const beats: Beat[] = [{ at: 0, me: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash', cast], dust: 'me' }]
      for (let i = 0; i < 5; i++) {
        const last = i === 4
        beats.push({
          at: 160 + i * 110,
          me: { at: 'close', anim: last ? 'special' : i % 2 ? 'heavy' : 'light', ghost: !last },
          opp: { at: last ? 'back' : 'home', anim: 'hit', flash: true, air: last },
          hitstop: last ? 100 : 40,
          sfx: [last ? 'launch' : 'light'],
          spark: 'opp',
          hits: { side: 'me', n: i + 1 },
          fx: i === 0 ? 'first' : undefined,
          pop: last ? 'dealt' : undefined,
          shake: last ? 'strong' : undefined,
          flash: last ? 'skill' : undefined,
          zoom: last ? 'opp' : undefined,
        })
      }
      beats.push({ at: 960, opp: { at: 'back', anim: 'hit' }, sfx: ['land'], dust: 'opp', zoom: 'off' })
      beats.push({ at: 1120, me: { at: 'home', anim: 'walk' } })
      beats.push({ at: 1320, me: home(), opp: home() })
      return beats
    }
    case 'drain':
      // A grip, and the life pulled out of them.
      return [
        { at: 0, me: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash'], dust: 'me' },
        {
          at: 200,
          me: { at: 'close', anim: 'special' },
          opp: { at: 'home', anim: 'hit', flash: true },
          fx: 'first',
          sfx: [cast],
          hitstop: 90,
          spark: 'opp',
          hits: { side: 'me', n: 1 },
        },
        { at: 650, opp: { at: 'back', anim: 'hit', flash: true }, flash: 'skill', shake: 'light', pop: 'dealt', hits: { side: 'me', n: 2 } },
        { at: 950, me: { at: 'home', anim: 'walk' } },
        { at: 1200, me: home(), opp: home() },
      ]
    case 'heal':
      // Light from the ground first, then a blow on the way out.
      return [
        { at: 0, me: { at: 'home', anim: 'special' }, sfx: [cast], fx: 'first', flash: 'skill' },
        { at: 620, me: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash'], dust: 'me' },
        {
          at: 800,
          me: { at: 'close', anim: 'heavy' },
          opp: { at: 'back', anim: 'hit', flash: true },
          sfx: ['heavy'],
          hitstop: 80,
          spark: 'opp',
          shake: 'light',
          pop: 'dealt',
          hits: { side: 'me', n: 1 },
        },
        { at: 1080, me: { at: 'home', anim: 'walk' } },
        { at: 1280, me: home(), opp: home() },
      ]
    case 'stun':
      // An uppercut, and the bolt finds them in the air.
      return [
        { at: 0, me: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash'], dust: 'me' },
        {
          at: 190,
          me: { at: 'close', anim: 'special' },
          opp: { at: 'home', anim: 'hit', flash: true, air: true },
          fx: 'first',
          sfx: [cast, 'launch'],
          hitstop: 90,
          spark: 'opp',
          hits: { side: 'me', n: 1 },
        },
        { at: 480, opp: { at: 'home', anim: 'hit', flash: true, air: true }, flash: 'skill', shake: 'strong', pop: 'dealt', hits: { side: 'me', n: 2 } },
        { at: 760, opp: { at: 'back', anim: 'hit' }, sfx: ['land'], dust: 'opp' },
        { at: 980, me: { at: 'home', anim: 'walk' } },
        { at: 1240, me: home(), opp: home() },
      ]
    case 'focus':
    default:
      // The one blow thrown from range: a beam across the stage.
      return [
        { at: 0, me: { at: 'home', anim: 'special' }, sfx: [cast], fx: 'first' },
        {
          at: 520,
          opp: { at: 'back', anim: 'hit', flash: true },
          sfx: ['light'],
          hitstop: 90,
          flash: 'skill',
          shake: 'light',
          spark: 'opp',
          pop: 'dealt',
          hits: { side: 'me', n: 1 },
        },
        { at: 900, opp: home() },
        { at: 1100, me: home(), opp: home() },
      ]
  }
}

/** The ultimate: a cut-in, then a juggle in the air and a slam to the ground. */
function ultimate(skill: SkillKind, lands: number): Beat[] {
  const t = lands
  return [
    { at: 0, cutIn: true, sfx: ['ultimate'] },
    { at: t, me: { at: 'close', anim: 'heavy', ghost: true }, zoom: 'opp', sfx: ['dash'], dust: 'me' },
    {
      at: t + 120,
      me: { at: 'close', anim: 'heavy' },
      opp: { at: 'home', anim: 'hit', flash: true, air: true },
      hitstop: 80,
      flash: '#ffffff',
      sfx: ['heavy', 'launch'],
      spark: 'opp',
      hits: { side: 'me', n: 1 },
    },
    { at: t + 300, me: { at: 'close', anim: 'light', air: true, ghost: true }, opp: { at: 'home', anim: 'hit', flash: true, air: true }, sfx: ['light'], spark: 'opp', hits: { side: 'me', n: 2 } },
    { at: t + 440, me: { at: 'close', anim: 'light', air: true }, opp: { at: 'home', anim: 'hit', flash: true, air: true }, sfx: ['light'], spark: 'opp', hits: { side: 'me', n: 3 } },
    {
      at: t + 600,
      me: { at: 'close', anim: 'special', air: true },
      opp: { at: 'home', anim: 'hit', flash: true, air: true },
      fx: 'first',
      sfx: [`special:${skill}`],
      hitstop: 120,
      flash: 'skill',
      spark: 'opp',
      hits: { side: 'me', n: 4 },
    },
    {
      at: t + 860,
      me: { at: 'close', anim: 'heavy' },
      opp: { at: 'back', anim: 'hit', flash: true },
      shake: 'strong',
      sfx: ['heavy', 'land'],
      dust: 'opp',
      pop: 'dealt',
      hits: { side: 'me', n: 5 },
    },
    { at: t + 1160, me: { at: 'home', anim: 'walk' }, zoom: 'off' },
    { at: t + 1400, me: home(), opp: home() },
  ]
}

/** A wrong or late answer: the opponent comes over and lands their blows. */
function punished(turn: Turn): Beat[] {
  const shielded = !!turn.shielded
  return [
    { at: 0, opp: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash'], dust: 'opp' },
    {
      at: 180,
      opp: { at: 'close', anim: 'light' },
      me: shielded ? { at: 'home', anim: 'block' } : { at: 'home', anim: 'hit', flash: true },
      sfx: [shielded ? 'block' : 'hit'],
      spark: shielded ? undefined : 'me',
      fx: 'first',
      hitstop: 60,
      hits: shielded ? undefined : { side: 'opp', n: 1 },
    },
    {
      at: 360,
      opp: { at: 'close', anim: 'heavy' },
      me: shielded ? { at: 'home', anim: 'block' } : { at: 'back', anim: 'hit', flash: true },
      sfx: [shielded ? 'clash' : 'heavy'],
      spark: shielded ? undefined : 'me',
      hitstop: 80,
      shake: shielded ? undefined : 'light',
      pop: turn.taken > 0 ? 'taken' : undefined,
      hits: shielded ? undefined : { side: 'opp', n: 2 },
    },
    { at: 680, opp: { at: 'home', anim: 'walk' } },
    { at: 880, me: home(), opp: home() },
  ]
}

/** A big attack not blocked: their skill, and the learner thrown in the air. */
function smashed(): Beat[] {
  return [
    { at: 0, opp: { at: 'home', anim: 'special' }, sfx: [] },
    { at: 220, opp: { at: 'close', anim: 'special', ghost: true }, sfx: ['dash'], dust: 'opp' },
    {
      at: 400,
      opp: { at: 'close', anim: 'heavy' },
      me: { at: 'home', anim: 'hit', flash: true, air: true },
      fx: 'first',
      sfx: ['heavy', 'launch'],
      hitstop: 100,
      flash: 'theirSkill',
      spark: 'me',
      zoom: 'me',
      hits: { side: 'opp', n: 1 },
    },
    { at: 620, me: { at: 'back', anim: 'hit', flash: true, air: true }, shake: 'strong', pop: 'taken', hits: { side: 'opp', n: 2 } },
    { at: 900, me: { at: 'back', anim: 'hit' }, sfx: ['land'], dust: 'me', zoom: 'off' },
    { at: 1100, opp: { at: 'home', anim: 'walk' } },
    { at: 1320, me: home(), opp: home() },
  ]
}

/** A big attack blocked: a clash, then a blow back. */
function parry(): Beat[] {
  return [
    { at: 0, opp: { at: 'close', anim: 'walk', ghost: true }, sfx: ['dash'], dust: 'opp' },
    {
      at: 200,
      opp: { at: 'close', anim: 'heavy' },
      me: { at: 'home', anim: 'block' },
      sfx: ['clash'],
      flash: '#cfeaff',
      hitstop: 110,
      spark: 'me',
    },
    {
      at: 400,
      me: { at: 'home', anim: 'light' },
      opp: { at: 'back', anim: 'hit', flash: true },
      fx: 'first',
      sfx: ['light'],
      spark: 'opp',
      hitstop: 60,
      pop: 'dealt',
      hits: { side: 'me', n: 1 },
    },
    { at: 700, opp: { at: 'home', anim: 'walk' } },
    { at: 900, me: home(), opp: home() },
  ]
}

/** One move each, standing still: today's look for a viewer who wants less motion. */
function plain(turn: Turn, ctx: ChoreoContext): Beat[] {
  switch (turn.move) {
    case 'hit':
      return [
        {
          at: 0,
          me: home('hit'),
          opp: home(ctx.block ? 'special' : 'light'),
          fx: 'first',
          sfx: [ctx.block ? 'hit' : 'hit'],
          pop: turn.taken > 0 ? 'taken' : undefined,
        },
      ]
    case 'ultimate':
      return [
        { at: 0, cutIn: true, sfx: ['ultimate'] },
        { at: ctx.ultimateLands, me: home('special'), opp: home('hit'), fx: 'first', pop: 'dealt' },
      ]
    default: {
      const anim: Animation = turn.move === 'block' ? 'light' : (turn.move as Animation)
      const beats: Beat[] = [
        { at: 0, me: home(anim), opp: home('hit'), fx: 'first', sfx: [turn.move === 'special' ? `special:${turn.skill ?? 'crit'}` : turn.move === 'heavy' ? 'heavy' : 'light'], pop: 'dealt' },
      ]
      if (turn.countered) beats.push({ at: 350, me: home('hit'), opp: home('light'), fx: 'counter', sfx: ['hit'], pop: 'taken' })
      return beats
    }
  }
}

/** The beats of one turn. */
export function script(turn: Turn, ctx: ChoreoContext): Script {
  let kind: ChoreoKind
  let beats: Beat[]
  if (ctx.reduced) {
    kind = 'plain'
    beats = plain(turn, ctx)
  } else {
    switch (turn.move) {
      case 'light':
        kind = 'light'
        beats = strike(2, false)
        break
      case 'heavy':
        kind = 'heavy'
        beats = strike(3, true)
        break
      case 'special':
        kind = 'special'
        beats = special(turn.skill ?? 'crit')
        break
      case 'ultimate':
        kind = 'ultimate'
        beats = ultimate(turn.skill ?? 'crit', ctx.ultimateLands)
        break
      case 'block':
        kind = 'parry'
        beats = parry()
        break
      case 'hit':
        kind = ctx.block ? 'smashed' : 'punished'
        beats = ctx.block ? smashed() : punished(turn)
        break
      default:
        kind = 'plain'
        beats = plain(turn, ctx)
    }
    // A late blow is answered: the counter comes once the learner's blows
    // have landed, before anyone is back on their mark.
    if (turn.countered && turn.move !== 'hit') {
      const last = beats.reduce((m, b) => (b.pop === 'dealt' ? Math.max(m, b.at) : m), 0)
      const settled = beats.filter((b) => b.at <= last + 120)
      beats = [...settled, ...counter(last + 260)]
    }
    // The fight's last blow plays slowly, and everything after it waits.
    if (ctx.over) {
      const final = [...beats].reverse().find((b) => b.pop)
      if (final) {
        const at = final.at
        beats = beats.map((b) =>
          b === final ? { ...b, slow: true, hitstop: 260, zoom: b.zoom ?? (b.pop === 'dealt' ? 'opp' : 'me') } : b.at > at ? { ...b, at: b.at + 320 } : b,
        )
      }
    }
  }
  beats = [...beats].sort((a, b) => a.at - b.at)
  const lastAt = beats.length ? beats[beats.length - 1].at : 0
  return { kind, beats, length: lastAt + (kind === 'plain' ? (turn.move === 'ultimate' ? 1000 : 1100) : 320) }
}

/** The colour of a beat's flash, once the skills are known. */
export function flashColour(flash: Beat['flash'], mine: string, theirs: string): string | undefined {
  if (flash === 'skill') return mine
  if (flash === 'theirSkill') return theirs
  return flash
}
