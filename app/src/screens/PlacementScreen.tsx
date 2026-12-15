import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loading } from '../components/LoadState'
import { Knight, StageBadge } from '../components/PathParts'
import { QuestionBody } from '../components/QuestionBody'
import { useI18n } from '../i18n'
import type { QuizQuestion } from '../lib/dailyQuiz'
import { explain } from '../lib/errors'
import { PLACE_BLOCK, percentRight, placementBlock, placementGoesOn } from '../lib/path'
import { useText } from '../lib/pathText'
import { repository, type Placement } from '../repository'
import '../styles/arena.css'
import '../styles/path.css'

const FEEDBACK_MS = 800

type Phase = 'intro' | 'quiz' | 'result'

/**
 * The placement test: four questions a stage, Zero first, stopping at the
 * first stage answered below the mark — the one to start at. Nothing is
 * scored; the learner confirms the stage, or picks another.
 */
export function PlacementScreen() {
  const { t } = useI18n()
  const text = useText()
  const navigate = useNavigate()
  const [test, setTest] = useState<Placement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('intro')
  const [at, setAt] = useState(0)
  const [block, setBlock] = useState<QuizQuestion[]>([])
  const [index, setIndex] = useState(0)
  const [right, setRight] = useState(0)
  const [scores, setScores] = useState<Record<string, number>>({})
  const [feedback, setFeedback] = useState<{ right: boolean; answer: string } | null>(null)
  const [recommended, setRecommended] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const sent = useRef(false)

  useEffect(() => {
    let alive = true
    repository
      .placement()
      .then((p) => alive && setTest(p))
      .catch((err) => alive && setError(explain(err, t, t('path.loadFailed'))))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error && !test) {
    return (
      <div className="card-meta" role="alert">
        {error}
      </div>
    )
  }
  if (!test) return <Loading />

  const stages = test.stages
  const stage = stages[at]

  const begin = () => {
    setAt(0)
    setBlock(placementBlock(stages[0]))
    setIndex(0)
    setRight(0)
    setScores({})
    setPhase('quiz')
  }

  const startAt = async (id: string) => {
    setBusy(true)
    try {
      await repository.setPathStart(id)
      navigate('/dashboard')
    } catch (err) {
      setError(explain(err, t, t('error.server')))
      setBusy(false)
    }
  }

  const finish = async (all: Record<string, number>) => {
    if (sent.current) return
    sent.current = true
    try {
      const got = await repository.finishPlacement(all)
      setRecommended(got.recommended)
      setPhase('result')
    } catch (err) {
      sent.current = false
      setError(explain(err, t, t('error.server')))
    }
  }

  const answer = (q: QuizQuestion, chosen: string | null) => {
    const ok = chosen === q.answer
    const total = right + (ok ? 1 : 0)
    setRight(total)
    setFeedback({ right: ok, answer: q.answer })
    window.setTimeout(() => {
      setFeedback(null)
      if (index + 1 < block.length) {
        setIndex(index + 1)
        return
      }
      const score = percentRight(total, block.length)
      const all = { ...scores, [stage.id]: score }
      setScores(all)
      if (placementGoesOn(score) && at + 1 < stages.length) {
        setAt(at + 1)
        setBlock(placementBlock(stages[at + 1]))
        setIndex(0)
        setRight(0)
      } else {
        void finish(all)
      }
    }, FEEDBACK_MS)
  }

  const asked = Object.keys(scores).length * PLACE_BLOCK + index + 1
  const most = stages.length * PLACE_BLOCK
  const chosen = stages.find((s) => s.id === recommended)

  return (
    <div className="stack gap-4 path-lesson" data-testid="placement" data-phase={phase}>
      <div className="row between gap-2" style={{ alignItems: 'center' }}>
        <Link to="/dashboard" className="btn btn-ghost btn-sm">
          ← {t('path.backHome')}
        </Link>
      </div>

      {phase === 'intro' && (
        <section className="card elev-sm stack gap-3 place-intro">
          <div className="row gap-3 path-lesson-head">
            <div className="stack gap-2" style={{ flex: 1, minWidth: 0 }}>
              <h1 style={{ margin: 0 }}>{t('path.place.title')}</h1>
              <p className="card-meta" style={{ margin: 0 }}>
                {t('path.place.intro', most)}
              </p>
            </div>
            <Knight pose="hello" size={110} />
          </div>
          <div className="row gap-2 wrap">
            <button type="button" className="btn btn-primary" onClick={begin}>
              {t('path.place.start')}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void startAt(stages[0].id)}>
              {t('path.place.beginner')}
            </button>
          </div>
        </section>
      )}

      {phase === 'quiz' && block[index] && (
        <>
          <div className="stack gap-2">
            <div className="row gap-2" style={{ alignItems: 'center' }}>
              <StageBadge stage={{ ...stage, state: 'open' }} size={40} />
              <strong>{text(stage.title)}</strong>
              <span className="card-meta" style={{ marginLeft: 'auto' }}>
                {t('path.place.progress', asked, most)}
              </span>
            </div>
            <progress className="place-meter" value={asked} max={most} aria-label={t('path.place.progress', asked, most)} />
          </div>
          <section className="card elev-sm daily-quiz" aria-label={t('path.place.title')}>
            <QuestionBody key={`${at}-${index}`} q={block[index]} busy={feedback !== null} onAnswer={(a) => answer(block[index], a)} />
            {feedback ? (
              <p className="daily-feedback" role="status" data-right={feedback.right ? '' : undefined}>
                {feedback.right ? t('daily.right') : t('daily.wrong', feedback.answer)}
              </p>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => answer(block[index], null)}>
                {t('path.place.dontKnow')}
              </button>
            )}
          </section>
        </>
      )}

      {phase === 'quiz' && !block[index] && error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}

      {phase === 'result' && chosen && (
        <section className="card elev-sm stack gap-3 path-done" data-testid="placement-result">
          <Knight pose={stages.indexOf(chosen) <= 1 ? 'cheer' : 'trophy'} size={140} />
          <span className="card-kicker">{t('path.place.resultKicker')}</span>
          <div className="row gap-2" style={{ alignItems: 'center', justifyContent: 'center' }}>
            <StageBadge stage={{ ...chosen, state: 'open' }} size={56} />
            <strong className="place-stage">{t('path.place.result', text(chosen.title))}</strong>
          </div>
          <ul className="place-scores" aria-label={t('path.place.scores')}>
            {stages
              .filter((s) => scores[s.id] !== undefined)
              .map((s) => (
                <li key={s.id} data-passed={placementGoesOn(scores[s.id]) || undefined}>
                  <span>{s.level}</span>
                  <span className="place-bar">
                    <span style={{ width: `${scores[s.id]}%` }} />
                  </span>
                  <span className="mono">{scores[s.id]}%</span>
                </li>
              ))}
          </ul>
          <div className="row gap-2 wrap" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void startAt(chosen.id)}>
              {t('path.place.startHere', chosen.level)}
            </button>
            <Link to="/path?pick=1" className="btn btn-ghost">
              {t('path.place.other')}
            </Link>
          </div>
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
