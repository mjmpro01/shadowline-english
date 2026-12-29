import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { ToeicBack } from '../components/ToeicBack'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { useTutorEnabled } from '../lib/roleplay'
import { toeicPhoto } from '../lib/toeic'
import { scoreTone } from '../lib/writing'
import { repository, type SpeakingKind, type SpeakingSummary, type SpeakingTask } from '../repository'

/**
 * Luyện nói: the tasks to answer out loud — texts to read, photos to describe,
 * questions to answer — and the learner's answers so far. Reading aloud is
 * marked without the tutor, so it is offered even where there is none.
 */
export function SpeakingScreen() {
  const { t, locale } = useI18n()
  const tutor = useTutorEnabled()
  const remote = useRemote('', () => repository.speaking())
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState('')

  const remove = async (s: SpeakingSummary) => {
    if (!window.confirm(t('speaking.confirmDelete', s.title))) return
    try {
      await repository.deleteSpeaking(s.id)
      setRemoved((gone) => new Set(gone).add(s.id))
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  const speakings = remote.state === 'ready' ? remote.value.speakings.filter((s) => !removed.has(s.id)) : []

  return (
    <div className="stack gap-6">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
        <h1 style={{ margin: 0 }}>{t('speaking.title')}</h1>
        <div className="card-meta">{t('speaking.intro')}</div>
      </div>

      {tutor === null || remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta">{remote.message}</div>
      ) : (
        <>
          <Kind kind="read" tasks={remote.value.tasks} />
          {tutor ? (
            <>
              <Kind kind="photo" tasks={remote.value.tasks} />
              <Kind kind="answer" tasks={remote.value.tasks} />
              <Kind kind="info" tasks={remote.value.tasks} />
              <Kind kind="opinion" tasks={remote.value.tasks} />
            </>
          ) : (
            <div className="card-meta">{t('speaking.noTutor')}</div>
          )}

          {error && (
            <div className="card-meta" role="alert">
              {error}
            </div>
          )}

          <section className="stack gap-2" aria-labelledby="speaking-history">
            <h2 id="speaking-history" className="card-kicker" style={{ margin: 0 }}>
              {t('speaking.history')}
            </h2>
            {speakings.length === 0 && <div className="card-meta">{t('speaking.none')}</div>}
            {speakings.map((s) => (
              <div key={s.id} className="dict-line" data-testid="speaking-row">
                <Link to={`/speaking/${s.id}`} className="row gap-3" style={{ minWidth: 0, color: 'inherit', textDecoration: 'none' }}>
                  <span className="writing-score-chip" data-tone={s.score === null ? undefined : scoreTone(s.score)}>
                    {s.score ?? '–'}
                  </span>
                  <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                    <span className="card-title" style={{ fontSize: 15 }}>
                      {s.title}
                    </span>
                    <span className="card-meta">
                      {t(`speaking.kind.${s.kind}`)} · {new Date(s.createdAt).toLocaleDateString(locale)}
                      {s.status === 'failed' ? ` · ${t('speaking.unmarked')}` : s.status !== 'marked' ? ` · ${t('speaking.waiting')}` : ''}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  title={t('writing.delete')}
                  aria-label={t('writing.delete')}
                  onClick={() => void remove(s)}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  )
}

/** The tasks of one kind. A set of questions is one card, opening its first. */
function Kind({ kind, tasks }: { kind: SpeakingKind; tasks: SpeakingTask[] }) {
  const { t } = useI18n()
  const mine = tasks.filter((task) => task.kind === kind && (task.number ?? 1) === 1)
  return (
    <section className="stack gap-2" aria-labelledby={`speaking-${kind}`}>
      <div className="stack" style={{ gap: 2 }}>
        <h2 id={`speaking-${kind}`} className="card-kicker" style={{ margin: 0 }}>
          {t(`speaking.kind.${kind}`)}
        </h2>
        <span className="card-meta">{t(`speaking.kind.${kind}Body`)}</span>
      </div>
      <div className="grid-dialogues">
        {mine.map((task) => (
          <Link key={task.id} to={`/speaking/new/${task.id}`} className="card elev-sm stack writing-task" style={{ gap: 4 }} data-testid="speaking-task">
            {task.image && <img className="speaking-thumb" src={toeicPhoto(task.image)} alt="" width={640} height={480} loading="lazy" decoding="async" />}
            <span className="row gap-2" style={{ flexWrap: 'wrap' }}>
              <span className="tag tag-neutral">{task.level}</span>
              <span className="card-meta">{task.set ? t('speaking.questions', 3) : t('speaking.seconds', task.speak)}</span>
            </span>
            <span className="card-title">{task.title}</span>
            {!task.image && <span className="card-meta writing-task-prompt">{task.text ?? task.question}</span>}
          </Link>
        ))}
      </div>
    </section>
  )
}
