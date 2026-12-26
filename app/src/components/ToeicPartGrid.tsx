import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { accuracy } from '../lib/toeicPractice'
import { repository, type ToeicPracticeMode } from '../repository'

/** Luyện theo Part: the seven TOEIC parts, each with the learner's accuracy,
 *  a set of new items, and the items last answered wrong to do again. */
export function ToeicPartGrid() {
  const t = useT()
  const navigate = useNavigate()
  const remote = useRemote('toeic-parts', () => repository.toeicPracticeParts())
  const [starting, setStarting] = useState('')
  const [error, setError] = useState('')

  if (remote.state !== 'ready') return null

  const start = async (part: number, mode: ToeicPracticeMode) => {
    if (starting) return
    setStarting(`${part}-${mode}`)
    setError('')
    try {
      const set = await repository.startToeicPractice(part, mode)
      navigate(`/tests/toeic/practice/${set.id}`)
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
      setStarting('')
    }
  }

  return (
    <div className="stack gap-2" data-testid="toeic-parts">
      <h3 style={{ margin: '8px 0 0' }}>{t('toeicPart.title')}</h3>
      <div className="card-meta">{t('toeicPart.intro')}</div>
      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      <ul className="toeic-parts">
        {remote.value.parts.map((p) => {
          const acc = accuracy(p)
          return (
            <li key={p.part} className="card elev-sm stack toeic-part" data-testid={`toeic-part-${p.part}`}>
              <span className="card-kicker">
                {t('toeic.partName', p.part)} · {p.part <= 4 ? t('toeic.listening') : t('toeic.reading')}
              </span>
              <strong>{t(`toeic.part.${p.part}` as 'toeic.part.1')}</strong>
              <span className="card-meta">
                {acc === null ? t('toeicPart.notYet') : t('toeicPart.accuracy', acc)} · {t('toeicPart.seen', p.seen, p.total)}
              </span>
              <div className="progress-track" role="progressbar" aria-label={t('toeicPart.seen', p.seen, p.total)}
                aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.seen}>
                <span className="progress-fill" style={{ width: `${p.total ? (p.seen * 100) / p.total : 0}%` }} />
              </div>
              <div className="row gap-2 wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!!starting}
                  onClick={() => void start(p.part, 'new')}
                  data-testid={`toeic-part-${p.part}-new`}
                >
                  {t(`toeicPart.start.${p.part}` as 'toeicPart.start.1', p.setSize)}
                </button>
                {p.redo > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!!starting}
                    onClick={() => void start(p.part, 'wrong')}
                    data-testid={`toeic-part-${p.part}-wrong`}
                  >
                    {t('toeicPart.redo', p.redo)}
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
