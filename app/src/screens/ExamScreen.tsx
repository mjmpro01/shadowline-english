import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Celebrate } from '../components/Celebrate'
import { Loading } from '../components/LoadState'
import { Knight } from '../components/PathParts'
import { useText } from '../lib/pathText'
import { QuestionBody } from '../components/QuestionBody'
import { useI18n } from '../i18n'
import type { QuizQuestion } from '../lib/dailyQuiz'
import { explain } from '../lib/errors'
import { EXAM_PASS, examQuiz, percentRight, wrongAnswer } from '../lib/path'
import { repository, type PathExam, type WrongAnswer } from '../repository'
import '../styles/arena.css'
import '../styles/path.css'

const FEEDBACK_MS = 900
/** How long a wrong grammar question's explanation stays up. */
const EXPLAIN_MS = 3600

/**
 * A stage's exam: twenty questions over every lesson of the stage. 80% passes
 * and opens the next stage; taken before reaching a stage, it tests out of it.
 */
export function ExamScreen() {
  const { stage = '' } = useParams()
  return <Exam key={stage} stage={stage} />
}

function Exam({ stage }: { stage: string }) {
  const { t } = useI18n()
  const text = useText()
  const navigate = useNavigate()
  const [exam, setExam] = useState<PathExam | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [quiz, setQuiz] = useState<QuizQuestion[]>([])
  const [started, setStarted] = useState(false)
  const [index, setIndex] = useState(0)
  const [right, setRight] = useState(0)
  const [feedback, setFeedback] = useState<{ right: boolean; answer: string; explain?: string } | null>(null)
  // The questions got wrong, for the review (Ôn lỗi sai).
  const missed = useRef<WrongAnswer[]>([])
  const [missedCount, setMissedCount] = useState(0)
  const [result, setResult] = useState<{ score: number; passed: boolean; first: boolean; next: string } | null>(null)
  const sending = useRef(false)
  const [cheer, setCheer] = useState(false)

  useEffect(() => {
    let alive = true
    repository
      .pathExam(stage)
      .then((e) => {
        if (!alive) return
        setExam(e)
        setQuiz(examQuiz(e))
      })
      .catch((err) => alive && setError(explain(err, t, t('path.loadFailed'))))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage])

  if (error && !exam) {
    return (
      <div className="stack gap-3">
        <div className="card-meta" role="alert">
          {error}
        </div>
        <Link to="/path" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
          {t('path.toMap')}
        </Link>
      </div>
    )
  }
  if (!exam) return <Loading />

  const send = async (score: number) => {
    if (sending.current) return
    sending.current = true
    try {
      setMissedCount(missed.current.length)
      const got = await repository.finishPathExam(stage, score, missed.current)
      setResult({ score, ...got })
      if (got.passed) setCheer(true)
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    }
  }

  const answer = (q: QuizQuestion, chosen: string) => {
    const ok = chosen === q.answer
    const total = right + (ok ? 1 : 0)
    if (ok) setRight(total)
    else missed.current.push(wrongAnswer(q))
    // A wrong grammar question shows why, and stays up long enough to read it.
    const why = ok ? undefined : q.explain
    setFeedback({ right: ok, answer: q.answer, explain: why })
    window.setTimeout(
      () => {
        setFeedback(null)
        if (index + 1 < quiz.length) setIndex(index + 1)
        else {
          setIndex(quiz.length)
          void send(percentRight(total, quiz.length))
        }
      },
      why ? EXPLAIN_MS : FEEDBACK_MS,
    )
  }

  const again = () => {
    sending.current = false
    missed.current = []
    setResult(null)
    setRight(0)
    setIndex(0)
    setQuiz(examQuiz(exam))
  }

  return (
    <div className="stack gap-4 path-lesson" data-testid="exam">
      <div className="stack gap-1">
        <Link to="/path" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}>
          ← {t('path.toMap')}
        </Link>
        <h1 style={{ margin: 0 }}>{t('path.exam.title', text(exam.title))}</h1>
        <div className="card-meta">{t('path.exam.intro', quiz.length, EXAM_PASS)}</div>
      </div>

      {!started ? (
        <section className="card elev-sm stack gap-2">
          {exam.passed && <span className="tag tag-good">{t('path.exam.alreadyPassed')}</span>}
          {exam.best > 0 && <span className="card-meta">{t('path.exam.best', exam.best)}</span>}
          <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => setStarted(true)}>
            {t('path.exam.start')}
          </button>
        </section>
      ) : index < quiz.length ? (
        <section className="card elev-sm daily-quiz">
          <div className="card-kicker">{t('path.quizOf', index + 1, quiz.length)}</div>
          <QuestionBody key={index} q={quiz[index]} busy={feedback !== null} onAnswer={(a) => answer(quiz[index], a)} />
          {feedback && (
            <p className="daily-feedback" role="status" data-right={feedback.right ? '' : undefined}>
              {feedback.right ? t('daily.right') : t('daily.wrong', feedback.answer)}
            </p>
          )}
          {feedback?.explain && (
            <p className="path-explain" data-testid="path-explain">
              {feedback.explain}
            </p>
          )}
        </section>
      ) : (
        <section className="card elev-sm stack gap-2 path-done" data-testid="exam-done" data-passed={result?.passed || undefined}>
          {!result ? (
            <Loading />
          ) : result.passed ? (
            <>
              {cheer && <Celebrate message={t('path.exam.passed')} onDone={() => setCheer(false)} />}
              <Knight pose="trophy" size={160} />
              <strong>{t('path.exam.passed')}</strong>
              <span>{t('path.done.score', result.score)}</span>
              {missedCount > 0 && (
                <Link to="/review" className="card-meta" data-testid="to-review">
                  {t('path.done.mistakes')}
                </Link>
              )}
              {result.first && <span className="tag tag-accent">{t('path.done.points', 20)}</span>}
              <div className="row gap-2 wrap">
                <button type="button" className="btn btn-primary" onClick={() => navigate('/dashboard')}>
                  {result.next ? t('path.exam.toNext') : t('path.backHome')}
                </button>
                <Link to="/path" className="btn btn-ghost">
                  {t('path.toMap')}
                </Link>
              </div>
            </>
          ) : (
            <>
              <Knight pose="retry" size={150} />
              <strong>{t('path.exam.failed', EXAM_PASS)}</strong>
              <span>{t('path.done.score', result.score)}</span>
              {missedCount > 0 && (
                <Link to="/review" className="card-meta" data-testid="to-review">
                  {t('path.done.mistakes')}
                </Link>
              )}
              <div className="row gap-2 wrap">
                <button type="button" className="btn btn-primary" onClick={again}>
                  {t('path.done.retry')}
                </button>
                <Link to="/path" className="btn btn-ghost">
                  {t('path.toMap')}
                </Link>
              </div>
            </>
          )}
          {error && (
            <div className="card-meta" role="alert">
              {error}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
