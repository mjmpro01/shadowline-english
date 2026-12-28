import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { GradeReport } from '../components/GradeReport'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { ApiError } from '../lib/api'
import { explain } from '../lib/errors'
import { heardOf, nextQuestion, pace } from '../lib/speaking'
import { scoreTone } from '../lib/writing'
import { repository, type Speaking } from '../repository'

/** How often to ask whether a recording has been listened to. */
const POLL_MS = 1500
/** After this long, say that it is slow rather than leave a spinner. */
const SLOW_MS = 45_000

/** A spoken answer: waited for while the server listens to it and the tutor
 *  marks it, then what was heard and the marks. */
export function SpeakingResultScreen() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  return (
    <div className="stack gap-6">
      <Link to="/speaking" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
        <Icon name="chevron-left" size={16} />
        {t('speaking.back')}
      </Link>
      <Answer key={id} id={id} />
    </div>
  )
}

function Answer({ id }: { id: string }) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [answer, setAnswer] = useState<Speaking | null>(null)
  const [audio, setAudio] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [slow, setSlow] = useState(false)
  // Counted up to try again after an error.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let wanted = true
    let timer: number | undefined
    const since = Date.now()
    const look = async () => {
      try {
        let found = await repository.speakingById(id)
        if (!wanted) return
        setAnswer(found)
        if (found.status === 'heard') {
          try {
            found = await repository.markSpeaking(id, locale)
          } catch (err) {
            // Being marked already, from another tab: wait for those marks.
            if (!(err instanceof ApiError && err.code === 'speaking.busy')) throw err
          }
          if (!wanted) return
          setAnswer(found)
        }
        if (found.status === 'pending' || found.status === 'heard') {
          setSlow(Date.now() - since > SLOW_MS)
          timer = window.setTimeout(() => void look(), POLL_MS)
        }
      } catch (err) {
        if (wanted) setError(explain(err, t, t('common.loadFailed')))
      }
    }
    void look()
    return () => {
      wanted = false
      window.clearTimeout(timer)
    }
    // Asked for once per answer and per retry, not again when the language
    // changes: that would have it marked twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt])

  useEffect(() => {
    let wanted = true
    repository.speakingAudio(id).then(
      (url) => wanted && setAudio(url),
      // Without its recording the answer still shows its marks.
      () => {},
    )
    return () => {
      wanted = false
    }
  }, [id])

  const remove = async () => {
    if (!answer || !window.confirm(t('speaking.confirmDelete', answer.title))) return
    try {
      await repository.deleteSpeaking(id)
      navigate('/speaking', { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  if (!answer) return error ? <div className="card-meta" role="alert">{error}</div> : <Loading />

  const waiting = answer.status === 'pending' || answer.status === 'heard'
  const next = nextQuestion(answer.kind, answer.task)

  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">
          {t(`speaking.kind.${answer.kind}`)} · {new Date(answer.createdAt).toLocaleDateString(locale)}
        </span>
        <h1 style={{ margin: 0 }}>{answer.title}</h1>
      </div>

      {error ? (
        <div className="card elev-sm stack gap-3" role="alert">
          <span>{error}</span>
          {waiting && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => {
                setError('')
                setAttempt((n) => n + 1)
              }}
            >
              {t('speaking.markAgain')}
            </button>
          )}
        </div>
      ) : (
        waiting && (
          <div className="card elev-sm stack gap-2" role="status" data-testid="speaking-waiting">
            <span>{answer.status === 'pending' ? t('speaking.hearing') : t('speaking.marking')}</span>
            {slow && <span className="card-meta">{t('speaking.slow')}</span>}
          </div>
        )
      )}

      {answer.status === 'failed' && (
        <div className="card elev-sm" role="alert">
          {t(answer.error === 'silent' ? 'speaking.failed.silent' : answer.error === 'noTranscriber' ? 'speaking.failed.noTranscriber' : 'speaking.failed.other')}
        </div>
      )}

      {answer.status === 'marked' && answer.score !== null && (
        answer.feedback ? <GradeReport score={answer.score} feedback={answer.feedback} /> : <ReadAloud answer={answer} score={answer.score} />
      )}

      <section className="card elev-sm stack gap-3" aria-label={t('writing.task')}>
        {audio && <audio controls src={audio} aria-label={t('speaking.recording')} />}
        {answer.kind !== 'read' && answer.transcript && (
          <div className="stack gap-1">
            <span className="card-kicker">{t('speaking.heard')}</span>
            <div className="writing-email" lang="en" data-testid="speaking-transcript">
              {answer.transcript}
            </div>
            <span className="card-meta">
              <Pace answer={answer} />
              {t('speaking.heardNote')}
            </span>
          </div>
        )}
        {answer.kind !== 'read' && (
          <div className="stack gap-1">
            <span className="card-kicker">{t('writing.task')}</span>
            <div className="card-meta" lang="en" style={{ whiteSpace: 'pre-wrap' }}>
              {answer.prompt}
            </div>
          </div>
        )}
      </section>

      <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
        {next && (
          <Link to={`/speaking/new/${next}`} className="btn btn-primary">
            {t('speaking.next')}
          </Link>
        )}
        <Link to={`/speaking/new/${answer.task}`} className={next ? 'btn btn-secondary' : 'btn btn-primary'}>
          <Icon name="mic" size={16} />
          {t('speaking.again')}
        </Link>
        <Link to="/speaking" className="btn btn-secondary">
          {t('writing.another')}
        </Link>
        <button type="button" className="btn btn-ghost" onClick={() => void remove()}>
          <Icon name="trash" size={14} />
          {t('writing.delete')}
        </button>
      </div>
    </>
  )
}

function Pace({ answer }: { answer: Speaking }) {
  const { t } = useI18n()
  const speed = pace(answer.transcript, answer.seconds)
  return speed === null ? null : <>{t('speaking.pace', speed)} · </>
}

/** A text read aloud: how much of it was heard, and the words that were not. */
function ReadAloud({ answer, score }: { answer: Speaking; score: number }) {
  const { t } = useI18n()
  const words = answer.words
  const count = words && heardOf(words)
  return (
    <>
      <section className="card elev-sm writing-marks" aria-label={t('writing.score')} data-testid="speaking-marks">
        <div className="writing-score" data-tone={scoreTone(score)}>
          <span className="writing-score-number">{score}</span>
          <span className="card-meta">/ 100</span>
        </div>
        <div className="stack gap-1">
          {count && <strong>{t('speaking.heardOf', count.heard, count.total)}</strong>}
          <span className="card-meta">
            <Pace answer={answer} />
            {t('speaking.readNote')}
          </span>
        </div>
      </section>
      {words && (
        <section className="card elev-sm stack gap-2">
          <p className="speaking-text" lang="en" data-testid="speaking-line">
            {words.line.map((w, i) => (
              <span key={i}>
                {i > 0 && ' '}
                {w.heard ? w.text : <mark className="speaking-missed">{w.text}</mark>}
              </span>
            ))}
          </p>
          <span className="card-meta">{count && count.heard === count.total ? t('speaking.allHeard') : t('speaking.missedNote')}</span>
        </section>
      )}
    </>
  )
}
