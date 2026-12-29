import { useT } from '../i18n'
import { canSpeak, speak } from '../lib/speak'
import { scoreTone } from '../lib/writing'
import type { WritingFeedback } from '../repository'
import { Icon } from './Icon'

const CRITERIA = ['task', 'grammar', 'vocabulary', 'organisation'] as const satisfies readonly (keyof WritingFeedback['scores'])[]

/** The tutor's marks on a writing or a spoken answer: the score, each
 *  criterion, the sentences fixed, a model answer, and what to practise. */
export function GradeReport({ score, feedback: f }: { score: number; feedback: WritingFeedback }) {
  const t = useT()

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
      <section className="card elev-sm writing-marks" aria-label={t('writing.score')} data-testid="writing-marks">
        <div className="writing-score" data-tone={scoreTone(score)}>
          <span className="writing-score-number">{score}</span>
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
    </>
  )
}
