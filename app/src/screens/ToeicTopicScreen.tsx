import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loading } from '../components/LoadState'
import { Say } from '../components/WordCard'
import { WordStudy, type StudyDone } from '../components/WordStudy'
import { useT } from '../i18n'
import { explain } from '../lib/errors'
import { STATUS_TAG, statusCounts, TOEIC_TOPIC_MARK } from '../lib/toeicWords'
import { repository, TOEIC_TOPICS, type BankWord, type ToeicTopic, type ToeicTopicWords } from '../repository'
import { useApp } from '../store/context'

type Stage = 'list' | 'study' | 'done'

/**
 * One TOEIC topic: its words with where the learner is with each, and the next
 * set of new ones to learn — cards, then a quiz, then into the notebook.
 */
export function ToeicTopicScreen() {
  const t = useT()
  const navigate = useNavigate()
  const { topic = '' } = useParams()
  const { refreshVocab } = useApp()
  const [data, setData] = useState<ToeicTopicWords | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>('list')
  const [set, setSet] = useState<BankWord[]>([])
  const [studied, setStudied] = useState<StudyDone | null>(null)
  const [finish, setFinish] = useState<{ first: boolean } | null>(null)
  const finishing = useRef(false)

  const load = useCallback(async () => {
    try {
      setData(await repository.toeicTopic(topic))
      setError(null)
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic])

  useEffect(() => {
    // Every setState inside load() runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  const known = (TOEIC_TOPICS as readonly string[]).includes(topic)
  const name = known ? t(`toeicWords.topic.${topic as ToeicTopic}`) : topic
  const header = (
    <div>
      <Link className="blog-back" to="/vocabulary/toeic">
        ← {t('toeicWords.title')}
      </Link>
      <h1 style={{ margin: '4px 0 2px' }}>
        <span aria-hidden="true">{TOEIC_TOPIC_MARK[topic as ToeicTopic] ?? '📘'} </span>
        {name}
      </h1>
    </div>
  )

  if (error && !data) {
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card-meta" role="alert">
          {error}
        </div>
      </div>
    )
  }
  if (!data) return <Loading />

  const start = () => {
    setSet(data.next)
    setStudied(null)
    setFinish(null)
    finishing.current = false
    setStage('study')
    window.scrollTo({ top: 0 })
  }

  const done = (got: StudyDone) => {
    setStudied(got)
    setStage('done')
    window.scrollTo({ top: 0 })
    if (finishing.current) return
    finishing.current = true
    repository
      .finishToeicWords(topic, got.results)
      // The topic again first, so "next set" offers the following words.
      .then(async (res) => {
        await load()
        setFinish(res)
        void refreshVocab()
      })
      .catch((err: unknown) => setError(explain(err, t, t('common.loadFailed'))))
  }

  if (stage === 'study' && set.length > 0) {
    return (
      <div className="stack gap-4 daily">
        {header}
        <WordStudy words={set} extras={data.extras} onDone={done} />
      </div>
    )
  }

  if (stage === 'done') {
    const asked = studied?.quiz.length ?? 0
    const right = studied?.quiz.filter((q) => studied.answers[q.word]).length ?? 0
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card elev-sm daily-done stack gap-2" data-testid="toeic-set-done">
          <span className="daily-done-mark" aria-hidden="true">
            🎉
          </span>
          <strong>{t('toeicWords.setDone', set.length)}</strong>
          {asked > 0 && <span>{t('daily.score', right, asked)}</span>}
          {finish?.first && <span className="tag tag-accent">{t('daily.points', 5)}</span>}
          <span className="card-meta">{right < asked ? t('daily.wrongDue') : t('daily.inVocab')}</span>
          {error && (
            <span className="card-meta" role="alert">
              {error}
            </span>
          )}
          <div className="row gap-2 wrap">
            {data.next.length > 0 && finish && (
              <button type="button" className="btn btn-primary" onClick={start} data-testid="toeic-next-set">
                {t('toeicWords.nextSet', data.next.length)}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/vocabulary/practice')}>
              {t('daily.review')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setStage('list')}>
              {t('toeicWords.backToList')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const counts = statusCounts(data.words)
  return (
    <div className="stack gap-4 daily">
      {header}
      <div className="card elev-sm stack gap-2" data-testid="toeic-topic-summary">
        <span>{t('toeicWords.progress', data.started, data.total)}</span>
        <div className="row gap-2 wrap">
          <span className="tag tag-outline">{t('toeicWords.status.new')}: {counts.new}</span>
          <span className="tag tag-neutral">{t('toeicWords.status.learning')}: {counts.learning}</span>
          <span className="tag tag-good">{t('toeicWords.status.known')}: {counts.known}</span>
        </div>
        <div className="row gap-2 wrap">
          {data.next.length > 0 ? (
            <button type="button" className="btn btn-primary" onClick={start} data-testid="toeic-start">
              {data.started === 0 ? t('toeicWords.startFirst', data.next.length) : t('toeicWords.nextSet', data.next.length)}
            </button>
          ) : (
            <span className="card-meta">{t('toeicWords.allStarted')}</span>
          )}
          {data.started > 0 && (
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/vocabulary/practice')}>
              {data.due > 0 ? t('toeicWords.reviewDue', data.due) : t('daily.review')}
            </button>
          )}
        </div>
      </div>
      <ul className="daily-list" aria-label={t('toeicWords.wordList', name)} data-testid="toeic-word-list">
        {data.words.map((w) => (
          <li key={w.word} className="card elev-sm" data-status={w.status}>
            <span className="daily-list-word">{w.word}</span>
            {w.ipa && <span className="card-meta">/{w.ipa}/</span>}
            <Say text={w.word} label={t('daily.sayWord', w.word)} />
            <span className="card-meta toeic-word-meaning">{w.meaningVi}</span>
            <span className={`tag ${STATUS_TAG[w.status]}`}>{t(`toeicWords.status.${w.status}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
