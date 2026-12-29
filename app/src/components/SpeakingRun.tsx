import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '../i18n'
import { clock } from '../lib/speaking'
import { toeicPhoto } from '../lib/toeic'
import { useRecorder } from '../lib/useRecorder'
import type { SpeakingTask } from '../repository'
import { Icon } from './Icon'

/** What a speaking task gives the learner to look at. The question is kept
 *  back while its page of information is being read. */
export function SpeakingCard({ task, hideQuestion = false }: { task: SpeakingTask; hideQuestion?: boolean }) {
  const t = useT()
  return (
    <>
      {task.situation && (
        <p className="card-meta" lang="en" style={{ margin: 0 }}>
          {task.situation}
        </p>
      )}
      <section className="card elev-sm stack gap-3" aria-label={t('writing.task')}>
        {task.text && (
          <p className="speaking-text" lang="en">
            {task.text}
          </p>
        )}
        {task.image && (
          <img className="speaking-photo" src={toeicPhoto(task.image)} alt={task.scene ?? ''} lang="vi" width={640} height={480} />
        )}
        {task.info && (
          <pre className="speaking-info" lang="en" tabIndex={0}>
            {task.info}
          </pre>
        )}
        {task.question && !hideQuestion && (
          <p className="speaking-text" lang="en">
            {task.question}
          </p>
        )}
      </section>
    </>
  )
}

/**
 * One task against the clock, from the moment it is mounted: time to read its
 * page if it has one, time to get ready, then the recording, which stops itself.
 */
export function SpeakingRun({ task, onRecorded }: { task: SpeakingTask; onRecorded: (recording: Blob) => void }) {
  const t = useT()
  const [phase, setPhase] = useState<'look' | 'prep' | 'speak'>(task.look ? 'look' : 'prep')
  const recorder = useRecorder({ maxSeconds: task.speak, onComplete: (blob) => blob && onRecorded(blob) })
  const { start } = recorder

  const talk = useCallback(() => {
    setPhase('speak')
    void start()
  }, [start])

  const blocked = recorder.status === 'denied' || recorder.status === 'unsupported'
  const live = recorder.status === 'recording'

  return (
    <>
      <SpeakingCard task={task} hideQuestion={phase === 'look'} />

      {phase === 'look' && (
        <div className="speaking-panel">
          <span className="card-kicker">{t('speaking.look')}</span>
          <Countdown key="look" seconds={task.look ?? 0} onEnd={() => setPhase('prep')} />
          <button type="button" className="btn btn-primary" onClick={() => setPhase('prep')}>
            {t('speaking.toQuestion')}
          </button>
        </div>
      )}

      {phase === 'prep' && (
        <div className="speaking-panel">
          <span className="card-kicker">{t('speaking.prep')}</span>
          <Countdown key="prep" seconds={task.prep} onEnd={talk} />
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
          <div className="speaking-panel" data-recording={live}>
            <span className="card-kicker row gap-2">
              <span className="rec-dot" />
              {live ? t('speaking.talking') : t('practice.waitingMic')}
            </span>
            <span className="speaking-clock" role="timer">
              {clock(task.speak - (live ? recorder.elapsed : 0))}
            </span>
            <span className="speaking-level" aria-hidden="true">
              <span style={{ transform: `scaleX(${recorder.levels.at(-1) ?? 0})` }} />
            </span>
            <button type="button" className="btn btn-primary" disabled={!live} onClick={() => void recorder.stop()}>
              {t('speaking.finish')}
            </button>
          </div>
        ))}
    </>
  )
}

/** Counts down once, against the clock rather than in ticks: a tab in the
 *  background ticks slower. */
function Countdown({ seconds, onEnd }: { seconds: number; onEnd: () => void }) {
  const [left, setLeft] = useState(seconds)
  const ended = useRef(onEnd)
  useEffect(() => {
    ended.current = onEnd
  }, [onEnd])
  useEffect(() => {
    const end = Date.now() + seconds * 1000
    const timer = window.setInterval(() => {
      const now = (end - Date.now()) / 1000
      setLeft(Math.max(0, now))
      if (now <= 0) {
        window.clearInterval(timer)
        ended.current()
      }
    }, 200)
    return () => window.clearInterval(timer)
  }, [seconds])
  return (
    <span className="speaking-clock" role="timer">
      {clock(left)}
    </span>
  )
}
