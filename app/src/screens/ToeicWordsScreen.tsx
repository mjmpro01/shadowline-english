import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { explain } from '../lib/errors'
import { TOEIC_TOPIC_MARK, topicProgress, topicState } from '../lib/toeicWords'
import { repository, type ToeicTopicCard } from '../repository'

/**
 * "Từ vựng TOEIC": the business words of the TOEIC in twelve topics, each a
 * card with how far the learner has come. A topic opens its words.
 */
export function ToeicWordsScreen() {
  const t = useT()
  const [topics, setTopics] = useState<ToeicTopicCard[] | null>(null)
  const [setSize, setSetSize] = useState(10)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    repository
      .toeicTopics()
      .then((got) => {
        if (!live) return
        setTopics(got.topics)
        setSetSize(got.setSize)
      })
      .catch((err: unknown) => live && setError(explain(err, t, t('common.loadFailed'))))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const started = topics?.reduce((n, c) => n + c.started, 0) ?? 0
  const total = topics?.reduce((n, c) => n + c.total, 0) ?? 0
  const due = topics?.reduce((n, c) => n + c.due, 0) ?? 0

  return (
    <div className="stack gap-4 toeic-words">
      <div>
        <Link className="blog-back" to="/vocabulary">
          ← {t('vocab.title')}
        </Link>
        <h1 style={{ margin: '4px 0 2px' }}>{t('toeicWords.title')}</h1>
        <div className="card-meta">{t('toeicWords.intro', total || 600, setSize)}</div>
      </div>
      {error && !topics && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {!topics && !error && <Loading />}
      {topics && (
        <>
          <div className="row gap-2 wrap" data-testid="toeic-words-summary">
            <span className="tag tag-accent">{t('toeicWords.started', started, total)}</span>
            {due > 0 && (
              <Link className="tag tag-neutral" to="/vocabulary/practice">
                {t('toeicWords.due', due)}
              </Link>
            )}
          </div>
          <ul className="toeic-topics" aria-label={t('toeicWords.topics')}>
            {topics.map((c) => {
              const pct = topicProgress(c)
              const state = topicState(c)
              return (
                <li key={c.topic}>
                  <Link
                    className="card elev-sm toeic-topic"
                    to={`/vocabulary/toeic/${c.topic}`}
                    data-testid={`toeic-topic-${c.topic}`}
                    data-state={state}
                  >
                    <span className="toeic-topic-mark" aria-hidden="true">
                      {TOEIC_TOPIC_MARK[c.topic] ?? '📘'}
                    </span>
                    <strong>{t(`toeicWords.topic.${c.topic}`)}</strong>
                    <span className="card-meta">
                      {state === 'done' ? t('toeicWords.allStarted') : t('toeicWords.progress', c.started, c.total)}
                    </span>
                    <span
                      className="progress-track"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      aria-label={t('toeicWords.progress', c.started, c.total)}
                    >
                      <span className="progress-fill" style={{ width: `${pct}%` }} />
                    </span>
                    {c.known > 0 && <span className="card-meta">{t('toeicWords.knownCount', c.known)}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
