import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { ToeicBack } from '../components/ToeicBack'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { useTutorEnabled } from '../lib/roleplay'
import { scoreTone } from '../lib/writing'
import { repository, type MockSummary } from '../repository'

/** Thi thử Nói và Viết: the papers of each skill, and the tests sat so far. */
export function MocksScreen() {
  const { t, locale } = useI18n()
  const tutor = useTutorEnabled()
  const remote = useRemote('', () => repository.mocks())
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState('')

  const papers = remote.state === 'ready' ? remote.value.papers : []
  const mocks = remote.state === 'ready' ? remote.value.mocks.filter((m) => !removed.has(m.id)) : []
  const nameOf = (m: MockSummary) => t('mock.paper', t(`mock.skill.${m.skill}`), papers.find((p) => p.id === m.paper)?.number ?? 0)

  const remove = async (m: MockSummary) => {
    if (!window.confirm(t('mock.confirmDelete'))) return
    try {
      await repository.deleteMock(m.id)
      setRemoved((gone) => new Set(gone).add(m.id))
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  return (
    <div className="stack gap-6">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
        <h1 style={{ margin: 0 }}>{t('mock.title')}</h1>
        <div className="card-meta">{t('mock.intro')}</div>
      </div>

      {tutor === null || remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : (
        <>
          {!tutor && <div className="card-meta">{t('mock.noTutor')}</div>}
          {tutor &&
            (['speaking', 'writing'] as const).map((skill) => (
              <section key={skill} className="stack gap-2" aria-labelledby={`mock-${skill}`}>
                <div className="stack" style={{ gap: 2 }}>
                  <h2 id={`mock-${skill}`} style={{ margin: 0 }}>
                    {t(`mock.skill.${skill}`)}
                  </h2>
                  <span className="card-meta">{t(`mock.skill.${skill}Body`)}</span>
                </div>
                <div className="grid-dialogues">
                  {papers
                    .filter((p) => p.skill === skill)
                    .map((p) => {
                      const best = Math.max(-1, ...mocks.filter((m) => m.paper === p.id).map((m) => m.score ?? -1))
                      return (
                        <Link key={p.id} to={`/mocks/new/${p.id}`} className="card elev-sm stack writing-task" style={{ gap: 4 }} data-testid={`mock-${p.id}`}>
                          <span className="card-title">{t('mock.paper', t(`mock.skill.${skill}`), p.number)}</span>
                          <span className="card-meta">{t('mock.size', p.items.length, p.minutes)}</span>
                          <span className="card-meta">{best >= 0 ? t('mock.best', best) : t('mock.notYet')}</span>
                        </Link>
                      )
                    })}
                </div>
              </section>
            ))}

          {error && (
            <div className="card-meta" role="alert">
              {error}
            </div>
          )}

          <section className="stack gap-2" aria-labelledby="mock-history">
            <h2 id="mock-history" className="card-kicker" style={{ margin: 0 }}>
              {t('mock.history')}
            </h2>
            {mocks.length === 0 && <div className="card-meta">{t('mock.none')}</div>}
            {mocks.map((m) => (
              <div key={m.id} className="dict-line" data-testid="mock-row">
                <Link to={`/mocks/${m.id}`} className="row gap-3" style={{ minWidth: 0, color: 'inherit', textDecoration: 'none' }}>
                  <span className="writing-score-chip" data-tone={m.score === null ? undefined : scoreTone(m.score / 2)}>
                    {m.score ?? '–'}
                  </span>
                  <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                    <span className="card-title" style={{ fontSize: 15 }}>
                      {nameOf(m)}
                    </span>
                    <span className="card-meta">
                      {new Date(m.createdAt).toLocaleDateString(locale)}
                      {m.status === 'open' ? ` · ${t(m.skill === 'speaking' ? 'mock.unfinished' : 'speaking.waiting')}` : ''}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  title={t('writing.delete')}
                  aria-label={t('writing.delete')}
                  onClick={() => void remove(m)}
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
