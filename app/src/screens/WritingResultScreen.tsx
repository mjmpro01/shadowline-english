import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { GradeReport } from '../components/GradeReport'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { repository, type Writing } from '../repository'

/** A writing with the tutor's marks: the score, each criterion, the sentences
 *  fixed, and a model answer. */
export function WritingResultScreen() {
  const { t } = useI18n()
  const { id = '' } = useParams()
  const remote = useRemote(id, (key) => repository.writingById(key))

  return (
    <div className="stack gap-6">
      <Link to="/writing" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
        <Icon name="chevron-left" size={16} />
        {t('writing.back')}
      </Link>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta">{remote.message}</div>
      ) : (
        <Result writing={remote.value} />
      )}
    </div>
  )
}

function Result({ writing }: { writing: Writing }) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [error, setError] = useState('')

  const remove = async () => {
    if (!window.confirm(t('writing.confirmDelete', writing.title))) return
    try {
      await repository.deleteWriting(writing.id)
      navigate('/writing', { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">
          {t(`writing.kind.${writing.kind}`)} · {new Date(writing.createdAt).toLocaleDateString(locale)}
        </span>
        <h1 style={{ margin: 0 }}>{writing.title}</h1>
      </div>

      <GradeReport score={writing.score} feedback={writing.feedback} />

      <details className="card elev-sm writing-yours">
        <summary className="card-kicker">
          {t('writing.yourText')} · {t('writing.count', writing.words)}
        </summary>
        <div className="stack gap-3" style={{ marginTop: 'var(--space-3)' }}>
          <div className="card-meta writing-email" lang="en">
            {writing.prompt}
          </div>
          <div className="writing-email" lang="en">
            {writing.body}
          </div>
        </div>
      </details>

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
        {writing.kind !== 'free' && (
          <Link to={`/writing/new/${writing.task}`} className="btn btn-primary">
            <Icon name="pencil-line" size={16} />
            {t('writing.again')}
          </Link>
        )}
        <Link to="/writing" className="btn btn-secondary">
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
