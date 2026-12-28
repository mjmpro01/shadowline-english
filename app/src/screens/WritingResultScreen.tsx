import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { canSpeak, speak } from '../lib/speak'
import { scoreTone } from '../lib/writing'
import { repository, type Writing, type WritingFeedback } from '../repository'

const CRITERIA = ['task', 'grammar', 'vocabulary', 'organisation'] as const satisfies readonly (keyof WritingFeedback['scores'])[]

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
  const f = writing.feedback

  const remove = async () => {
    if (!window.confirm(t('writing.confirmDelete', writing.title))) return
    try {
      await repository.deleteWriting(writing.id)
      navigate('/writing', { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  const listen = (line: string) =>
    canSpeak() && (
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        title={t('roleplay.listen')}
        aria-label={t('roleplay.listen')}
        onClick={() => speak(line)}
      >
        <Icon name="volume" size={14} />
      </button>
    )

  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">
          {t(`writing.kind.${writing.kind}`)} · {new Date(writing.createdAt).toLocaleDateString(locale)}
        </span>
        <h1 style={{ margin: 0 }}>{writing.title}</h1>
      </div>

      <section className="card elev-sm writing-marks" aria-label={t('writing.score')} data-testid="writing-marks">
        <div className="writing-score" data-tone={scoreTone(writing.score)}>
          <span className="writing-score-number">{writing.score}</span>
          <span className="card-meta">/ 100</span>
          {f.level && <span className="tag tag-neutral">{t('writing.level', f.level)}</span>}
        </div>
        <div className="stack gap-2 writing-criteria">
          {CRITERIA.map((c) => (
            <div key={c} className="writing-criterion">
              <span className="card-meta">{t(`writing.criteria.${c}`)}</span>
              <span className="writing-bar" aria-hidden="true">
                <span style={{ width: `${(f.scores[c] / 5) * 100}%` }} />
              </span>
              <strong>{f.scores[c]}/5</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="card elev-sm stack gap-3">
        <p style={{ margin: 0 }}>{f.summary}</p>
        {f.strengths.length > 0 && (
          <div className="stack gap-1">
            <span className="card-kicker">{t('writing.strengths')}</span>
            <ul className="roleplay-list">
              {f.strengths.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="stack gap-2" aria-labelledby="writing-corrections">
        <h2 id="writing-corrections" className="card-kicker" style={{ margin: 0 }}>
          {t('writing.corrections')}
        </h2>
        {f.corrections.length === 0 ? (
          <div className="card-meta">{t('writing.noCorrections')}</div>
        ) : (
          <>
            {f.corrections.map((c, i) => (
              <div key={i} className="roleplay-better" data-testid="writing-correction">
                <del className="card-meta" lang="en">
                  {c.original}
                </del>
                <div className="row between gap-2" style={{ flexWrap: 'wrap' }}>
                  <strong lang="en">{c.corrected}</strong>
                  {listen(c.corrected)}
                </div>
                {c.why && <div className="card-meta">{c.why}</div>}
              </div>
            ))}
            <div className="card-meta">{t('writing.inReview')}</div>
          </>
        )}
      </section>

      {f.improved && (
        <section className="card elev-sm stack gap-2" aria-labelledby="writing-improved">
          <div className="row between gap-2">
            <h2 id="writing-improved" className="card-kicker" style={{ margin: 0 }}>
              {t('writing.improved')}
            </h2>
            {listen(f.improved)}
          </div>
          <div className="writing-email" lang="en">
            {f.improved}
          </div>
        </section>
      )}

      {f.tips.length > 0 && (
        <section className="stack gap-1">
          <span className="card-kicker">{t('writing.tips')}</span>
          <ul className="roleplay-list">
            {f.tips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </section>
      )}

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
