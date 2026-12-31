import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { SegmentedControl } from '../components/SegmentedControl'
import { ToeicBack } from '../components/ToeicBack'
import { useI18n } from '../i18n'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { PLAN_MINUTES, isTest, stageOf, taskName, taskPath, taskShort } from '../lib/toeicPlan'
import { repository, type ToeicPlan } from '../repository'
import '../styles/toeicPlan.css'

/** Kế hoạch ôn TOEIC: what to do today, the week so far, and the days ahead. */
export function ToeicPlanScreen() {
  const { t } = useI18n()
  const remote = useRemote('', () => repository.toeicPlan())
  const [changed, setChanged] = useState<ToeicPlan | null>(null)
  const plan = changed ?? (remote.state === 'ready' ? remote.value : null)

  return (
    <div className="stack gap-6" data-testid="toeic-plan">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
        <h1 style={{ margin: 0 }}>{t('toeicPlan.title')}</h1>
        <div className="card-meta">{t('toeicPlan.intro')}</div>
      </div>
      {remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : !plan ? (
        <Loading />
      ) : (
        <Plan plan={plan} onChange={setChanged} />
      )}
    </div>
  )
}

function Plan({ plan, onChange }: { plan: ToeicPlan; onChange: (p: ToeicPlan) => void }) {
  const { t, locale } = useI18n()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { tasks, goal, daysLeft } = plan
  const done = tasks.filter((task) => task.done).length
  const next = tasks.find((task) => !task.done)
  const aimed = goal.listeningReading !== null || goal.speaking !== null || goal.writing !== null
  const dated = daysLeft !== null && daysLeft >= 0
  const date = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00`).toLocaleDateString(locale, options)

  const setMinutes = async (minutes: number) => {
    setSaving(true)
    setError('')
    try {
      await repository.setToeicGoal({ ...goal, minutes })
      onChange(await repository.toeicPlan())
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <section className="card elev-sm stack gap-3" aria-labelledby="plan-today" data-testid="plan-today">
        <div className="row between gap-3 wrap">
          <h2 id="plan-today" style={{ margin: 0 }}>
            {t('toeicPlan.today')}
          </h2>
          {dated && daysLeft > 0 && <span className="tag tag-neutral">{t('toeicProgress.daysLeft', daysLeft)}</span>}
        </div>
        <div className="card-meta">{t(stageOf(plan))}</div>
        {tasks.length > 0 && (
          <ul className="plan-tasks">
            {tasks.map((task) => (
              <li key={`${task.kind}${task.part ?? ''}`}>
                <Link
                  to={taskPath(task)}
                  className="plan-task"
                  data-done={task.done || undefined}
                  data-next={task === next || undefined}
                  data-testid={`plan-${task.kind}${task.part ?? ''}`}
                >
                  <span className="plan-tick" aria-hidden="true">
                    {task.done && '✓'}
                  </span>
                  <span className="stack" style={{ gap: 2 }}>
                    <strong>{taskName(task, t)}</strong>
                    <span className="card-meta">
                      {task.done
                        ? t('toeicPlan.taskDone')
                        : task.got > 0
                          ? t('toeicPlan.soFar', task.got, task.need)
                          : t('toeicPlan.minutes', task.minutes)}
                    </span>
                  </span>
                  <Icon name="chevron-right" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {tasks.length > 0 && !next && (
          <div className="plan-finished" role="status">
            {t('toeicPlan.finished')}
          </div>
        )}
        {next && done > 0 && <div className="card-meta">{t('toeicPlan.left', tasks.length - done)}</div>}
      </section>

      <section className="card elev-sm stack gap-3" aria-labelledby="plan-week">
        <h2 id="plan-week" style={{ margin: 0 }}>
          {t('toeicPlan.week')}
        </h2>
        <ol className="plan-week" data-testid="plan-week">
          {plan.week.map((d) => {
            const state = d.planned === 0 ? 'none' : d.done >= d.planned ? 'all' : d.done > 0 ? 'some' : 'none'
            return (
              <li key={d.day} data-state={state} data-today={d.day === plan.day || undefined}>
                <span className="card-meta">{date(d.day, { weekday: 'short' })}</span>
                <span className="plan-dot">{state === 'all' ? '✓' : d.planned ? `${d.done}/${d.planned}` : '–'}</span>
              </li>
            )
          })}
        </ol>
      </section>

      <section className="card elev-sm stack gap-3" aria-labelledby="plan-settings">
        <h2 id="plan-settings" style={{ margin: 0 }}>
          {t('toeicPlan.settings')}
        </h2>
        <fieldset className="plan-minutes" disabled={saving}>
          <legend className="card-meta">{t('toeicPlan.howLong')}</legend>
          <SegmentedControl
            name="plan-minutes"
            value={String(plan.minutes)}
            options={PLAN_MINUTES.map((m) => ({ value: m, label: t('toeicPlan.perDay', Number(m)) }))}
            onChange={(m) => void setMinutes(Number(m))}
          />
        </fieldset>
        {error && (
          <div className="card-meta" role="alert">
            {error}
          </div>
        )}
        {(!aimed || !dated) && <div>{t('toeicPlan.setGoal')}</div>}
        <Link to="/toeic/progress" className={`btn ${aimed && dated ? 'btn-secondary' : 'btn-primary'}`} style={{ alignSelf: 'flex-start' }}>
          {t(aimed || goal.examOn ? 'toeicProgress.change' : 'toeicProgress.set')}
        </Link>
      </section>

      {plan.ahead.length > 0 && (
        <section className="stack gap-2" aria-labelledby="plan-ahead">
          <h2 id="plan-ahead" style={{ margin: 0 }}>
            {t('toeicPlan.ahead')}
          </h2>
          <div className="card-meta">{t('toeicPlan.aheadBody')}</div>
          <ol className="card elev-sm plan-ahead" data-testid="plan-ahead">
            {plan.ahead.map((d) => (
              <li key={d.day}>
                <strong>{date(d.day, { weekday: 'short', day: 'numeric', month: 'numeric' })}</strong>
                <span>
                  {d.tasks.length === 0 ? (
                    <span className="tag tag-accent">{t(d.day === goal.examOn ? 'toeicProgress.examOn' : 'toeicPlan.rest')}</span>
                  ) : (
                    d.tasks.map((task) => (
                      <span key={`${task.kind}${task.part ?? ''}`} className={`tag ${isTest(task) ? 'tag-accent' : 'tag-neutral'}`}>
                        {taskShort(task, t)}
                      </span>
                    ))
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  )
}
