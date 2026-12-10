import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FighterSprite } from '../components/FighterSprite'
import { SkillFx, type Spot } from '../components/SkillFx'
import { CUT_IN_MS, UltimateCutIn } from '../components/UltimateCutIn'
import { QuestionBody } from '../components/QuestionBody'
import { useI18n } from '../i18n'
import { artURL, chapterOf, loadArt, stageFor, type Animation, type ArtManifest } from '../lib/arenaArt'
import { fighterSize, fxFor, percent, swing, timeShare, type Fx } from '../lib/duel'
import { play, setSoundOn, soundOn, unlockSound, type Sfx } from '../lib/sfx'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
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

/** How long a turn's blows play before the next question; a skill's effect
 *  flies across the stage, and gets longer. */
/** Questions in a fight with the week's boss. Kept equal to arena.BossTurns. */
const BOSS_TURNS = 10

/** The viewport's size, kept current, for how big the fighters are drawn. */
function useViewport(): { width: number; height: number } {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight })
  const [size, setSize] = useState(read)
  useEffect(() => {
    const onResize = () => setSize(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

const TURN_MS = 1100
const SKILL_TURN_MS = 1500
/** An ultimate: the cut-in, then the blow. When in the cut-in it lands. */
const ULTIMATE_TURN_MS = CUT_IN_MS + 1000
const ULTIMATE_LANDS_MS = CUT_IN_MS - 500
/** How long after the learner's blow the opponent's comes back. */
const COUNTER_MS = 350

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
  // The fighters' moves; beat 2 is the opponent hitting back a late answer.
  const [moves, setMoves] = useState<{ me: Animation; opp: Animation; key: number; beat?: 2 }>({ me: 'idle', opp: 'idle', key: 0 })
  // The stage's weight for a blow: a shake, a flash in a colour.
  const [impact, setImpact] = useState<{ shake?: 'light' | 'strong'; flash?: string; late?: boolean; key: number }>({
    key: 0,
  })
  // The blow drawn across the stage, and where the two fighters stand on it.
  const [fx, setFx] = useState<{ fx: Fx; me: Spot; opp: Spot; key: number } | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const meRef = useRef<HTMLDivElement | null>(null)
  const oppRef = useRef<HTMLDivElement | null>(null)
  const [armed, setArmed] = useState(false)
  // The ultimate armed for the next answer, and its cut-in on screen.
  const [armedUltimate, setArmedUltimate] = useState(false)
  const [cutIn, setCutIn] = useState(0)
  const endCutIn = useCallback(() => setCutIn(0), [])
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [share, setShare] = useState(1)
  const [sound, setSound] = useState(soundOn)
  const [art, setArt] = useState<ArtManifest | null>(null)
  const timedOut = useRef<number | null>(null)
  const lastTick = useRef<number | null>(null)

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
      try {
        const result = await repository.answerDuel(duel, given, armed && !armedUltimate, armedUltimate)
        setArmed(false)
        setArmedUltimate(false)
        setTurn(result.turn)
        const turn = result.turn
        const hurt = turn.taken / Math.max(1, duel.hpMax)
        const mineNow = arena?.roster.find((c) => c.id === arena.fighter?.character)
        const theirSkill = (duel.opponent.mirror ? mineNow?.skill.kind : duel.opponent.character.skill.kind) ?? 'crit'
        const blows = fxFor(turn, duel.block, theirSkill)
        const skillTurn = turn.move === 'special' || (turn.move === 'hit' && duel.block)
        if (turn.move === 'ultimate') {
          // The cut-in first; the blow lands as it clears.
          setCutIn((n) => n + 1)
          play('ultimate')
          window.setTimeout(() => {
            showFx(blows.first)
            setMoves((m) => ({ me: 'special', opp: 'hit', key: m.key + 1 }))
            setImpact((i) => ({ shake: 'strong', flash: '#ffffff', late: true, key: i.key + 1 }))
            play(`special:${turn.skill ?? 'crit'}` as Sfx)
          }, ULTIMATE_LANDS_MS)
        } else {
          showFx(blows.first)
        }
        if (turn.move === 'ultimate') {
          // Drawn above.
        } else if (turn.move === 'hit') {
          // Wrong or late: they strike; a big attack missed is their own skill.
          const theirs: Animation = duel.block ? 'special' : 'light'
          setMoves((m) => ({ me: 'hit', opp: theirs, key: m.key + 1 }))
          setImpact((i) => ({ shake: duel.block || hurt > 0.25 ? 'strong' : 'light', late: duel.block, key: i.key + 1 }))
        } else {
          // The learner's blow first; a late one is hit back a moment after.
          setMoves((m) => ({ me: turn.move as Animation, opp: turn.dealt > 0 ? 'hit' : 'idle', key: m.key + 1 }))
          setImpact((i) => ({
            shake: turn.move === 'special' ? 'strong' : turn.move === 'heavy' ? 'light' : undefined,
            flash: turn.move === 'special' ? SKILL_FLASH[turn.skill ?? 'crit'] : turn.move === 'heavy' ? '#ffffff' : undefined,
            late: turn.move === 'special',
            key: i.key + 1,
          }))
          if (turn.countered) {
            window.setTimeout(
              () => {
                setMoves((m) => ({ me: 'hit', opp: 'light', key: m.key + 1, beat: 2 }))
                setImpact((i) => ({ shake: hurt > 0.25 ? 'strong' : 'light', key: i.key + 1 }))
                showFx(blows.counter)
                play('hit')
              },
              turn.move === 'special' ? COUNTER_MS + 600 : COUNTER_MS,
            )
          }
        }
        if (turn.move === 'ultimate') {
          // Its sounds go with the cut-in.
        } else if (turn.move === 'special') play(`special:${turn.skill ?? 'crit'}` as Sfx)
        else if (turn.move === 'hit' && duel.block) play(`special:${theirSkill}` as Sfx)
        else play(turn.move as Sfx)
        window.setTimeout(() => {
          setDuel(result.duel)
          const over = result.duel.state !== 'active'
          if (over) play(result.duel.state === 'won' ? 'win' : 'ko')
          setMoves((m) => ({
            me: over ? (result.duel.state === 'won' ? 'win' : 'ko') : 'idle',
            // The week's boss never falls in one fight: it only stands back.
            opp: over ? (result.duel.state === 'won' ? (result.duel.kind === 'boss' ? 'idle' : 'ko') : 'win') : 'idle',
            key: m.key + 1,
          }))
          setBusy(false)
        }, turn.move === 'ultimate' ? ULTIMATE_TURN_MS : skillTurn ? SKILL_TURN_MS : TURN_MS)
      } catch (err) {
        setNote(explain(err, t, t('error.server')))
        // A turn already played, or a duel already over: see where it stands.
        const now = await repository.duel().catch(() => null)
        if (now) setDuel(now)
        setBusy(false)
      }
    },
    [duel, busy, armed, armedUltimate, t, arena, showFx],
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
        void answer('')
      }
    }, 100)
    return () => window.clearInterval(tick)
  }, [duel, answer])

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
    setArmed(false)
    setArmedUltimate(false)
    setMoves((m) => ({ me: 'idle', opp: 'idle', key: m.key + 1 }))
    setDuel(next)
  }
  const stageArt = art?.stages?.[stage]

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
              if (!sound) unlockSound()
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
        style={stageArt ? ({ '--stage': `url("${artURL(stageArt)}")` } as CSSProperties) : undefined}
        data-shake={impact.shake}
        data-late={impact.late ? '' : undefined}
        key={`stage-${impact.key}`}
        ref={stageRef}
      >
        {impact.flash && <span className="duel-flash" style={{ '--flash': impact.flash } as CSSProperties} aria-hidden="true" />}
        {fx && <SkillFx key={fx.key} fx={fx.fx} me={fx.me} opp={fx.opp} />}
        <div className="duel-fighter" key={`me-${moves.key}`} ref={meRef}>
          <FighterSprite character={mine} animation={moves.me} skill={turn?.skill} label={me.name} size={mySize} />
          {turn && moves.key > 0 && turn.taken > 0 && (moves.beat === 2 || !turn.countered) && (
            <span className={`duel-pop duel-pop-hurt${turn.move === 'hit' && duel.block ? ' duel-pop-impact' : ''}`}>
              −{turn.taken}
            </span>
          )}
          {turn && moves.key > 0 && !moves.beat && (turn.healed ?? 0) > 0 && <span className="duel-pop duel-pop-heal">+{turn.healed}</span>}
        </div>
        <div className="duel-fighter" key={`opp-${moves.key}`} ref={oppRef}>
          <FighterSprite
            character={theirs}
            animation={moves.opp}
            skill={moves.opp === 'special' ? theirs.skill.kind : undefined}
            facing="left"
            label={o.name[lang]}
            size={theirSize}
          />
          {turn && moves.key > 0 && !moves.beat && turn.dealt > 0 && (
            <span
              className={`duel-pop${critical(turn) || turn.move === 'ultimate' ? ' duel-pop-crit' : ''}${turn.move === 'special' ? ' duel-pop-impact' : ''}${turn.move === 'ultimate' ? ' duel-pop-ultimate' : ''}`}
            >
              −{turn.dealt}
              {critical(turn) && <small>{t('arena.duel.crit')}</small>}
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
              {!turn.right && <span>{t('arena.duel.wasAnswer', turn.answer)}</span>}
              {turn.right && (turn.move === 'light' || turn.move === 'heavy') && (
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
              {turn.wasted && <span>{t('arena.duel.ultimateWasted')}</span>}
              {(turn.focus ?? 0) > 0 && <span>{t('arena.duel.focused', turn.focus ?? 0)}</span>}
            </div>
          )}
          {duel.block && <div className="duel-telegraph">{t('arena.duel.telegraph')}</div>}
          <QuestionBody key={duel.turn} q={duel.question} busy={busy} onAnswer={(a) => void answer(a)}>
            <div className="duel-clock" data-low={share < 0.3}>
              <span style={{ width: `${Math.round(share * 100)}%` }} />
            </div>
          </QuestionBody>
          <div className="duel-bottom">
            <div className="duel-rage" aria-label={t('arena.duel.rage')}>
              <span className="card-kicker">{t('arena.duel.rage')}</span>
              <div className="duel-bar duel-bar-rage" data-full={duel.rage >= 100}>
                <span style={{ width: `${percent(duel.rage, 100)}%` }} />
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary duel-special"
              disabled={duel.rage < 100 || busy || armed || armedUltimate || duel.block}
              onClick={() => setArmed(true)}
            >
              🔥 {mine.skill.name[lang]}
            </button>
            {duel.ultimateReady && (
              <button
                type="button"
                className="btn duel-ultimate"
                aria-pressed={armedUltimate}
                disabled={busy}
                onClick={() => {
                  setArmedUltimate((v) => !v)
                  setArmed(false)
                }}
              >
                ⚡ {t('arena.duel.ultimate')}
              </button>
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
          {armed && <div className="card-meta duel-armed">{t('arena.duel.specialArmed')}</div>}
          {armedUltimate && <div className="card-meta duel-armed duel-armed-ultimate">{t('arena.duel.ultimateArmed')}</div>}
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
      onDuel(await repository.startDuel(floor))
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
