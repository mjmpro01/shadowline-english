import { useCallback, useEffect, useState } from 'react'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { ApiError } from '../lib/api'
import { repository, type IndexedURL, type IndexingChannel, type IndexingState } from '../repository'

function when(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })
}

type VerdictKey = `indexing.verdict.${'gone' | 'error' | 'pass' | 'neutral' | 'fail' | 'unknown'}`

/** Google's verdict on an address, as a tag. */
function verdictOf(u: IndexedURL): { tag: string; key: VerdictKey } {
  if (!u.live) return { tag: 'tag tag-outline', key: 'indexing.verdict.gone' }
  if (u.error) return { tag: 'tag tag-bad', key: 'indexing.verdict.error' }
  if (u.googleVerdict === 'PASS') return { tag: 'tag tag-good', key: 'indexing.verdict.pass' }
  if (u.googleVerdict === 'NEUTRAL' || u.googleVerdict === 'PARTIAL') return { tag: 'tag tag-neutral', key: 'indexing.verdict.neutral' }
  if (u.googleVerdict === 'FAIL') return { tag: 'tag tag-bad', key: 'indexing.verdict.fail' }
  return { tag: 'tag tag-outline', key: 'indexing.verdict.unknown' }
}

/** Where an admin can ask Google by hand to index one address. */
function consoleLink(site: string, url: string): string {
  return `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(site)}&id=${encodeURIComponent(url)}`
}

/**
 * Lập chỉ mục: what search engines were told about the blog, and what Google
 * says it has done with each address. Every change is told by itself within
 * minutes; this page shows it, and can tell them again now.
 */
export function Indexing() {
  const t = useT()
  const [state, setState] = useState<IndexingState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [lang, setLang] = useState<'all' | 'vi' | 'en'>('all')

  const load = useCallback(async () => {
    try {
      setState(await repository.indexing())
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('indexing.loadFailed'))
    }
  }, [t])

  useEffect(() => {
    // Every setState inside load() runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  const submit = async (all: boolean) => {
    setBusy(all ? 'all' : 'changed')
    setNote(null)
    try {
      const got = await repository.submitIndexing(all)
      setNote(t('indexing.done', got.notified, got.inspected))
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : t('indexing.failed'))
    } finally {
      setBusy(null)
      await load()
    }
  }

  const inspect = async (url: string) => {
    setBusy(url)
    try {
      await repository.inspectURL(url)
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : t('indexing.failed'))
    } finally {
      setBusy(null)
      await load()
    }
  }

  const urls = state?.urls.filter((u) => lang === 'all' || u.lang === lang) ?? []
  const live = state?.urls.filter((u) => u.live) ?? []
  const indexed = live.filter((u) => u.googleVerdict === 'PASS').length
  const waiting = state?.urls.filter((u) => u.notifiedAt === null).length ?? 0

  return (
    <div className="stack gap-4">
      <div>
        <h1 style={{ marginBottom: 2 }}>{t('indexing.title')}</h1>
        <div className="card-meta">{t('indexing.subtitle')}</div>
      </div>

      {error !== null && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {state === null && error === null && <Loading />}

      {state !== null && (
        <>
          <div className="indexing-channels">
            {state.channels.map((c) => (
              <Channel key={c.name} channel={c} state={state} />
            ))}
          </div>

          <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
            <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void submit(false)}>
              {busy === 'changed' ? t('indexing.sending') : t('indexing.sendChanged', waiting)}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => void submit(true)}>
              {busy === 'all' ? t('indexing.sending') : t('indexing.sendAll')}
            </button>
            {note !== null && (
              <span className="card-meta" role="status">
                {note}
              </span>
            )}
          </div>

          <section className="stack gap-2" aria-labelledby="indexing-urls">
            <div className="row between wrap gap-2">
              <h2 id="indexing-urls" style={{ margin: 0 }}>
                {t('indexing.urls', live.length)}
              </h2>
              <span className="card-meta">{t('indexing.indexed', indexed, live.length)}</span>
              <select className="input" style={{ width: 'auto' }} aria-label={t('indexing.lang')} value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
                <option value="all">{t('indexing.langAll')}</option>
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
              </select>
            </div>
            {urls.length === 0 && <div className="card-meta">{t('indexing.none')}</div>}
            {urls.map((u) => {
              const v = verdictOf(u)
              return (
                <div key={u.url} className="card elev-sm stack gap-1 indexing-url" data-testid="indexed-url" data-live={u.live}>
                  <div className="row gap-2 wrap" style={{ alignItems: 'baseline' }}>
                    <span className={v.tag}>{t(v.key)}</span>
                    <a className="card-title" href={u.url} target="_blank" rel="noreferrer">
                      {u.title || u.url}
                    </a>
                    <span className="tag tag-outline">{u.lang}</span>
                  </div>
                  <div className="card-meta indexing-addr">{u.url}</div>
                  <div className="card-meta">
                    {u.notifiedAt ? t('indexing.notified', when(u.notifiedAt)) : t('indexing.pending')}
                    {u.googleCoverage && <> · {u.googleCoverage}</>}
                    {u.lastCrawl && <> · {t('indexing.crawled', when(u.lastCrawl))}</>}
                    {u.inspectedAt && <> · {t('indexing.inspected', when(u.inspectedAt))}</>}
                  </div>
                  {u.error && <div className="card-meta indexing-error">{u.error}</div>}
                  {u.live && state.site && (
                    <div className="row gap-2 wrap">
                      <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => void inspect(u.url)}>
                        {busy === u.url ? t('indexing.inspecting') : t('indexing.inspect')}
                      </button>
                      <a className="btn btn-ghost btn-sm" href={consoleLink(state.site, u.url)} target="_blank" rel="noreferrer">
                        {t('indexing.openConsole')}
                      </a>
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        </>
      )}
    </div>
  )
}

/** One way search engines are told: set up or not, and how it last went. */
function Channel({ channel, state }: { channel: IndexingChannel; state: IndexingState }) {
  const t = useT()
  const last = channel.last
  return (
    <div className="card elev-sm stack gap-1" data-testid={`channel-${channel.name}`}>
      <div className="row between gap-2">
        <strong>{t(`indexing.channel.${channel.name}`)}</strong>
        {!channel.configured ? (
          <span className="tag tag-outline">{t('indexing.off')}</span>
        ) : last === null ? (
          <span className="tag tag-neutral">{t('indexing.notYet')}</span>
        ) : last.ok ? (
          <span className="tag tag-good">OK</span>
        ) : (
          <span className="tag tag-bad">{t('indexing.error')}</span>
        )}
      </div>
      <div className="card-meta">{t(`indexing.channel.${channel.name}.about`)}</div>
      {!channel.configured && <div className="card-meta">{t(`indexing.channel.${channel.name}.setup`)}</div>}
      {last && (
        <div className="card-meta">
          {t('indexing.lastRun', when(last.ranAt), last.count)}
          {last.error && <div className="indexing-error">{last.error}</div>}
        </div>
      )}
      {channel.name === 'indexnow' && channel.configured && (
        <a className="card-meta" href={state.keyLocation} target="_blank" rel="noreferrer">
          {t('indexing.keyFile')}
        </a>
      )}
      {channel.name === 'sitemap' && (
        <a className="card-meta" href={state.sitemap} target="_blank" rel="noreferrer">
          {state.sitemap}
        </a>
      )}
      {channel.name === 'inspect' && channel.configured && <div className="card-meta">{t('indexing.today', state.inspectedToday)}</div>}
    </div>
  )
}
