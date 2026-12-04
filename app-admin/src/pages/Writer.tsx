import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { ApiError } from '../lib/api'
import { repository, type WriterSettings, type WriterStatus } from '../repository'

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const
const RUN_TAG = { running: 'tag tag-outline', published: 'tag tag-good', draft: 'tag tag-neutral', failed: 'tag tag-bad', skipped: 'tag tag-outline' } as const

/** A time on Vietnam's clock, which the schedule runs on, wherever the
 *  console is opened. */
function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
}

/**
 * The writer agent: its schedule, a run by hand, and what each run did.
 */
export function Writer() {
  const t = useT()
  const [status, setStatus] = useState<WriterStatus | null>(null)
  const [settings, setSettings] = useState<WriterSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const got = await repository.writer()
      setStatus(got)
      setSettings((current) => current ?? got.settings)
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the writer.')
    }
  }, [])

  useEffect(() => {
    // Every setState inside load() runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  // While a run is writing, follow it.
  const writing = status?.runs.some((r) => r.status === 'running') ?? false
  useEffect(() => {
    if (!writing) return
    const timer = window.setInterval(() => void load(), 3000)
    return () => window.clearInterval(timer)
  }, [writing, load])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!settings) return
    setSaving(true)
    setNote(null)
    try {
      setSettings(await repository.saveWriterSettings(settings))
      setNote(t('writer.saved'))
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  const run = async () => {
    setNote(null)
    try {
      await repository.runWriter()
      setNote(t('writer.started'))
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start.')
    }
  }

  const set = <K extends keyof WriterSettings>(key: K, value: WriterSettings[K]) =>
    setSettings((current) => (current ? { ...current, [key]: value } : current))

  return (
    <div className="stack gap-4">
      <div>
        <h1 style={{ marginBottom: 2 }}>{t('writer.title')}</h1>
        <div className="card-meta">{t('writer.subtitle')}</div>
      </div>

      {error !== null && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {status === null && error === null && <Loading />}
      {status !== null && !status.configured && (
        <div className="card elev-sm card-meta" role="note">
          {t('writer.off')}
        </div>
      )}

      {status !== null && settings !== null && (
        <form className="card elev-sm stack gap-3" onSubmit={(e) => void save(e)} aria-label={t('writer.settings')}>
          <h2 className="card-kicker" style={{ margin: 0 }}>
            {t('writer.settings')}
          </h2>
          <label className="row gap-2">
            <input type="checkbox" checked={settings.enabled} onChange={(e) => set('enabled', e.target.checked)} />
            <span>{t('writer.enabled')}</span>
          </label>
          <div className="row gap-3 wrap" style={{ alignItems: 'flex-end' }}>
            <label className="stack gap-1">
              <span className="card-kicker">{t('writer.perWeek')}</span>
              <select className="input" value={settings.perWeek} onChange={(e) => set('perWeek', Number(e.target.value))}>
                {[1, 2, 3].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="stack gap-1">
              <span className="card-kicker">{t('writer.hour')}</span>
              <select className="input" value={settings.publishHour} onChange={(e) => set('publishHour', Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="stack gap-1 writer-days">
              <legend className="card-kicker">{t('writer.days')}</legend>
              <div className="row gap-2 wrap">
                {DAYS.map((d) => (
                  <label key={d} className="row gap-1">
                    <input
                      type="checkbox"
                      checked={settings.publishDays.includes(d)}
                      onChange={(e) =>
                        set(
                          'publishDays',
                          e.target.checked ? [...settings.publishDays, d].sort((a, b) => a - b) : settings.publishDays.filter((x) => x !== d),
                        )
                      }
                    />
                    <span>{t(`writer.day.${d}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <label className="row gap-2">
            <input type="checkbox" checked={settings.autoPublish} onChange={(e) => set('autoPublish', e.target.checked)} />
            <span>{t('writer.autoPublish')}</span>
          </label>
          <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {t('writer.save')}
            </button>
            {note !== null && (
              <span className="card-meta" role="status">
                {note}
              </span>
            )}
          </div>
          <div className="card-meta">
            {status.settings.enabled && status.nextSlot ? t('writer.next', when(status.nextSlot)) : t('writer.noNext')}
            {' · '}
            {t('writer.week', status.publishedThisWeek, status.settings.perWeek)}
            {' · '}
            {t('writer.tokens', status.tokensToday.toLocaleString(), status.dailyTokens ? status.dailyTokens.toLocaleString() : '∞')}
          </div>
        </form>
      )}

      {status !== null && (
        <section className="stack gap-2" aria-labelledby="writer-runs">
          <div className="row between wrap gap-2">
            <h2 id="writer-runs" style={{ margin: 0 }}>
              {t('writer.runs')}
            </h2>
            <button type="button" className="btn btn-secondary" disabled={!status.configured || writing} onClick={() => void run()}>
              {writing ? t('writer.running') : t('writer.runNow')}
            </button>
          </div>
          {status.runs.length === 0 && <div className="card-meta">{t('writer.noRuns')}</div>}
          {status.runs.map((r) => (
            <div className="card elev-sm stack gap-1" key={r.id} data-testid="writer-run">
              <div className="row gap-1 wrap">
                <span className={RUN_TAG[r.status]}>{t(`writer.status.${r.status}`)}</span>
                <span className="card-title">{r.topicTitle || '—'}</span>
              </div>
              <div className="card-meta">
                {when(r.startedAt)} · {t(`writer.trigger.${r.trigger}`)} · {(r.promptTokens + r.completionTokens).toLocaleString()} tokens
                {r.articlePair && (
                  <>
                    {' · '}
                    <Link to="/articles">{t('writer.openArticles')}</Link>
                  </>
                )}
              </div>
              {r.error && <div className="card-meta">{r.error}</div>}
              {r.issues.length > 0 && (
                <div className="card-meta">
                  {t('writer.issues')}
                  <ul className="writer-issues">
                    {r.issues.map((i, n) => (
                      <li key={n}>{i}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
