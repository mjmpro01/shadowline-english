import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { ApiError } from '../lib/api'
import {
  repository,
  type ArticleLang,
  type QuestionSourceStatus,
  type QuestionTopic,
  type TopicState,
} from '../repository'

const STATES: TopicState[] = ['new', 'pinned', 'skipped', 'used']

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

/**
 * The questions learners ask about English, gathered from Reddit, Stack
 * Exchange, Search Console and what an admin pastes, grouped into topics and
 * ranked: what the blog should answer next.
 */
export function Questions() {
  const t = useT()
  const navigate = useNavigate()
  const [sources, setSources] = useState<QuestionSourceStatus[] | null>(null)
  const [topics, setTopics] = useState<QuestionTopic[] | null>(null)
  const [more, setMore] = useState(false)
  const [page, setPage] = useState(1)
  const [lang, setLang] = useState<ArticleLang | ''>('')
  const [state, setState] = useState<TopicState | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [gathering, setGathering] = useState(false)
  const [paste, setPaste] = useState('')
  const [pasteLang, setPasteLang] = useState<ArticleLang | ''>('')
  const [open, setOpen] = useState<string | null>(null)

  const fail = (err: unknown, fallback: string) => setError(err instanceof ApiError ? err.message : fallback)

  const load = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([repository.questionSources(), repository.questionTopics(lang, state, 1)])
      setSources(s)
      setTopics(list.topics)
      setMore(list.more)
      setPage(1)
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the questions.')
    }
  }, [lang, state])

  useEffect(() => {
    // Every setState inside load() runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  const loadMore = async () => {
    try {
      const list = await repository.questionTopics(lang, state, page + 1)
      setTopics((current) => [...(current ?? []), ...list.topics])
      setMore(list.more)
      setPage(page + 1)
    } catch (err) {
      fail(err, 'Could not load more.')
    }
  }

  const gather = async () => {
    setGathering(true)
    setNote(null)
    try {
      const runs = await repository.gatherQuestions()
      setNote(t('questions.gathered', runs.reduce((n, r) => n + r.added, 0)))
      await load()
    } catch (err) {
      fail(err, 'Could not gather.')
    } finally {
      setGathering(false)
    }
  }

  const add = async () => {
    setNote(null)
    try {
      const got = await repository.addQuestions(pasteLang, paste)
      setNote(t('questions.pasted', got.added))
      setPaste('')
      await load()
    } catch (err) {
      fail(err, 'Could not add those.')
    }
  }

  const setTopicState = async (topic: QuestionTopic, next: TopicState) => {
    try {
      const saved = await repository.setTopicState(topic.id, next)
      setTopics((current) =>
        (current ?? [])
          .map((x) => (x.id === topic.id ? { ...x, state: saved.state } : x))
          .filter((x) => state === '' || x.state === state),
      )
    } catch (err) {
      fail(err, 'Could not change that.')
    }
  }

  const write = (topic: QuestionTopic) => {
    const q = new URLSearchParams({ new: '1', lang: topic.lang, keyword: topic.title, topic: topic.id })
    navigate(`/articles?${q}`)
  }

  return (
    <div className="stack gap-4">
      <div>
        <h1 style={{ marginBottom: 2 }}>{t('questions.title')}</h1>
        <div className="card-meta">{t('questions.subtitle')}</div>
      </div>

      {error !== null && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {note !== null && (
        <div className="card-meta" role="status">
          {note}
        </div>
      )}

      <section className="card elev-sm stack gap-2" aria-labelledby="question-sources">
        <div className="row between wrap gap-2">
          <h2 id="question-sources" className="card-kicker" style={{ margin: 0 }}>
            {t('questions.sourcesTitle')}
          </h2>
          <button type="button" className="btn btn-secondary" disabled={gathering} onClick={() => void gather()}>
            {gathering ? t('questions.gathering') : t('questions.gather')}
          </button>
        </div>
        {sources === null && error === null && <Loading />}
        <ul className="question-sources">
          {sources?.map((s) => (
            <li key={s.source} data-testid={`source-${s.source}`}>
              <strong>{t(`questions.source.${s.source}`)}</strong>
              <span className="card-meta">
                {!s.configured
                  ? t('questions.off', s.setting)
                  : s.lastRun === null
                    ? t('questions.never')
                    : s.lastRun.ok
                      ? t('questions.ran', when(s.lastRun.ranAt), s.lastRun.fetched, s.lastRun.added)
                      : t('questions.failed', when(s.lastRun.ranAt), s.lastRun.error)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card elev-sm stack gap-2" aria-labelledby="question-paste">
        <h2 id="question-paste" className="card-kicker" style={{ margin: 0 }}>
          {t('questions.pasteTitle')}
        </h2>
        <div className="card-meta">{t('questions.pasteHint')}</div>
        <textarea
          className="input question-paste"
          rows={5}
          aria-label={t('questions.pasteTitle')}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
        />
        <div className="row gap-2 wrap" style={{ alignItems: 'flex-end' }}>
          <label className="stack gap-1">
            <span className="card-kicker">{t('questions.pasteLang')}</span>
            <select className="input" value={pasteLang} onChange={(e) => setPasteLang(e.target.value as ArticleLang | '')}>
              <option value="">{t('questions.langAuto')}</option>
              <option value="vi">{t('articles.lang.vi')}</option>
              <option value="en">{t('articles.lang.en')}</option>
            </select>
          </label>
          <button type="button" className="btn btn-primary" disabled={paste.trim() === ''} onClick={() => void add()}>
            {t('questions.pasteButton')}
          </button>
        </div>
      </section>

      <section className="stack gap-2" aria-labelledby="question-topics">
        <div className="row between wrap gap-2" style={{ alignItems: 'flex-end' }}>
          <h2 id="question-topics" style={{ margin: 0 }}>
            {t('questions.topicsTitle')}
          </h2>
          <div className="row gap-2 wrap">
            <label className="stack gap-1">
              <span className="card-kicker">{t('questions.filterLang')}</span>
              <select className="input" value={lang} onChange={(e) => setLang(e.target.value as ArticleLang | '')}>
                <option value="">{t('questions.all')}</option>
                <option value="vi">{t('articles.lang.vi')}</option>
                <option value="en">{t('articles.lang.en')}</option>
              </select>
            </label>
            <label className="stack gap-1">
              <span className="card-kicker">{t('questions.filterState')}</span>
              <select className="input" value={state} onChange={(e) => setState(e.target.value as TopicState | '')}>
                <option value="">{t('questions.all')}</option>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {t(`questions.state.${s}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {topics === null && error === null && <Loading />}
        {topics !== null && topics.length === 0 && <div className="card-meta">{t('questions.none')}</div>}
        {topics?.map((topic) => (
          <div className="card elev-sm stack gap-2" key={topic.id} data-testid="topic">
            <div className="row between gap-3 wrap">
              <div className="stack gap-1" style={{ flex: 1, minWidth: 240 }}>
                <div className="row gap-1 wrap">
                  <span className="card-title">{topic.title}</span>
                  {topic.state !== 'new' && <span className="tag tag-outline">{t(`questions.state.${topic.state}`)}</span>}
                  {topic.covered && <span className="tag tag-good">{t('questions.covered')}</span>}
                </div>
                <div className="card-meta">
                  {t(`articles.lang.${topic.lang}`)} · {t('questions.count', topic.questions)} ·{' '}
                  {t('questions.score', topic.score.toFixed(1))} · {topic.sources.map((s) => t(`questions.source.${s}`)).join(', ')}
                </div>
              </div>
              <div className="row gap-1 wrap">
                <button type="button" className="btn btn-primary" onClick={() => write(topic)}>
                  {t('questions.write')}
                </button>
                {topic.state === 'pinned' ? (
                  <button type="button" className="btn btn-secondary" onClick={() => void setTopicState(topic, 'new')}>
                    {t('questions.unpin')}
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" onClick={() => void setTopicState(topic, 'pinned')}>
                    {t('questions.pin')}
                  </button>
                )}
                {topic.state === 'skipped' ? (
                  <button type="button" className="btn btn-ghost" onClick={() => void setTopicState(topic, 'new')}>
                    {t('questions.restore')}
                  </button>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={() => void setTopicState(topic, 'skipped')}>
                    {t('questions.skip')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-expanded={open === topic.id}
                  onClick={() => setOpen(open === topic.id ? null : topic.id)}
                >
                  {open === topic.id ? t('questions.hide') : t('questions.show')}
                </button>
              </div>
            </div>
            {open === topic.id && (
              <ul className="question-samples">
                {topic.samples.map((q, i) => (
                  <li key={i}>
                    <span className="tag tag-outline">{t(`questions.source.${q.source}`)}</span>{' '}
                    {q.url ? (
                      <a href={q.url} target="_blank" rel="noreferrer">
                        {q.text}
                      </a>
                    ) : (
                      q.text
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {more && (
          <button type="button" className="btn btn-secondary" style={{ alignSelf: 'center' }} onClick={() => void loadMore()}>
            {t('questions.more')}
          </button>
        )}
      </section>
    </div>
  )
}
