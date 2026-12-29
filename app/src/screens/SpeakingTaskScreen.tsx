import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { SpeakingCard, SpeakingRun } from '../components/SpeakingRun'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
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

/** ready: what is coming. run: the clocks and the recording. done: recorded,
 *  to hear back and send. */
type Phase = 'ready' | 'run' | 'done'

function Attempt({ task }: { task: SpeakingTask }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [phase, setPhase] = useState<Phase>('ready')
  const [recording, setRecording] = useState<{ blob: Blob; url: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!recording) return
    return () => URL.revokeObjectURL(recording.url)
  }, [recording])

  const begin = () => {
    setRecording(null)
    setError('')
    setPhase('run')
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

  return (
    <div className="stack gap-4">
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">
          {t(`speaking.kind.${task.kind}`)}
          {task.number ? ` · ${t('speaking.question', task.number, 3)}` : ''}
        </span>
        <h1 style={{ margin: 0 }}>{task.title}</h1>
      </div>

      {phase === 'ready' && (
        <>
          {task.situation && (
            <p className="card-meta" lang="en" style={{ margin: 0 }}>
              {task.situation}
            </p>
          )}
          <section className="card elev-sm stack gap-3">
            <p style={{ margin: 0 }}>{t(`speaking.how.${task.kind}`)}</p>
            <span className="card-meta">{t('speaking.times', task.prep, task.speak)}</span>
            <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={begin}>
              {t('speaking.start')}
            </button>
          </section>
        </>
      )}

      {phase === 'run' && (
        <SpeakingRun
          task={task}
          onRecorded={(blob) => {
            setRecording({ blob, url: URL.createObjectURL(blob) })
            setPhase('done')
          }}
        />
      )}

      {phase === 'done' && recording && (
        <>
          <SpeakingCard task={task} />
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
        </>
      )}

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
