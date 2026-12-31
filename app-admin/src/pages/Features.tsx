import { useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { Loading } from '../components/LoadState'
import { SegmentedControl } from '../components/SegmentedControl'
import { ApiError } from '../lib/api'
import { featureState, type FeatureState } from '../lib/features'
import { repository, type FeatureReport, type FeatureUse } from '../repository'

const PERIODS = [7, 30, 90] as const
type Period = `${(typeof PERIODS)[number]}`

const STATES: FeatureState[] = ['used', 'opened', 'none']
type Shown = 'all' | FeatureState

/**
 * Which parts of the app learners use: every feature, the most used first, with
 * how many came to it, how many did something there, and how many did again on
 * another day. The ones nobody uses are the point of the page, so they are
 * counted at the top and can be listed on their own.
 */
export function Features() {
  const { t, locale } = useI18n()
  const [period, setPeriod] = useState<Period>('30')
  const [shown, setShown] = useState<Shown>('all')
  const [report, setReport] = useState<FeatureReport | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let wanted = true
    repository
      .features(Number(period))
      .then((next) => {
        if (!wanted) return
        setReport(next)
        setError(null)
      })
      .catch((err: unknown) => {
        if (wanted) setError(err instanceof ApiError ? err.message : t('features.failed'))
      })
    return () => {
      wanted = false
    }
  }, [period, t])

  const date = (day: string) => new Date(day).toLocaleDateString(locale, { timeZone: 'UTC' })
  const count = (state: FeatureState) => report?.features.filter((f) => featureState(f) === state).length ?? 0
  const rows = (report?.features ?? [])
    .filter((f) => shown === 'all' || featureState(f) === shown)
    .sort((a, b) => b.users - a.users || (b.opened ?? 0) - (a.opened ?? 0) || b.uses - a.uses)

  return (
    <div className="stack gap-3">
      <div className="row between wrap gap-2">
        <div>
          <h1 style={{ marginBottom: 2 }}>{t('features.title')}</h1>
          <div className="card-meta">{t('features.subtitle')}</div>
        </div>
        <SegmentedControl<Period>
          name={t('growth.period')}
          value={period}
          options={PERIODS.map((n) => ({ value: `${n}` as Period, label: t('growth.days', n) }))}
          onChange={setPeriod}
        />
      </div>

      {error !== null && <div className="card-meta">{error}</div>}
      {report === null && error === null && <Loading />}

      {report !== null && (
        <>
          <div className="growth-tiles">
            <Tile id="active" label={t('features.active')} value={report.active} />
            {STATES.map((state) => (
              <Tile key={state} id={state} label={t(`features.${state}`)} value={count(state)} />
            ))}
          </div>

          <section className="card elev-sm stack gap-2">
            <div className="row">
              <SegmentedControl<Shown>
                name={t('features.show')}
                value={shown}
                options={(['all', ...STATES] as const).map((s) => ({ value: s, label: t(`features.${s}`) }))}
                onChange={setShown}
              />
            </div>
            <div className="card-meta">
              {report.since ? t('features.since', date(report.since)) : t('features.notYet')}
            </div>
            {rows.length === 0 ? (
              <div className="card-meta">{t('features.nothing')}</div>
            ) : (
              <div className="table-scroll">
                <table className="table" data-testid="features">
                  <thead>
                    <tr>
                      <th>{t('features.feature')}</th>
                      <th>{t('features.users')}</th>
                      <th className="num">{t('features.before')}</th>
                      <th className="num">{t('features.openers')}</th>
                      <th className="num">{t('features.uses')}</th>
                      <th className="num">{t('features.returned')}</th>
                      <th className="num">{t('features.last')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((f) => (
                      <tr key={f.key} data-feature={f.key}>
                        <td>
                          <div className="feature-name">
                            {t(`feature.${f.key}` as MessageKey)}
                            <StateTag use={f} />
                          </div>
                          <div className="card-meta">{t(`features.group.${f.group}` as MessageKey)}</div>
                        </td>
                        <td>
                          <Share did={f.users} of={report.active} />
                        </td>
                        <td className="num">{f.before === null ? '—' : <Change now={f.users} before={f.before} />}</td>
                        <td className="num" title={f.opened === null ? t('features.noScreen') : undefined}>
                          {f.opened ?? '—'}
                        </td>
                        <td className="num">{f.uses}</td>
                        <td className="num">{f.returned}</td>
                        <td className="num">{f.lastDay ? date(f.lastDay) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card elev-sm stack gap-1">
            <h2 className="card-title">{t('features.how')}</h2>
            <ul className="feature-notes">
              <li>{t('features.howUsed')}</li>
              <li>{t('features.howOpened')}</li>
              <li>{t('features.howReturned')}</li>
              <li>{t('features.howAdmins')}</li>
              <li>{t('features.howPast')}</li>
            </ul>
          </section>
        </>
      )}
    </div>
  )
}

function Tile({ id, label, value }: { id: string; label: string; value: number }) {
  return (
    <div className="card elev-sm growth-tile" data-tile={id}>
      <div className="mono growth-tile-value">{value}</div>
      <div className="card-kicker">{label}</div>
    </div>
  )
}

/** Only what wants looking at is marked; a feature in use needs no label. */
function StateTag({ use }: { use: FeatureUse }) {
  const { t } = useI18n()
  const state = featureState(use)
  if (state === 'used') return null
  return <span className={state === 'opened' ? 'tag tag-warn' : 'tag tag-neutral'}>{t(`features.${state}`)}</span>
}

/** How many learners, and as a bar what part of those active they are. */
function Share({ did, of }: { did: number; of: number }) {
  const share = of === 0 ? 0 : did / of
  return (
    <div className="feature-share">
      <span className="growth-funnel-bar" style={{ '--share': share } as CSSProperties} />
      <span className="mono">
        {did}
        {of > 0 && ` · ${Math.round(share * 100)}%`}
      </span>
    </div>
  )
}

/** Learners more or fewer than in as many days before. */
function Change({ now, before }: { now: number; before: number }) {
  const { t } = useI18n()
  const change = now - before
  return (
    <span title={t('features.beforeWas', before)}>
      {change === 0 ? '0' : change > 0 ? `▲ ${change}` : `▼ ${-change}`}
    </span>
  )
}
