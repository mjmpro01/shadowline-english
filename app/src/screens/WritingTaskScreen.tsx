import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { MIN_WORDS, clearDraft, loadDraft, saveDraft, wordCount } from '../lib/writing'
import { repository, type WritingTask } from '../repository'

/** The learner's own topic: its title and length are theirs. */
const FREE: WritingTask = { id: 'free', kind: 'free', level: '', title: '', prompt: '', minWords: 30, maxWords: 400 }

/** Writing to one task: the task, the box to write in, and sending it to be marked. */
export function WritingTaskScreen() {
  const { t } = useI18n()
  const { task: id = '' } = useParams()
  const remote = useRemote('', () => repository.writing())

  let body
  if (id === 'free') body = <Editor key="free" task={FREE} />
  else if (remote.state === 'loading') body = <Loading />
  else if (remote.state === 'error') body = <div className="card-meta">{remote.message}</div>
  else {
    const task = remote.value.tasks.find((x) => x.id === id)
    body = task ? <Editor key={task.id} task={task} /> : <div className="card-meta">{t('writing.notFound')}</div>
  }

  return (
    <div className="stack gap-6">
      <Link to="/writing" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
        <Icon name="chevron-left" size={16} />
        {t('writing.back')}
      </Link>
      {body}
    </div>
  )
}

function Editor({ task }: { task: WritingTask }) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const free = task.kind === 'free'
  const [text, setText] = useState(() => loadDraft(task.id).text)
  const [topic, setTopic] = useState(() => loadDraft(task.id).topic)
  const [marking, setMarking] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => saveDraft(task.id, text, topic), [task.id, text, topic])

  const words = wordCount(text)
  const least = Math.max(MIN_WORDS, free ? MIN_WORDS : task.minWords)
  const ready = words >= MIN_WORDS && (!free || topic.trim() !== '') && !marking

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setMarking(true)
    setError('')
    try {
      const saved = await repository.markWriting({ task: task.id, topic: free ? topic.trim() : undefined, text, locale })
      clearDraft(task.id)
      navigate(`/writing/${saved.id}`, { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
      setMarking(false)
    }
  }

  return (
    <form className="stack gap-4" onSubmit={(e) => void submit(e)}>
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">{t(`writing.kind.${task.kind}`)}</span>
        <h1 style={{ margin: 0 }}>{free ? t('writing.kind.free') : task.title}</h1>
      </div>

      {free ? (
        <label className="stack" style={{ gap: 4 }}>
          <span className="card-kicker">{t('writing.topic')}</span>
          <input
            className="input"
            maxLength={120}
            placeholder={t('writing.topicHint')}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
        </label>
      ) : (
        <section className="card elev-sm stack gap-3" aria-label={t('writing.task')}>
          {task.email && (
            <div className="stack gap-1">
              <span className="card-kicker">{t('writing.emailToAnswer')}</span>
              <div className="writing-email" lang="en">
                {task.email}
              </div>
            </div>
          )}
          <div className="stack gap-1">
            <span className="card-kicker">{t('writing.task')}</span>
            <p style={{ margin: 0 }} lang="en">
              {task.prompt}
            </p>
            <span className="card-meta">{t('writing.words', task.minWords, task.maxWords)}</span>
          </div>
        </section>
      )}

      <label className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">{t('writing.yourText')}</span>
        <textarea
          className="input writing-box"
          lang="en"
          spellCheck={false}
          rows={12}
          maxLength={4000}
          placeholder={t('writing.placeholder')}
          value={text}
          disabled={marking}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="row between gap-2" style={{ flexWrap: 'wrap' }}>
        <span className="card-meta" data-testid="word-count" aria-live="polite">
          {t('writing.count', words)}
          {words < least
            ? ` · ${t('writing.short', least)}`
            : words > task.maxWords
              ? ` · ${t('writing.long', task.maxWords)}`
              : ''}
        </span>
        <button type="submit" className="btn btn-primary" disabled={!ready}>
          <Icon name="pencil-line" size={16} />
          {marking ? t('writing.marking') : t('writing.submit')}
        </button>
      </div>
      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
    </form>
  )
}
