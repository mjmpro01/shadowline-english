import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FighterSprite } from '../components/FighterSprite'
import { SkillFx, type Spot } from '../components/SkillFx'
import { CUT_IN_MS, UltimateCutIn } from '../components/UltimateCutIn'
import { SayQuestion } from '../components/SayQuestion'
import { QuestionBody } from '../components/QuestionBody'
import { useI18n } from '../i18n'
import { artURL, chapterOf, loadArt, stageFor, type ArtManifest } from '../lib/arenaArt'
import { flashColour, script, type Beat, type ChoreoKind, type Pose, type Side } from '../lib/choreo'
import { fighterSize, fxFor, percent, swing, timeShare, type Fx } from '../lib/duel'
import { loadRecorded, play, setSoundOn, soundOn, unlockSound } from '../lib/sfx'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { useViewport } from '../lib/viewport'
import { repository, type ArenaState, type Duel, type DuelTurn } from '../repository'
import '../styles/arena.css'

/** A skill's flash, in the colour of what it does. */
const SKILL_FLASH: Record<string, string> = {
  crit: '#ff7828',
  combo: '#ffdc5a',
  drain: '#dc283c',
  heal: '#50d278',
  stun: '#fae650',
  focus: '#50a0ff',
}

/** A blow worth calling critical: a crit skill, or a heavy hit right away. */
function critical(turn: DuelTurn): boolean {
  return (turn.move === 'special' && turn.skill === 'crit') || (turn.move === 'heavy' && turn.speed >= 80)
}

/** Questions in a fight with the week's boss. Kept equal to arena.BossTurns. */
const BOSS_TURNS = 10

/** When in the ultimate's cut-in its blows start to land. */
const ULTIMATE_LANDS_MS = CUT_IN_MS - 500

/** Where the two fighters stand, and what they are doing. A cue counts each
 *  new pose, so the same move twice plays twice. */
interface Stand {
  me: Pose
  opp: Pose
  cueMe: number
  cueOpp: number
}
const READY: Stand = { me: { at: 'home', anim: 'idle' }, opp: { at: 'home', anim: 'idle' }, cueMe: 0, cueOpp: 0 }

/** Whether the viewer asked for less motion: then a turn is one move each. */
function lessMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * A word duel: the learner on the left, the floor's fighter on the right,
 * health above, rage below, and the question between. The server decides
 * every answer; this screen plays what it says happened.
 */
export function DuelScreen() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const lang = locale === 'vi' ? 'vi' : 'en'
  const viewport = useViewport()
  const [arena, setArena] = useState<ArenaState | null>(null)
  const [duel, setDuel] = useState<Duel | null>(null)
  const [turn, setTurn] = useState<DuelTurn | null>(null)
  // Where the fighters stand and what they do, beat by beat (lib/choreo).
  const [stand, setStand] = useState<Stand>(READY)
  const [choreo, setChoreo] = useState<ChoreoKind | null>(null)
  // The stage's weight for a blow: a shake, a flash, the world stopping for a
  // moment, the camera leaning in.
  const [impact, setImpact] = useState<{
    shake?: 'light' | 'strong'
    flash?: string
    key: number
    zoom?: Side
    hitstop?: boolean
    slow?: boolean
  }>({ key: 0 })
  // The damage numbers shown so far this turn, the combo counter, and the
  // last spark and puff of dust.
  const [pops, setPops] = useState<{ dealt?: boolean; taken?: boolean; key: number }>({ key: 0 })
  const [hits, setHits] = useState<{ side: Side; n: number; key: number } | null>(null)
  const [bursts, setBursts] = useState<{ spark?: Side; dust?: Side; key: number }>({ key: 0 })
  // How far apart the fighters stand on their marks.
  const [gap, setGap] = useState(0)
  const timers = useRef<number[]>([])
  // The blow drawn across the stage, and where the two fighters stand on it.
  const [fx, setFx] = useState<{ fx: Fx; me: Spot; opp: Spot; key: number } | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const meRef = useRef<HTMLDivElement | null>(null)
  const oppRef = useRef<HTMLDivElement | null>(null)
  // The ultimate's cut-in on screen.
  const [cutIn, setCutIn] = useState(0)
  const endCutIn = useCallback(() => setCutIn(0), [])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [share, setShare] = useState(1)
  const [sound, setSound] = useState(soundOn)
  const [art, setArt] = useState<ArtManifest | null>(null)
  const timedOut = useRef<number | null>(null)
  const lastTick = useRef<number | null>(null)
  // A voice duel: the best try at this turn's line, sent if the time runs out.
  const heard = useRef('')
  const keepHeard = useCallback((said: string) => {
    heard.current = said
  }, [])

  useEffect(() => {
    let alive = true
    void loadArt().then((m) => alive && setArt(m))
    void Promise.all([repository.arena(), repository.duel()])
      .then(([a, d]) => {
        if (!alive) return
        if (!d) {
          navigate('/arena', { replace: true })
          return
        }
        setArena(a)
        setDuel(d)
      })
      .catch((err) => alive && setNote(explain(err, t, t('arena.loadFailed'))))
    return () => {
      alive = false
    }
  }, [navigate, t])

  // A turn still playing when the screen goes is not played on.
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), [])

  // The recorded sounds, once the art's list of them has come.
  useEffect(() => {
    if (art?.sounds?.length) void loadRecorded(art.sounds)
  }, [art])

  // The fighters' marks, measured from the layout (not where a dash has taken
  // them): a dash goes the distance between them.
  useLayoutEffect(() => {
    const a = meRef.current
    const b = oppRef.current
    if (!a || !b) return
    const next = Math.round(b.offsetLeft + b.offsetWidth / 2 - (a.offsetLeft + a.offsetWidth / 2))
    setGap((g) => (g === next ? g : next))
  }, [duel, viewport.width, viewport.height])

  /** Draws a blow from where the fighters stand now. */
  const showFx = useCallback((next: Fx | null) => {
    if (!next) return
    const stage = stageRef.current?.getBoundingClientRect()
    const centre = (el: HTMLElement | null): Spot => {
      const r = el?.getBoundingClientRect()
      if (!stage || !r) return { x: 0, y: 0 }
      return { x: r.left - stage.left + r.width / 2, y: r.top - stage.top + r.height * 0.5 }
    }
    setFx((f) => ({ fx: next, me: centre(meRef.current), opp: centre(oppRef.current), key: (f?.key ?? 0) + 1 }))
  }, [])

  const answer = useCallback(
    async (given: string) => {
      if (!duel || busy || duel.state !== 'active') return
      // A tap: the moment a phone lets the page make sound.
      unlockSound()
      setBusy(true)
      setNote(null)
      heard.current = ''
      try {
        // The skill and the ultimate fire by themselves on a right answer.
        const result = await repository.answerDuel(duel, given)
        setTurn(result.turn)
        const turn = result.turn
        const mineNow = arena?.roster.find((c) => c.id === arena.fighter?.character)
        const theirSkill = (duel.opponent.mirror ? mineNow?.skill.kind : duel.opponent.character.skill.kind) ?? 'crit'
        const blows = fxFor(turn, duel.block, theirSkill)
        const over = result.duel.state !== 'active'
        const plan = script(turn, { block: duel.block, over, ultimateLands: ULTIMATE_LANDS_MS, reduced: lessMotion() })
        const mineColour = SKILL_FLASH[turn.skill ?? mineNow?.skill.kind ?? 'crit']
        const theirColour = SKILL_FLASH[theirSkill]
        timers.current.forEach((id) => window.clearTimeout(id))
        timers.current = []
        const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms))
        setChoreo(plan.kind)
        setPops((p) => ({ key: p.key + 1 }))
        setHits(null)
        const playBeat = (beat: Beat) => {
          if (beat.cutIn) setCutIn((n) => n + 1)
          if (beat.me || beat.opp)
            setStand((s) => ({
              me: beat.me ?? s.me,
              opp: beat.opp ?? s.opp,
              cueMe: beat.me ? s.cueMe + 1 : s.cueMe,
              cueOpp: beat.opp ? s.cueOpp + 1 : s.cueOpp,
            }))
          if (beat.fx) showFx(beat.fx === 'first' ? blows.first : blows.counter)
          beat.sfx?.forEach((sound) => play(sound))
          const flash = flashColour(beat.flash, mineColour, theirColour)
          if (beat.shake || flash || beat.hitstop || beat.zoom || beat.slow)
            setImpact((i) => ({
              key: i.key + 1,
              shake: beat.shake,
              flash,
              zoom: beat.zoom === undefined ? i.zoom : beat.zoom === 'off' ? undefined : beat.zoom,
              hitstop: !!beat.hitstop,
              slow: beat.slow || i.slow,
            }))
          if (beat.hitstop) later(() => setImpact((i) => ({ ...i, hitstop: false })), beat.hitstop)
          const pop = beat.pop
          if (pop) setPops((p) => ({ ...p, [pop]: true }))
          const counted = beat.hits
          if (counted) setHits((h) => ({ ...counted, key: (h?.key ?? 0) + 1 }))
          if (beat.spark || beat.dust) setBursts((b) => ({ spark: beat.spark, dust: beat.dust, key: b.key + 1 }))
        }
        for (const beat of plan.beats) later(() => playBeat(beat), beat.at)
        later(() => {
          setDuel(result.duel)
          if (over) play(result.duel.state === 'won' ? 'win' : 'ko')
          setStand((s) => ({
            me: { at: 'home', anim: over ? (result.duel.state === 'won' ? 'win' : 'ko') : 'idle' },
            // The week's boss never falls in one fight: it only stands back.
            opp: {
              at: 'home',
              anim: over ? (result.duel.state === 'won' ? (result.duel.kind === 'boss' ? 'idle' : 'ko') : 'win') : 'idle',
            },
            cueMe: s.cueMe + 1,
            cueOpp: s.cueOpp + 1,
          }))
          setImpact((i) => ({ key: i.key + 1 }))
          setChoreo(null)
          setHits(null)
          setBusy(false)
        }, plan.length)
      } catch (err) {
        setNote(explain(err, t, t('error.server')))
        // A turn already played, or a duel already over: see where it stands.
        const now = await repository.duel().catch(() => null)
        if (now) setDuel(now)
        setBusy(false)
      }
    },
    [duel, busy, t, arena, showFx],
  )

  // The clock: the share of the time left, and an empty answer when it runs out.
  useEffect(() => {
    if (!duel || duel.state !== 'active' || !duel.question) return
    const deadline = Date.parse(duel.deadline)
    const issued = deadline - duel.seconds * 1000
    const tick = window.setInterval(() => {
      const now = Date.now()
      setShare(timeShare(issued, deadline, now))
      // The last three seconds tick.
      const left = Math.ceil((deadline - now) / 1000)
      if (left > 0 && left <= 3 && lastTick.current !== left) {
        lastTick.current = left
        play('tick')
      }
      if (now > deadline + 300 && timedOut.current !== duel.turn) {
        timedOut.current = duel.turn
        void answer(heard.current)
      }
    }, 100)
    return () => window.clearInterval(tick)
  }, [duel, answer])

  const quiet = async () => {
    if (busy) return
    setBusy(true)
    setNote(null)
    try {
      heard.current = ''
      setDuel(await repository.quietDuel())
    } catch (err) {
      setNote(explain(err, t, t('error.server')))
    } finally {
      setBusy(false)
    }
  }

  if (note && !duel) return <div className="card-meta">{note}</div>
  if (!duel || !arena?.fighter) return <div className="card-meta" aria-busy="true" />

  const me = arena.fighter
  const mine = arena.roster.find((c) => c.id === me.character) ?? arena.roster[0]
  const o = duel.opponent
  const theirs = o.mirror ? mine : o.character
  const stage = stageFor(duel.kind, duel.floor)
  const boss = duel.kind === 'boss'
  const mySize = fighterSize(viewport.width, viewport.height, 'fighter')
  const theirSize = fighterSize(viewport.width, viewport.height, boss ? 'worldBoss' : o.boss ? 'boss' : 'fighter')
  // Another fight from the outcome: a clean stage for it.
  const restart = (next: Duel) => {
    setTurn(null)
    setStand((s) => ({ ...READY, cueMe: s.cueMe + 1, cueOpp: s.cueOpp + 1 }))
    setImpact((i) => ({ key: i.key + 1 }))
    setDuel(next)
  }
  const stageArt = art?.stages?.[stage]
  const clock = (
    <div className="duel-clock" data-low={share < 0.3}>
      <span style={{ width: `${Math.round(share * 100)}%` }} />
    </div>
  )
  // A skill being played shows as the learner's, and the opponent's big attack as theirs.
  const mySkill = turn && (choreo === 'special' || choreo === 'ultimate') ? turn.skill : undefined
  const theirSkillShown = stand.opp.anim === 'special' ? theirs.skill.kind : undefined
  // Rage full: a flame around the learner; the ultimate ready: gold.
  const aura = duel.state !== 'active' ? undefined : duel.ultimateReady ? 'ultimate' : duel.rage >= 100 ? 'rage' : undefined
  const stageStyle = {
    ...(stageArt ? { '--stage': `url("${artURL(stageArt)}")` } : {}),
    '--gap': `${gap}px`,
    // How close a dash brings one fighter to the other.
    '--close': `${Math.round((mySize + theirSize) * 0.32)}px`,
  } as CSSProperties

  return (
    <div className="duel" data-testid="duel">
      {cutIn > 0 && <UltimateCutIn key={cutIn} character={mine} colour={SKILL_FLASH[mine.skill.kind]} onDone={endCutIn} />}
      <div className="duel-hud">
        <HealthBar name={`${me.name} (${t('arena.duel.you')})`} hp={duel.hp} max={duel.hpMax} side="left" />
        <div className="duel-round">
          <span className="card-kicker">
            {duel.kind === 'pvp'
              ? t('arena.pvp.rating', duel.opponent.rating ?? 0)
              : boss
                ? t('arena.boss.kicker')
                : t('arena.tower.floor', duel.floor)}
          </span>
          <strong data-testid="duel-round">
            {boss ? t('arena.boss.question', Math.min(duel.turn, BOSS_TURNS), BOSS_TURNS) : t('arena.duel.round', duel.turn)}
          </strong>
          <button
            type="button"
            className="btn btn-ghost duel-sound"
            aria-pressed={sound}
            aria-label={sound ? t('arena.sound.on') : t('arena.sound.off')}
            title={sound ? t('arena.sound.on') : t('arena.sound.off')}
            onClick={() => {
              setSoundOn(!sound)
              setSound(!sound)
              if (!sound) {
                unlockSound()
                // Sound off until now: the recorded sounds were never fetched.
                if (art?.sounds?.length) void loadRecorded(art.sounds)
              }
            }}
          >
            {sound ? '🔊' : '🔇'}
          </button>
        </div>
        <HealthBar
          name={duel.kind === 'pvp' ? t('arena.pvp.vs', o.name[lang]) : boss ? t('arena.boss.versus', o.name[lang]) : o.name[lang]}
          hp={boss ? (duel.bossHp ?? duel.oppHp) : duel.oppHp}
          max={boss ? (duel.bossHpMax ?? duel.oppMax) : duel.oppMax}
          side="right"
          boss={o.boss}
        />
      </div>

      <div
        className="duel-stage"
        data-stage={stage}
        data-chapter={duel.kind === 'tower' && chapterOf(duel.floor) > 1 ? chapterOf(duel.floor) : undefined}
        data-art={stageArt ? '' : undefined}
        data-boss={o.boss ? '' : undefined}
        data-world-boss={boss ? '' : undefined}
        data-choreo={choreo ?? undefined}
        data-hitstop={impact.hitstop ? '' : undefined}
        data-zoom={impact.zoom}
        data-slow={impact.slow ? '' : undefined}
        style={stageStyle}
        ref={stageRef}
      >
        {impact.flash && (
          <span key={`flash-${impact.key}`} className="duel-flash" style={{ '--flash': impact.flash } as CSSProperties} aria-hidden="true" />
        )}
        {fx && <SkillFx key={fx.key} fx={fx.fx} me={fx.me} opp={fx.opp} />}
        <div className="duel-camera" data-shake={impact.shake} data-shake-n={impact.key % 2}>
          <div
            className="duel-fighter"
            data-side="me"
            data-at={stand.me.at}
            data-air={stand.me.air ? '' : undefined}
            data-ghost={stand.me.ghost ? '' : undefined}
            data-flash={stand.me.flash ? stand.cueMe % 2 : undefined}
            data-aura={aura}
            style={{ '--size': `${mySize}px`, '--rim': mine.palette[0] } as CSSProperties}
            ref={meRef}
          >
            <span className="duel-shadow" aria-hidden="true" />
            {aura && <span className="duel-aura" aria-hidden="true" />}
            <FighterSprite
              character={mine}
              animation={stand.me.air && stand.me.anim === 'hit' ? 'air' : stand.me.anim}
              cue={stand.cueMe}
              skill={mySkill}
              facing={stand.me.at === 'behind' ? 'left' : 'right'}
              label={me.name}
              size={mySize}
            />
            {bursts.spark === 'me' && <span key={`spark-${bursts.key}`} className="duel-spark" aria-hidden="true" />}
            {bursts.dust === 'me' && <span key={`dust-${bursts.key}`} className="duel-dust" aria-hidden="true" />}
            {turn && pops.taken && turn.taken > 0 && (
              <span key={`taken-${pops.key}`} className="duel-pop duel-pop-hurt">
                −{turn.taken}
              </span>
            )}
            {turn && pops.dealt && (turn.healed ?? 0) > 0 && (
              <span key={`healed-${pops.key}`} className="duel-pop duel-pop-heal">
                +{turn.healed}
              </span>
            )}
          </div>
          <div
            className="duel-fighter"
            data-side="opp"
            data-at={stand.opp.at}
            data-air={stand.opp.air ? '' : undefined}
            data-ghost={stand.opp.ghost ? '' : undefined}
            data-flash={stand.opp.flash ? stand.cueOpp % 2 : undefined}
            style={{ '--size': `${theirSize}px`, '--rim': theirs.palette[0] } as CSSProperties}
            ref={oppRef}
          >
            <span className="duel-shadow" aria-hidden="true" />
            <FighterSprite
              character={theirs}
              animation={stand.opp.air && stand.opp.anim === 'hit' ? 'air' : stand.opp.anim}
              cue={stand.cueOpp}
              skill={theirSkillShown}
              facing={stand.opp.at === 'behind' ? 'right' : 'left'}
              label={o.name[lang]}
              size={theirSize}
            />
            {bursts.spark === 'opp' && <span key={`spark-${bursts.key}`} className="duel-spark" aria-hidden="true" />}
            {bursts.dust === 'opp' && <span key={`dust-${bursts.key}`} className="duel-dust" aria-hidden="true" />}
            {turn && pops.dealt && turn.dealt > 0 && (
              <span
                key={`dealt-${pops.key}`}
                className={`duel-pop${critical(turn) || turn.move === 'ultimate' ? ' duel-pop-crit' : ''}${turn.move === 'ultimate' ? ' duel-pop-ultimate' : ''}`}
              >
                −{turn.dealt}
                {critical(turn) && <small>{t('arena.duel.crit')}</small>}
              </span>
            )}
          </div>
          {hits && hits.n >= 2 && (
            <span key={`hits-${hits.key}`} className="duel-hits" data-side={hits.side} data-testid="combo-hits">
              <b>{hits.n}</b> {t('arena.duel.hits')}
            </span>
          )}
        </div>
      </div>

      {duel.state === 'active' && duel.question ? (
        <section className="card elev-sm duel-panel" aria-live="polite">
          {turn && (
            <div className="duel-verdict" data-right={turn.right} role="status">
              <strong>
                {turn.late
                  ? t('arena.duel.late')
                  : (turn.move === 'special' || turn.move === 'ultimate') && turn.skill
                    ? `${mine.skill.name[lang]}!`
                    : t(`arena.duel.move.${turn.move}`)}
              </strong>
              {turn.said ? (
                <span className="duel-words" lang="en" data-testid="said-words">
                  {turn.said.map((w, i) => (
                    <span key={i} data-heard={w.heard}>
                      {w.word}
                    </span>
                  ))}
                </span>
              ) : (
                !turn.right && <span>{t('arena.duel.wasAnswer', turn.answer)}</span>
              )}
              {turn.said && (
                <span>{t('arena.say.share', turn.said.filter((w) => w.heard).length, turn.said.length)}</span>
              )}
              {!turn.right && turn.explain && <span className="duel-explain">{turn.explain}</span>}
              {turn.right && !turn.said && (turn.move === 'light' || turn.move === 'heavy') && (
                <span className="duel-speed" data-fast={turn.speed >= 50}>
                  {turn.speed >= 50
                    ? t('arena.duel.fast', swing(turn.speed).toFixed(1))
                    : t('arena.duel.slow', swing(turn.speed).toFixed(1))}
                </span>
              )}
              {turn.countered && !turn.shielded && turn.taken > 0 && <span>{t('arena.duel.countered', turn.taken)}</span>}
              {(turn.healed ?? 0) > 0 && <span>{t('arena.duel.healed', turn.healed ?? 0)}</span>}
              {turn.move === 'special' && turn.skill === 'stun' && <span>{t('arena.duel.stunned')}</span>}
              {turn.shielded && <span>{t('arena.duel.shielded')}</span>}
              {(turn.focus ?? 0) > 0 && <span>{t('arena.duel.focused', turn.focus ?? 0)}</span>}
            </div>
          )}
          {duel.block && <div className="duel-telegraph">{t('arena.duel.telegraph')}</div>}
          {duel.question.kind === 'say' ? (
            <SayQuestion
              key={duel.turn}
              q={duel.question}
              busy={busy}
              onAnswer={(said) => void answer(said)}
              onHeard={keepHeard}
              onQuiet={() => void quiet()}
            >
              {clock}
            </SayQuestion>
          ) : (
            <QuestionBody key={`${duel.turn}/${duel.voice}`} q={duel.question} busy={busy} onAnswer={(a) => void answer(a)}>
              {clock}
            </QuestionBody>
          )}
          <div className="duel-bottom">
            <div className="duel-rage" aria-label={t('arena.duel.rage')}>
              <span className="card-kicker">{t('arena.duel.rage')}</span>
              <div className="duel-bar duel-bar-rage" data-full={duel.rage >= 100}>
                <span style={{ width: `${percent(duel.rage, 100)}%` }} />
              </div>
            </div>
            {duel.ultimateReady ? (
              <div className="duel-ready duel-ready-ultimate" data-testid="ready">
                ⚡ {t('arena.duel.autoUltimate')}
              </div>
            ) : (
              duel.rage >= 100 && (
                <div className="duel-ready" data-testid="ready">
                  🔥 {duel.block ? t('arena.duel.autoSkillBlock') : t('arena.duel.autoSkill', mine.skill.name[lang])}
                </div>
              )
            )}
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void repository.fleeDuel().finally(() => navigate('/arena'))}
            >
              {t('arena.duel.flee')}
            </button>
          </div>
          {note && <div className="card-meta" role="alert">{note}</div>}
        </section>
      ) : (
        boss ? (
          <BossOutcome duel={duel} onDuel={restart} />
        ) : (
          <Outcome duel={duel} onDuel={restart} />
        )
      )}
    </div>
  )
}

function HealthBar({ name, hp, max, side, boss }: { name: string; hp: number; max: number; side: 'left' | 'right'; boss?: boolean }) {
  const { t } = useI18n()
  return (
    <div className="duel-health" data-side={side}>
      <div className="duel-health-name">
        <strong>{name}</strong>
        {boss && <span className="tag tag-neutral">{t('arena.tower.boss')}</span>}
      </div>
      <div className="duel-bar" role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={max} aria-valuenow={hp}>
        <span style={{ width: `${percent(hp, max)}%` }} data-low={hp / Math.max(1, max) < 0.3} />
      </div>
      <span className="mono duel-health-num">
        {hp}/{max}
      </span>
    </div>
  )
}

/** A fight with the week's boss is over: what it did to the shared pool. */
function BossOutcome({ duel, onDuel }: { duel: Duel; onDuel: (d: Duel) => void }) {
  const { t, locale } = useI18n()
  const boss = useRemote(`boss-${duel.id}`, () => repository.worldBoss())
  const [note, setNote] = useState<string | null>(null)
  const again = async () => {
    setNote(null)
    try {
      onDuel(await repository.startBossDuel())
    } catch (err) {
      setNote(explain(err, t, t('error.server')))
    }
  }
  const left = boss.state === 'ready' && !boss.value.defeated && boss.value.fightsLeft > 0
  return (
    <section className="card elev-sm duel-outcome" data-won={duel.state === 'won'} aria-labelledby="duel-outcome-title">
      <h2 id="duel-outcome-title">{t('arena.boss.outcome')}</h2>
      <div className="duel-boss-dealt" data-testid="boss-dealt">
        ⚔ {t('arena.boss.dealt', duel.bossDamage ?? 0)}
      </div>
      <div className="card-meta">{t('arena.duel.xpGained', duel.xp)}</div>
      {duel.state === 'lost' && <p className="card-meta">{t('arena.boss.knocked')}</p>}
      {duel.levelUp && <div className="duel-levelup">⭐ {t('arena.duel.levelUp')}</div>}
      {boss.state === 'ready' && (
        <div className="card-meta">
          {boss.value.defeated
            ? `🏆 ${t('arena.boss.fallen')}`
            : t('arena.boss.left', boss.value.hp.toLocaleString(locale), boss.value.hpMax.toLocaleString(locale))}
        </div>
      )}
      {duel.words.length > 0 && (
        <div className="stack gap-1">
          <span className="card-kicker">{t('arena.duel.words')}</span>
          <div className="row gap-2 wrap">
            {duel.words.map((w) => (
              <span key={w} className="tag tag-neutral">
                {w}
              </span>
            ))}
          </div>
        </div>
      )}
      {note && <div className="card-meta" role="alert">{note}</div>}
      <div className="row gap-2 wrap">
        {left && (
          <button type="button" className="btn btn-primary" onClick={() => void again()}>
            {t('arena.boss.again')}
          </button>
        )}
        <Link className={left ? 'btn btn-ghost' : 'btn btn-primary'} to="/arena">
          {t('arena.boss.back')}
        </Link>
      </div>
    </section>
  )
}

function Outcome({ duel, onDuel }: { duel: Duel; onDuel: (d: Duel) => void }) {
  const { t } = useI18n()
  const [note, setNote] = useState<string | null>(null)
  const won = duel.state === 'won'
  const fight = async (floor: number) => {
    setNote(null)
    try {
      onDuel(await repository.startDuel(floor, duel.voice))
    } catch (err) {
      setNote(explain(err, t, t('error.server')))
    }
  }
  return (
    <section className="card elev-sm duel-outcome" data-won={won} aria-labelledby="duel-outcome-title">
      <h2 id="duel-outcome-title">{won ? t('arena.duel.won') : t('arena.duel.lost')}</h2>
      {won ? (
        <div className="stack gap-1">
          <div className="duel-paid">🪙 {t('arena.duel.paid', duel.coins)} · {t('arena.duel.xpGained', duel.xp)}</div>
          {duel.kind === 'pvp' && <RatingChange delta={duel.ratingDelta} />}
          {duel.firstClear && <div className="card-meta">{t('arena.duel.firstClear')}</div>}
          {duel.firstClear && duel.kind === 'tower' && duel.floor === 15 && (
            <div className="duel-chapter" role="status">
              🌩 {t('arena.tower.chapterOpened')}
            </div>
          )}
          {duel.bonus > 0 && <div className="duel-paid">🏆 {t('arena.duel.bonus', duel.bonus)}</div>}
          {duel.levelUp && <div className="duel-levelup">⭐ {t('arena.duel.levelUp')}</div>}
        </div>
      ) : (
        <>
          <p className="card-meta">{t('arena.duel.lostText')}</p>
          {duel.kind === 'pvp' && <RatingChange delta={duel.ratingDelta} />}
        </>
      )}
      {duel.words.length > 0 && (
        <div className="stack gap-1">
          <span className="card-kicker">{t('arena.duel.words')}</span>
          <div className="row gap-2 wrap">
            {duel.words.map((w) => (
              <span key={w} className="tag tag-neutral">
                {w}
              </span>
            ))}
          </div>
        </div>
      )}
      {note && <div className="card-meta" role="alert">{note}</div>}
      <div className="row gap-2 wrap">
        {duel.kind === 'pvp' && (
          <Link className="btn btn-primary" to="/arena">
            {t('arena.pvp.again')}
          </Link>
        )}
        {duel.kind !== 'pvp' && won && duel.floor < 15 && (
          <button type="button" className="btn btn-primary" onClick={() => void fight(duel.floor + 1)}>
            {t('arena.duel.nextFloor')}
          </button>
        )}
        {duel.kind !== 'pvp' && (
          <button type="button" className="btn btn-secondary" onClick={() => void fight(duel.floor)}>
            {t('arena.duel.again')}
          </button>
        )}
        <Link className="btn btn-ghost" to="/arena">
          {t('arena.duel.back')}
        </Link>
      </div>
    </section>
  )
}

function RatingChange({ delta }: { delta: number }) {
  const { t } = useI18n()
  return (
    <div className="duel-rating" data-up={delta >= 0}>
      {delta >= 0 ? t('arena.pvp.ratingUp', delta) : t('arena.pvp.ratingDown', -delta)}
    </div>
  )
}
