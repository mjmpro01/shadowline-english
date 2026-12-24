import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { KnightNote } from '../components/Art'
import { Celebrate } from '../components/Celebrate'
import { Loading } from '../components/LoadState'
import { QuestionBody } from '../components/QuestionBody'
import { useI18n } from '../i18n'
import { explain } from '../lib/errors'
import { canListen, useListener } from '../lib/listen'
import { choiceRight, reviewQuiz, sayRight, spellRight, type ReviewQuestion } from '../lib/mistakeQuiz'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { repository, type Mistake, type MistakeKind, type MistakeReview, type MistakeReviewDone } from '../repository'
import '../styles/path.css'

/** How long an answer's verdict shows before the next question. */
const FEEDBACK_MS = 1400

type Tab = 'review' | 'list'

/**
 * Ôn lỗi sai: the learner's own mistakes, from every part of the app, asked
 * again — each the way it was got wrong — until each is answered right three
 * times, days apart.
 */
export function ReviewScreen() {
  const { t } = useI18n()
  const [tab, setTab] = useState<Tab>('review')
  return (
    <div className="stack gap-4 review" data-testid="review">
      <div className="stack gap-1">
        <h1 style={{ margin: 0 }}>{t('review.title')}</h1>
        <div className="card-meta">{t('review.intro')}</div>
      </div>
      <div className="board-tabs" role="tablist" style={{ alignSelf: 'flex-start' }} aria-label={t('review.title')}>
        <button type="button" className="board-tab" role="tab" aria-selected={tab === 'review'} onClick={() => setTab('review')}>
          {t('review.tabReview')}
        </button>
        <button type="button" className="board-tab" role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>
          {t('review.tabList')}
        </button>
      </div>
      {tab === 'review' ? <Review /> : <MistakeList />}
    </div>
  )
}

function Review() {
  const { t } = useI18n()
  const [data, setData] = useState<MistakeReview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [feedback, setFeedback] = useState<{ right: boolean; answer: string } | null>(null)
  const [done, setDone] = useState<MistakeReviewDone | null>(null)
  const [cheer, setCheer] = useState(false)
  const results = useRef<{ id: number; right: boolean }[]>([])
  const sending = useRef(false)

  const load = () => {
    setData(null)
    setStarted(false)
    setIndex(0)
    setDone(null)
    results.current = []
    sending.current = false
    repository
      .mistakeReview()
      .then(setData)
      .catch((err) => setError(explain(err, t, t('common.loadFailed'))))
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [])
  useEffect(() => () => stopSpeaking(), [])

  const quiz = useMemo(() => (data ? reviewQuiz(data.items, { extras: data.extras, mic: canListen() }) : []), [data])

  if (error && !data) return <div className="card-meta" role="alert">{error}</div>
  if (!data) return <Loading />

  if (quiz.length === 0) {
    return (
      <section className="card elev-sm stack gap-3" data-testid="review-empty">
        <KnightNote mood="done">
          <strong>{t('review.none')}</strong>
          <span className="card-meta">{data.open > 0 ? t('review.later', data.open) : t('review.noneHow')}</span>
        </KnightNote>
        <Link to="/dashboard" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
          {t('path.backHome')}
        </Link>
      </section>
    )
  }

  const finish = async () => {
    if (sending.current) return
    sending.current = true
    try {
      const got = await repository.finishMistakeReview(results.current)
      setDone(got)
      if (got.right > 0) setCheer(true)
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    }
  }

  const answered = (right: boolean, answer: string) => {
    const q = quiz[index]
    results.current.push({ id: q.mistake.id, right })
    setFeedback({ right, answer })
    window.setTimeout(() => {
      setFeedback(null)
      if (index + 1 < quiz.length) setIndex(index + 1)
      else {
        setIndex(quiz.length)
        void finish()
      }
    }, FEEDBACK_MS)
  }

  if (done) {
    return (
      <section className="card elev-sm stack gap-3" data-testid="review-done">
        {cheer && <Celebrate message={t('review.cheer')} onDone={() => setCheer(false)} />}
        <KnightNote mood={done.learned > 0 ? 'done' : 'search'}>
          <strong>{t('review.doneRight', done.right, done.total)}</strong>
          {done.learned > 0 && <span>{t('review.doneLearned', done.learned)}</span>}
          {done.first && <span className="tag tag-accent">{t('review.points', 5)}</span>}
          <span className="card-meta">{done.due > 0 ? t('review.moreDue', done.due) : t('review.comeBack')}</span>
        </KnightNote>
        <div className="row gap-2 wrap">
          {done.due > 0 && (
            <button type="button" className="btn btn-primary" onClick={load}>
              {t('review.again')}
            </button>
          )}
          <Link to="/dashboard" className="btn btn-secondary">
            {t('path.backHome')}
          </Link>
        </div>
        {error && <div className="card-meta" role="alert">{error}</div>}
      </section>
    )
  }

  if (!started) {
    const kinds = countKinds(quiz)
    return (
      <section className="card elev-sm stack gap-3" data-testid="review-intro">
        <KnightNote mood="search">
          <strong>{t('review.today', data.due)}</strong>
          <span className="card-meta">{t('review.howItWorks')}</span>
        </KnightNote>
        <ul className="review-kinds">
          {(['meaning', 'line', 'spell', 'say', 'bank'] as const).map(
            (k) =>
              kinds[k] > 0 && (
                <li key={k}>
                  <span className="tag tag-neutral">{t(`review.kind.${k}`)}</span> {kinds[k]}
                </li>
              ),
          )}
        </ul>
        <div className="card-meta">
          {t('review.open', data.open)} · {t('review.learnedWeek', data.learnedWeek)}
        </div>
        <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => setStarted(true)}>
          {t('review.start', quiz.length)}
        </button>
      </section>
    )
  }

  if (index >= quiz.length) return <Loading />
  const q = quiz[index]
  return (
    <section className="card elev-sm daily-quiz stack gap-3" data-testid="review-question" data-kind={q.kind === 'choice' ? q.q.kind : q.kind}>
      <div className="row gap-2" style={{ justifyContent: 'space-between' }}>
        <span className="card-kicker">{t('path.quizOf', index + 1, quiz.length)}</span>
        <span className="tag tag-neutral">{t(`review.from.${q.mistake.source}`)}</span>
      </div>
      <div className="review-progress" aria-hidden="true">
        <span style={{ width: `${Math.round((index / quiz.length) * 100)}%` }} />
      </div>
      <Question key={index} q={q} busy={feedback !== null} onAnswer={answered} />
      {feedback && (
        <div className="stack gap-1">
          <p className="daily-feedback" role="status" data-right={feedback.right ? '' : undefined}>
            {feedback.right ? t('daily.right') : t('daily.wrong', feedback.answer)}
          </p>
          <Detail m={q.mistake} />
        </div>
      )}
    </section>
  )
}

function countKinds(quiz: ReviewQuestion[]): Record<MistakeKind, number> {
  const out = { meaning: 0, line: 0, spell: 0, say: 0, bank: 0 }
  for (const q of quiz) out[q.mistake.kind]++
  return out
}

/** One question, in the way its mistake asks for. */
function Question({ q, busy, onAnswer }: { q: ReviewQuestion; busy: boolean; onAnswer: (right: boolean, answer: string) => void }) {
  const { t } = useI18n()
  if (q.kind === 'choice') {
    return (
      <QuestionBody
        q={q.q}
        busy={busy}
        ask={q.q.line ? t('review.ask.line') : undefined}
        onAnswer={(given) => onAnswer(choiceRight(q.q, given), q.q.line ? q.mistake.item : q.q.answer)}
      />
    )
  }
  if (q.kind === 'spell') return <Spell word={q.word} busy={busy} onAnswer={onAnswer} />
  return <Say word={q.word} busy={busy} onAnswer={onAnswer} />
}

/** A word heard, and written down. */
function Spell({ word, busy, onAnswer }: { word: string; busy: boolean; onAnswer: (right: boolean, answer: string) => void }) {
  const { t } = useI18n()
  const [typed, setTyped] = useState('')
  const sent = useRef(false)
  const hear = (slow = false) => canSpeak() && speak(slow ? word.split('').join(' ') : word)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void hear(), [word])
  const send = () => {
    if (sent.current || busy || typed.trim() === '') return
    sent.current = true
    onAnswer(spellRight(typed, word), word)
  }
  return (
    <form
      className="stack gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <p className="duel-ask">{t('review.ask.spell')}</p>
      <div className="row gap-2 wrap">
        <button type="button" className="btn btn-secondary" onClick={() => hear()}>
          🔊 {t('arena.ask.hearAgain')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => hear(true)}>
          {t('review.spellOut')}
        </button>
      </div>
      <label className="stack gap-1">
        <span className="visually-hidden">{t('review.typeHere')}</span>
        <input
          className="input"
          autoFocus
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          disabled={busy}
          placeholder={t('review.typeHere')}
          aria-label={t('review.typeHere')}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={busy || typed.trim() === ''}>
        {t('review.check')}
      </button>
    </form>
  )
}

/** A word to say aloud: heard, it counts. */
function Say({ word, busy, onAnswer }: { word: string; busy: boolean; onAnswer: (right: boolean, answer: string) => void }) {
  const { t } = useI18n()
  const listener = useListener()
  const [tries, setTries] = useState(0)
  const sent = useRef(false)
  const say = async () => {
    if (sent.current || busy) return
    stopSpeaking()
    const said = await listener.listen()
    if (sayRight(said, word)) {
      sent.current = true
      onAnswer(true, word)
    } else if (tries >= 1) {
      sent.current = true
      onAnswer(false, word)
    } else setTries(tries + 1)
  }
  return (
    <div className="stack gap-2">
      <p className="duel-ask">{t('review.ask.say')}</p>
      <p className="duel-word">{word}</p>
      <div className="row gap-2 wrap">
        <button type="button" className="btn btn-secondary" onClick={() => canSpeak() && speak(word)}>
          🔊 {t('review.hear')}
        </button>
        <button type="button" className="btn btn-primary" disabled={busy || listener.listening} onClick={() => void say()}>
          🎤 {listener.listening ? t('review.listening') : t('review.sayIt')}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => {
            if (sent.current) return
            sent.current = true
            onAnswer(false, word)
          }}
        >
          {t('review.cantSay')}
        </button>
      </div>
      {tries > 0 && !listener.listening && (
        <p className="card-meta" role="status">
          {listener.said ? t('review.heardInstead', listener.said) : t('review.heardNothing')}
        </p>
      )}
    </div>
  )
}

/** What a mistake is: its meaning, how it sounds, an example. */
function Detail({ m }: { m: Mistake }) {
  const d = m.detail
  return (
    <div className="review-detail card-meta">
      {m.kind === 'bank' ? (
        <>
          <strong>{d.prompt?.replace('___', d.answer ?? '___')}</strong>
          {d.explain && <div className="review-example">{d.explain}</div>}
        </>
      ) : m.kind === 'line' ? (
        <>
          <strong>{m.item}</strong>
          {d.vi && <span> — {d.vi}</span>}
        </>
      ) : (
        <>
          <strong>{m.item}</strong>
          {d.ipa && <span className="mono"> /{d.ipa}/</span>}
          {d.meaningVi && <span> — {d.meaningVi}</span>}
          {d.example && <div className="review-example">“{d.example}”{d.exampleVi && <span> · {d.exampleVi}</span>}</div>}
        </>
      )}
    </div>
  )
}

/** Sổ lỗi sai: every mistake kept, those still to learn first. */
function MistakeList() {
  const { t } = useI18n()
  const [items, setItems] = useState<Mistake[] | null>(null)
  const [more, setMore] = useState(false)
  const [page, setPage] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    repository
      .mistakes(page)
      .then((got) => {
        if (!alive) return
        setItems((prev) => (page === 0 ? got.items : [...(prev ?? []), ...got.items]))
        setMore(got.more)
      })
      .catch((err) => alive && setError(explain(err, t, t('common.loadFailed'))))
    return () => {
      alive = false
    }
  }, [page, t])

  if (error && !items) return <div className="card-meta" role="alert">{error}</div>
  if (!items) return <Loading />
  if (items.length === 0) {
    return (
      <KnightNote mood="sleep">
        <span>{t('review.listEmpty')}</span>
      </KnightNote>
    )
  }

  const dismiss = async (id: number) => {
    try {
      await repository.dismissMistake(id)
      setItems((list) => (list ?? []).map((m) => (m.id === id ? { ...m, resolvedAt: new Date().toISOString() } : m)))
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    }
  }

  return (
    <section className="stack gap-2">
      <ul className="review-list">
        {items.map((m) => (
          <li key={m.id} className="card elev-sm review-item" data-learned={m.resolvedAt ? '' : undefined} aria-label={m.item}>
            <div className="stack" style={{ gap: 2, minWidth: 0 }}>
              <div className="row gap-2 wrap">
                <span className="tag tag-neutral">{t(`review.kind.${m.kind}`)}</span>
                <span className="card-meta">{t(`review.from.${m.source}`)}</span>
                {m.misses > 1 && <span className="card-meta">{t('review.misses', m.misses)}</span>}
              </div>
              <Detail m={m} />
            </div>
            {m.resolvedAt ? (
              <span className="tag tag-accent">{t('review.learned')}</span>
            ) : (
              <div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                <span className="review-streak" aria-label={t('review.streak', m.streak)}>
                  {[0, 1, 2].map((i) => (
                    <i key={i} data-on={i < m.streak ? '' : undefined} />
                  ))}
                </span>
                <button type="button" className="btn btn-ghost" onClick={() => void dismiss(m.id)}>
                  {t('review.dismiss')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {more && (
        <button type="button" className="btn btn-secondary" style={{ alignSelf: 'center' }} onClick={() => setPage(page + 1)}>
          {t('review.more')}
        </button>
      )}
      {error && <div className="card-meta" role="alert">{error}</div>}
    </section>
  )
}
