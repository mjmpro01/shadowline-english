import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DailyPractice } from '../components/DailyPractice'
import { DailyWordsPrefs } from '../components/DailyWordsPrefs'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { QuestionBody } from '../components/QuestionBody'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { buildQuiz, type QuizQuestion } from '../lib/dailyQuiz'
import { explain } from '../lib/errors'
import { canPlaySentence, playSentence } from '../lib/sentenceAudio'
import { canSpeak, speak } from '../lib/speak'
import { repository, type BankWord, type DailyResult, type DailyWords } from '../repository'
import { useApp } from '../store/context'

type Stage = 'setup' | 'learn' | 'quiz' | 'done'

/** How long a quiz answer stays on screen before the next question. */
const FEEDBACK_MS = 1100

/** 🔊 for an example sentence: the server's recording when there is one. */
function SaySentence({ text, clipId, label }: { text: string; clipId?: string | null; label: string }) {
  if (!canPlaySentence(clipId)) return null
  return (
    <button
      type="button"
      className="daily-say"
      aria-label={label}
      data-voice={clipId ? 'server' : 'browser'}
      onClick={() => void playSentence(text, clipId)}
    >
      🔊
    </button>
  )
}

function Say({ text, label }: { text: string; label: string }) {
  if (!canSpeak()) return null
  return (
    <button type="button" className="daily-say" aria-label={label} onClick={() => speak(text)}>
      🔊
    </button>
  )
}

/**
 * "Từ mới hôm nay": the day's new words from the word bank, one card each,
 * then a short quiz; at the end the words go into the learner's vocabulary,
 * the ones answered wrong due for review today.
 */
export function DailyWordsScreen() {
  const t = useT()
  const navigate = useNavigate()
  const { refreshVocab } = useApp()
  const [day, setDay] = useState<DailyWords | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<Stage>('learn')
  const [editing, setEditing] = useState(false)
  const [index, setIndex] = useState(0)
  const [known, setKnown] = useState<Set<string>>(new Set())
  const [quiz, setQuiz] = useState<QuizQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, boolean>>({})
  const [feedback, setFeedback] = useState<{ right: boolean; answer: string } | null>(null)
  const [finish, setFinish] = useState<{ first: boolean } | null>(null)
  const finishing = useRef(false)

  const load = useCallback(async () => {
    try {
      const next = await repository.dailyWords()
      setDay(next)
      setStage(next.chosen ? 'learn' : 'setup')
      setIndex(0)
      setError(null)
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // Every setState inside load() runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  const startQuiz = () => {
    if (!day) return
    const questions = buildQuiz(day, known)
    setQuiz(questions)
    setIndex(0)
    setStage(questions.length > 0 ? 'quiz' : 'done')
  }

  const answer = (q: QuizQuestion, chosen: string) => {
    const right = chosen === q.answer
    setAnswers((a) => ({ ...a, [q.word]: right }))
    setFeedback({ right, answer: q.answer })
    window.setTimeout(() => {
      setFeedback(null)
      if (index + 1 < quiz.length) setIndex(index + 1)
      else setStage('done')
    }, FEEDBACK_MS)
  }

  // Each new step starts at the top, the card or question in view.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [stage])

  // Once, on reaching the end: the words go into the vocabulary.
  useEffect(() => {
    if (stage !== 'done' || !day || finishing.current || day.finished) return
    finishing.current = true
    const results: DailyResult[] = day.words.map((w) => ({
      word: w.word,
      known: known.has(w.word),
      right: known.has(w.word) || answers[w.word] === true,
    }))
    repository
      .finishDailyWords(results)
      .then((done) => {
        setFinish(done)
        void refreshVocab()
      })
      .catch((err: unknown) => setError(explain(err, t, t('common.loadFailed'))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage])

  const header = (
    <div className="row between wrap gap-2">
      <div>
        <Link className="blog-back" to="/vocabulary">
          ← {t('vocab.title')}
        </Link>
        <h1 style={{ margin: '4px 0 2px' }}>{t('daily.title')}</h1>
        <div className="card-meta">{t('daily.intro')}</div>
      </div>
      {day?.chosen && stage !== 'setup' && (
        <button type="button" className="btn btn-ghost" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
          <Icon name="settings" size={15} />
          {t('daily.settings')}
        </button>
      )}
    </div>
  )

  if (error && !day) {
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card-meta" role="alert">
          {error}
        </div>
      </div>
    )
  }
  if (!day) return <Loading />

  const settings = editing && (
    <div className="card elev-sm">
      <p className="card-meta" style={{ marginTop: 0 }}>
        {t('daily.fromTomorrow')}
      </p>
      <DailyWordsPrefs
        initial={day}
        onSaved={(prefs) => {
          setDay({ ...day, ...prefs })
          setEditing(false)
        }}
      />
    </div>
  )

  if (stage === 'setup') {
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card elev-sm">
          <DailyWordsPrefs initial={day} submitLabel={t('daily.start')} onSaved={() => void load()} />
        </div>
      </div>
    )
  }

  if (day.words.length === 0) {
    return (
      <div className="stack gap-4 daily">
        {header}
        {settings}
        <div className="card elev-sm daily-empty">{t('daily.allDone')}</div>
      </div>
    )
  }

  if (day.finished && stage === 'learn' && !finish) {
    return (
      <div className="stack gap-4 daily">
        {header}
        {settings}
        <div className="card elev-sm stack gap-2">
          <strong>{t('daily.finishedToday', day.words.length)}</strong>
          <span className="card-meta">{t('daily.seeYouTomorrow')}</span>
        </div>
        <DailyPractice words={day.words} />
        <ul className="daily-list">
          {day.words.map((w) => (
            <li key={w.word} className="card elev-sm">
              <span className="daily-list-word">{w.word}</span>
              <Say text={w.word} label={t('daily.sayWord', w.word)} />
              <span className="card-meta">{w.meaningVi}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => navigate('/vocabulary/practice')}>
          {t('daily.review')}
        </button>
      </div>
    )
  }

  if (stage === 'learn') {
    const w = day.words[index]
    const last = index === day.words.length - 1
    return (
      <div className="stack gap-4 daily">
        {header}
        {settings}
        <WordCard
          w={w}
          position={t('daily.position', index + 1, day.words.length)}
          known={known.has(w.word)}
          onKnown={() =>
            setKnown((k) => {
              const next = new Set(k)
              if (next.has(w.word)) next.delete(w.word)
              else next.add(w.word)
              return next
            })
          }
        />
        <div className="row gap-2 wrap">
          {index > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setIndex(index - 1)}>
              {t('daily.back')}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => (last ? startQuiz() : setIndex(index + 1))}>
            {last ? t('daily.toQuiz') : t('daily.next')}
          </button>
        </div>
      </div>
    )
  }

  if (stage === 'quiz') {
    const q = quiz[index]
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card elev-sm daily-quiz">
          <div className="card-kicker">{t('daily.quizPosition', index + 1, quiz.length)}</div>
          <QuestionBody key={index} q={q} busy={feedback !== null} onAnswer={(a) => answer(q, a)} />
          {feedback && (
            <p className="daily-feedback" role="status" data-right={feedback.right ? '' : undefined}>
              {feedback.right ? t('daily.right') : t('daily.wrong', feedback.answer)}
            </p>
          )}
        </div>
      </div>
    )
  }

  // Done.
  const asked = quiz.length
  const right = quiz.filter((q) => answers[q.word]).length
  return (
    <div className="stack gap-4 daily">
      {header}
      <div className="card elev-sm daily-done stack gap-2" data-testid="daily-done">
        <span className="daily-done-mark" aria-hidden="true">
          🎉
        </span>
        <strong>{t('daily.doneTitle', day.words.length)}</strong>
        {asked > 0 && <span>{t('daily.score', right, asked)}</span>}
        {finish?.first && <span className="tag tag-accent">{t('daily.points', 5)}</span>}
        <span className="card-meta">{right < asked ? t('daily.wrongDue') : t('daily.inVocab')}</span>
        {error && (
          <span className="card-meta" role="alert">
            {error}
          </span>
        )}
        <div className="row gap-2 wrap">
          <button type="button" className="btn btn-primary" onClick={() => navigate('/vocabulary/practice')}>
            {t('daily.review')}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/dashboard')}>
            {t('daily.home')}
          </button>
        </div>
      </div>
      {finish && <DailyPractice words={day.words} />}
    </div>
  )
}

function WordCard({ w, position, known, onKnown }: { w: BankWord; position: string; known: boolean; onKnown: () => void }) {
  const t = useT()
  const pos = useMemo(() => t(`daily.pos.${w.pos}` as MessageKey), [t, w.pos])
  return (
    <section className="card elev-sm daily-card" data-testid="daily-card" data-known={known ? '' : undefined} aria-label={w.word}>
      <div className="row between">
        <span className="card-kicker">{position}</span>
        <span className="tag tag-outline">{w.level}</span>
      </div>
      <div className="daily-headword">
        <h2 className="daily-word" lang="en">
          {w.word}
        </h2>
        <Say text={w.word} label={t('daily.sayWord', w.word)} />
      </div>
      <div className="card-meta daily-meta">
        {w.ipa && <span className="mono">/{w.ipa}/</span>}
        <span>{pos}</span>
      </div>
      <p className="daily-meaning">{w.meaningVi}</p>
      <div className="daily-example">
        <p lang="en">
          {w.example} <SaySentence text={w.example} clipId={w.clipId} label={t('daily.sayExample')} />
        </p>
        <p className="card-meta">{w.exampleVi}</p>
      </div>
      <button type="button" className="btn btn-ghost daily-known" aria-pressed={known} onClick={onKnown}>
        {known ? `✓ ${t('daily.knownOn')}` : t('daily.known')}
      </button>
    </section>
  )
}
