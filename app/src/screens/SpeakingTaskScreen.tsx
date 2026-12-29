import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { clock } from '../lib/speaking'
import { toeicPhoto } from '../lib/toeic'
import { useRecorder } from '../lib/useRecorder'
import { repository, type SpeakingTask } from '../repository'

/** Answering one task out loud: get ready, talk against the clock, listen
 *  back, and send it to be marked. */
export function SpeakingTaskScreen() {
  const { t } = useI18n()
  const { task: id = '' } = useParams()
  const remote = useRemote('', () => repository.speaking())
  const task = remote.state === 'ready' ? remote.value.tasks.find((x) => x.id === id) : undefined

  return (
    <div className="stack gap-6">
      <Link to="/speaking" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
        <Icon name="chevron-left" size={16} />
        {t('speaking.back')}
      </Link>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta">{remote.message}</div>
      ) : task ? (
        <Attempt key={task.id} task={task} />
      ) : (
        <div className="card-meta">{t('error.speakingTask')}</div>
      )}
    </div>
  )
}

/** ready: what is coming. prep: the task, and time to think. speak: recording.
 *  done: recorded, to hear back and send. */
type Phase = 'ready' | 'prep' | 'speak' | 'done'

function Attempt({ task }: { task: SpeakingTask }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [phase, setPhase] = useState<Phase>('ready')
  const [left, setLeft] = useState(task.prep)
  const [recording, setRecording] = useState<{ blob: Blob; url: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const recorder = useRecorder({
    maxSeconds: task.speak,
    onComplete: (blob) => {
      if (!blob) return
      setRecording({ blob, url: URL.createObjectURL(blob) })
      setPhase('done')
    },
  })
  const { start: startRecorder } = recorder

  useEffect(() => {
    if (!recording) return
    return () => URL.revokeObjectURL(recording.url)
  }, [recording])

  const talk = useCallback(() => {
    setPhase('speak')
    void startRecorder()
  }, [startRecorder])

  const talkRef = useRef(talk)
  useEffect(() => {
    talkRef.current = talk
  }, [talk])

  // The time to get ready, against the clock rather than counted in ticks: a
  // tab in the background ticks slower.
  useEffect(() => {
    if (phase !== 'prep') return
    const end = Date.now() + task.prep * 1000
    const timer = window.setInterval(() => {
      const seconds = (end - Date.now()) / 1000
      setLeft(Math.max(0, seconds))
      if (seconds <= 0) {
        window.clearInterval(timer)
        talkRef.current()
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [phase, task.prep])

  const begin = () => {
    setRecording(null)
    setError('')
    setLeft(task.prep)
    setPhase('prep')
  }

  const send = async () => {
    if (!recording || sending) return
    setSending(true)
    setError('')
    try {
      const saved = await repository.createSpeaking(task.id, recording.blob)
      navigate(`/speaking/${saved.id}`, { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
      setSending(false)
    }
  }

  const blocked = recorder.status === 'denied' || recorder.status === 'unsupported'

  return (
    <div className="stack gap-4">
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">
          {t(`speaking.kind.${task.kind}`)}
          {task.number ? ` · ${t('speaking.question', task.number, 3)}` : ''}
        </span>
        <h1 style={{ margin: 0 }}>{task.title}</h1>
      </div>

      {task.situation && (
        <p className="card-meta" lang="en" style={{ margin: 0 }}>
          {task.situation}
        </p>
      )}

      {phase === 'ready' ? (
        <section className="card elev-sm stack gap-3">
          <p style={{ margin: 0 }}>{t(`speaking.how.${task.kind}`)}</p>
          <span className="card-meta">{t('speaking.times', task.prep, task.speak)}</span>
          <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={begin}>
            {t('speaking.start')}
          </button>
        </section>
      ) : (
        <section className="card elev-sm stack gap-3" aria-label={t('writing.task')}>
          {task.text && (
            <p className="speaking-text" lang="en">
              {task.text}
            </p>
          )}
          {task.image && (
            <img className="speaking-photo" src={toeicPhoto(task.image)} alt={task.scene ?? ''} lang="vi" width={640} height={480} />
          )}
          {task.question && (
            <p className="speaking-text" lang="en">
              {task.question}
            </p>
          )}
        </section>
      )}

      {phase === 'prep' && (
        <div className="speaking-panel">
          <span className="card-kicker">{t('speaking.prep')}</span>
          <span className="speaking-clock" role="timer">
            {clock(left)}
          </span>
          <button type="button" className="btn btn-primary" onClick={talk}>
            <Icon name="mic" size={16} />
            {t('speaking.now')}
          </button>
        </div>
      )}

      {phase === 'speak' &&
        (blocked ? (
          <div className="speaking-panel" role="alert">
            <span>{recorder.status === 'denied' ? t('practice.micBlocked') : t('practice.micUnsupported')}</span>
            {recorder.status === 'denied' && (
              <button type="button" className="btn btn-secondary" onClick={talk}>
                {t('speaking.retry')}
              </button>
            )}
          </div>
        ) : (
          <div className="speaking-panel" data-recording={recorder.status === 'recording'}>
            <span className="card-kicker row gap-2">
              <span className="rec-dot" />
              {recorder.status === 'recording' ? t('speaking.talking') : t('practice.waitingMic')}
            </span>
            <span className="speaking-clock" role="timer">
              {clock(task.speak - (recorder.status === 'recording' ? recorder.elapsed : 0))}
            </span>
            <span className="speaking-level" aria-hidden="true">
              <span style={{ transform: `scaleX(${recorder.levels.at(-1) ?? 0})` }} />
            </span>
            <button type="button" className="btn btn-primary" disabled={recorder.status !== 'recording'} onClick={() => void recorder.stop()}>
              {t('speaking.finish')}
            </button>
          </div>
        ))}

      {phase === 'done' && recording && (
        <div className="speaking-panel">
          <span className="card-kicker">{t('speaking.listenBack')}</span>
          <audio controls src={recording.url} aria-label={t('speaking.recording')} />
          <div className="row gap-2" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" disabled={sending} onClick={() => void send()}>
              {sending ? t('speaking.sending') : t('speaking.submit')}
            </button>
            <button type="button" className="btn btn-secondary" disabled={sending} onClick={begin}>
              <Icon name="rotate-ccw" size={16} />
              {t('speaking.recordAgain')}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
