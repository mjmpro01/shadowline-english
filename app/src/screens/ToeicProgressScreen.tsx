import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { Loading } from '../components/LoadState'
import { ToeicBack } from '../components/ToeicBack'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { SCALE, TARGETS, TOEIC_SKILLS, dotsOf, partsOf, practiceFor, scoresOf, standing, weakest, type Target } from '../lib/toeicProgress'
import { repository, type ToeicGoal, type ToeicPart, type ToeicProgress, type ToeicSkill } from '../repository'

/** Tiến bộ TOEIC: the target and the day of the exam, the scores in the four
 *  skills so far, and the kind of question that goes worst in each. */
export function ToeicProgressScreen() {
  const { t } = useI18n()
  const remote = useRemote('', () => repository.toeicProgress())
  const [saved, setSaved] = useState<ToeicProgress | null>(null)
  const progress = saved ?? (remote.state === 'ready' ? remote.value : null)

  return (
    <div className="stack gap-6" data-testid="toeic-progress">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
        <h1 style={{ margin: 0 }}>{t('toeicProgress.title')}</h1>
        <div className="card-meta">{t('toeicProgress.intro')}</div>
      </div>
      {remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : !progress ? (
        <Loading />
      ) : (
        <>
          <GoalCard progress={progress} onSaved={setSaved} />
          <section className="stack gap-2" aria-labelledby="toeic-scores">
            <h2 id="toeic-scores" style={{ margin: 0 }}>
              {t('toeicProgress.scores')}
            </h2>
            <div className="card-meta">{t('toeicProgress.estimate')}</div>
            <div className="toeic-skills">
              {TOEIC_SKILLS.map((skill) => (
                <SkillCard key={skill} skill={skill} progress={progress} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

const MOST: Record<Target, number> = { listeningReading: 990, speaking: 200, writing: 200 }
const CHOICES: Record<Target, number[]> = {
  listeningReading: [450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 990],
  speaking: [80, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200],
  writing: [80, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200],
}

function GoalCard({ progress, onSaved }: { progress: ToeicProgress; onSaved: (p: ToeicProgress) => void }) {
  const { t, locale } = useI18n()
  const { goal, daysLeft } = progress
  const set = TARGETS.filter((k) => goal[k] !== null)
  const [draft, setDraft] = useState<ToeicGoal | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const save = async () => {
    if (!draft) return
    setSaving(true)
    setError('')
    try {
      onSaved(await repository.setToeicGoal(draft))
      setDraft(null)
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setSaving(false)
    }
  }

  if (draft) {
    return (
      <form
        className="card elev-sm stack gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <h2 style={{ margin: 0 }}>{t('toeicProgress.goal')}</h2>
        <div className="toeic-goal-fields">
          {TARGETS.map((k) => (
            <label key={k} className="stack gap-1">
              <span className="card-meta">{t(`toeicProgress.target.${k}`)}</span>
              <select
                className="input"
                value={draft[k] ?? ''}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{t('toeicProgress.noTarget')}</option>
                {CHOICES[k].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="stack gap-1">
            <span className="card-meta">{t('toeicProgress.examOn')}</span>
            <input className="input" type="date" value={draft.examOn ?? ''} onChange={(e) => setDraft({ ...draft, examOn: e.target.value || null })} />
          </label>
        </div>
        {error && (
          <div className="card-meta" role="alert">
            {error}
          </div>
        )}
        <div className="row gap-2 wrap">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {t('toeicProgress.save')}
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setDraft(null)}>
            {t('common.cancel')}
          </button>
        </div>
      </form>
    )
  }

  return (
    <section className="card elev-sm stack gap-3" aria-labelledby="toeic-goal" data-testid="toeic-goal">
      <div className="row between gap-3 wrap">
        <div className="stack" style={{ gap: 2 }}>
          <h2 id="toeic-goal" style={{ margin: 0 }}>
            {t('toeicProgress.goal')}
          </h2>
          {goal.examOn && daysLeft !== null && (
            <span className="card-meta">
              {daysLeft > 0 ? t('toeicProgress.daysLeft', daysLeft) : t(daysLeft === 0 ? 'toeicProgress.today' : 'toeicProgress.past')} ·{' '}
              {new Date(`${goal.examOn}T00:00:00`).toLocaleDateString(locale)}
            </span>
          )}
        </div>
        <button type="button" className={`btn ${set.length ? 'btn-secondary' : 'btn-primary'}`} onClick={() => setDraft(goal)}>
          {t(set.length || goal.examOn ? 'toeicProgress.change' : 'toeicProgress.set')}
        </button>
      </div>
      {set.length === 0 && <div className="card-meta">{t('toeicProgress.goalBody')}</div>}
      {set.map((k) => {
        const target = goal[k] ?? 0
        const now = standing(progress.scores, k)
        return (
          <div key={k} className="stack gap-1" data-testid={`goal-${k}`}>
            <div className="row between gap-3">
              <strong>{t(`toeicProgress.target.${k}`)}</strong>
              <span>
                {now === null ? '–' : `≈ ${now}`} / {target}
              </span>
            </div>
            <span className="writing-bar toeic-goal-bar" aria-hidden="true">
              <span style={{ width: `${(Math.min(now ?? 0, MOST[k]) / MOST[k]) * 100}%` }} />
              <i style={{ left: `${(target / MOST[k]) * 100}%` }} />
            </span>
            <span className="card-meta">
              {now === null
                ? t(k === 'listeningReading' ? 'toeicProgress.needBoth' : 'toeicProgress.needOne')
                : now >= target
                  ? t('toeicProgress.reached')
                  : t('toeicProgress.toGo', target - now)}
            </span>
          </div>
        )
      })}
    </section>
  )
}

const partName = (p: ToeicPart): MessageKey => (p.part.startsWith('p') && p.part.length === 2 ? `toeic.part.${p.part[1]}` : `mock.kind.${p.part}`) as MessageKey

function SkillCard({ skill, progress }: { skill: ToeicSkill; progress: ToeicProgress }) {
  const { t, locale } = useI18n()
  const scores = scoresOf(progress.scores, skill)
  const parts = partsOf(progress, skill)
  const low = weakest(parts)
  const last = scores.at(-1)
  const { max } = SCALE[skill]
  const heard = skill === 'listening' || skill === 'reading'
  const day = (at: string) => new Date(at).toLocaleDateString(locale)

  return (
    <section className="card elev-sm stack gap-3" aria-labelledby={`skill-${skill}`} data-testid={`skill-${skill}`}>
      <div className="row between gap-3">
        <h3 id={`skill-${skill}`} style={{ margin: 0 }}>
          {t(`toeicProgress.skill.${skill}`)}
        </h3>
        {last && (
          <span className="toeic-now-of">
            <strong className="toeic-now">≈ {last.score}</strong> / {max}
          </span>
        )}
      </div>

      {!last ? (
        <>
          <div className="card-meta">{t('toeicProgress.none')}</div>
          <Link to={heard ? '/toeic' : '/mocks'} className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
            {t('toeicProgress.takeOne')}
          </Link>
        </>
      ) : scores.length === 1 ? (
        <div className="card-meta">{t('toeicProgress.oneScore', day(last.at))}</div>
      ) : (
        <>
          <ScoreLine skill={skill} progress={progress} />
          <details>
            <summary className="card-meta">{t('toeicProgress.table')}</summary>
            <table className="toeic-table">
              <thead>
                <tr>
                  <th scope="col">{t('toeicProgress.date')}</th>
                  <th scope="col">{t('toeicProgress.score')}</th>
                </tr>
              </thead>
              <tbody>
                {[...scores].reverse().map((s) => (
                  <tr key={s.at}>
                    <td>
                      {day(s.at)}
                      {s.mini && ` · ${t('toeicProgress.mini')}`}
                    </td>
                    <td>{s.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}

      {parts.length > 0 && (
        <div className="stack gap-2">
          <span className="card-kicker">{t('toeicProgress.recent')}</span>
          {parts.map((p) => (
            <div key={p.part} className="toeic-part">
              <span className="card-meta">
                {heard ? `${p.part[1]}. ` : ''}
                {t(partName(p))}
              </span>
              <span className="writing-bar" aria-hidden="true">
                <span style={{ width: `${(p.got / p.of) * 100}%` }} />
              </span>
              <strong>{Math.round((p.got / p.of) * 100)}%</strong>
            </div>
          ))}
        </div>
      )}
      {low && (
        <Link to={practiceFor(low)} className="btn btn-secondary toeic-low" data-testid={`low-${skill}`}>
          {t('toeicProgress.practise', t(partName(low)))}
        </Link>
      )}
    </section>
  )
}

const W = 320
const H = 120
const BOX = { left: 34, right: W - 12, top: 12, bottom: H - 10 }

/** One skill's scores, one test after another. */
function ScoreLine({ skill, progress }: { skill: ToeicSkill; progress: ToeicProgress }) {
  const { t, locale } = useI18n()
  const [at, setAt] = useState<number | null>(null)
  const dots = dotsOf(progress.scores, skill, BOX)
  const { min, max } = SCALE[skill]
  // Listening and reading share one target, so only the others have a line.
  const target = skill === 'speaking' || skill === 'writing' ? progress.goal[skill] : null
  const targetY = target === null ? 0 : BOX.bottom - ((target - min) / (max - min)) * (BOX.bottom - BOX.top)
  const shown = dots[at ?? dots.length - 1]

  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * W
    setAt(dots.reduce((best, d, i) => (Math.abs(d.x - x) < Math.abs(dots[best].x - x) ? i : best), 0))
  }

  return (
    <div className="stack" style={{ gap: 4 }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="toeic-line"
        role="img"
        aria-label={t('toeicProgress.chart', dots.map((d) => d.score).join(', '))}
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={() => setAt(null)}
      >
        {[max, min].map((n) => {
          const y = n === max ? BOX.top : BOX.bottom
          return (
            <g key={n}>
              <line x1={BOX.left} x2={BOX.right} y1={y} y2={y} className="toeic-grid" />
              <text x={BOX.left - 6} y={y + 4} textAnchor="end">
                {n}
              </text>
            </g>
          )
        })}
        {target !== null && <line x1={BOX.left} x2={BOX.right} y1={targetY} y2={targetY} className="toeic-target" />}
        {at !== null && <line x1={shown.x} x2={shown.x} y1={BOX.top} y2={BOX.bottom} className="toeic-grid" />}
        <polyline points={dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(' ')} />
        {dots.map((d) => (
          <circle key={d.at} cx={d.x} cy={d.y} r={d === shown ? 6 : 4} />
        ))}
      </svg>
      <span className="card-meta">
        {new Date(shown.at).toLocaleDateString(locale)}: ≈ {shown.score}
        {shown.mini && ` · ${t('toeicProgress.mini')}`}
        {target !== null && ` · ${t('toeicProgress.dashed', target)}`}
      </span>
    </div>
  )
}
