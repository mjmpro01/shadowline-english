import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n, type Translate } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { ToeicBack } from '../components/ToeicBack'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { useTutorEnabled } from '../lib/roleplay'
import { scoreTone } from '../lib/writing'
import { repository, type WritingKind, type WritingSummary, type WritingTask } from '../repository'

/**
 * Luyện viết: the tasks to write to — emails to answer, opinions to give, a
 * topic of the learner's own — and what they wrote before, with its score.
 */
export function WritingScreen() {
  const { t, locale } = useI18n()
  const enabled = useTutorEnabled()
  const remote = useRemote('', () => repository.writing())
  // Deleted here since the list came: gone from it without loading it again.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState('')
  const writings = remote.state === 'ready' ? remote.value.writings.filter((w) => !removed.has(w.id)) : null

  const remove = async (w: WritingSummary) => {
    if (!window.confirm(t('writing.confirmDelete', w.title))) return
    try {
      await repository.deleteWriting(w.id)
      setRemoved((gone) => new Set(gone).add(w.id))
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  const tasks = remote.state === 'ready' ? remote.value.tasks : []

  return (
    <div className="stack gap-6">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
        <h1 style={{ margin: 0 }}>{t('writing.title')}</h1>
        <div className="card-meta">{t('writing.intro')}</div>
      </div>

      {enabled === null || remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta">{remote.message}</div>
      ) : !enabled ? (
        <div className="card-meta">{t('writing.noTutor')}</div>
      ) : (
        <>
          <Kind kind="email" tasks={tasks} t={t} />
          <Kind kind="opinion" tasks={tasks} t={t} />
          <section className="stack gap-2" aria-labelledby="writing-free">
            <h2 id="writing-free" className="card-kicker" style={{ margin: 0 }}>
              {t('writing.kind.free')}
            </h2>
            <Link to="/writing/new/free" className="card elev-sm stack writing-task" style={{ gap: 4 }}>
              <span className="card-title">{t('writing.kind.free')}</span>
              <span className="card-meta">{t('writing.kind.freeBody')}</span>
            </Link>
          </section>
        </>
      )}

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}

      <section className="stack gap-2" aria-labelledby="writing-history">
        <h2 id="writing-history" className="card-kicker" style={{ margin: 0 }}>
          {t('writing.history')}
        </h2>
        {remote.state === 'error' ? null : writings === null ? (
          <Loading />
        ) : writings.length === 0 ? (
          <div className="card-meta">{t('writing.none')}</div>
        ) : (
          writings.map((w) => (
            <div key={w.id} className="dict-line" data-testid="writing-row">
              <Link to={`/writing/${w.id}`} className="row gap-3" style={{ minWidth: 0, color: 'inherit', textDecoration: 'none' }}>
                <span className="writing-score-chip" data-tone={scoreTone(w.score)}>
                  {w.score}
                </span>
                <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                  <span className="card-title" style={{ fontSize: 15 }}>
                    {w.title}
                  </span>
                  <span className="card-meta">
                    {t(`writing.kind.${w.kind}`)} · {t('writing.count', w.words)} ·{' '}
                    {new Date(w.createdAt).toLocaleDateString(locale)}
                  </span>
                </span>
              </Link>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                title={t('writing.delete')}
                aria-label={t('writing.delete')}
                onClick={() => void remove(w)}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  )
}

/** The tasks of one kind, each a card to start writing from. */
function Kind({ kind, tasks, t }: { kind: Exclude<WritingKind, 'free'>; tasks: WritingTask[]; t: Translate }) {
  const mine = tasks.filter((task) => task.kind === kind)
  if (mine.length === 0) return null
  return (
    <section className="stack gap-2" aria-labelledby={`writing-${kind}`}>
      <div className="stack" style={{ gap: 2 }}>
        <h2 id={`writing-${kind}`} className="card-kicker" style={{ margin: 0 }}>
          {t(`writing.kind.${kind}`)}
        </h2>
        <span className="card-meta">{t(`writing.kind.${kind}Body`)}</span>
      </div>
      <div className="grid-dialogues">
        {mine.map((task) => (
          <Link key={task.id} to={`/writing/new/${task.id}`} className="card elev-sm stack writing-task" style={{ gap: 4 }} data-testid="writing-task">
            <span className="row gap-2" style={{ flexWrap: 'wrap' }}>
              <span className="tag tag-neutral">{task.level}</span>
              <span className="card-meta">{t('writing.words', task.minWords, task.maxWords)}</span>
            </span>
            <span className="card-title">{task.title}</span>
            <span className="card-meta writing-task-prompt">{task.prompt}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
