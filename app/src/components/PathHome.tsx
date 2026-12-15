import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LevelPicker, StageBadge, StageBanner, StageRoad } from './PathParts'
import { useText } from '../lib/pathText'
import { useI18n } from '../i18n'
import { currentStage } from '../lib/path'
import { useRemote } from '../lib/remote'
import type { LearningPath } from '../repository'
import { repository } from '../repository'
import '../styles/path.css'

/**
 * The top of the home screen: the learning path. Until a start is chosen,
 * where to start; then the next lesson, big, and the stage being walked.
 */
export function PathHome() {
  const { t } = useI18n()
  const text = useText()
  const navigate = useNavigate()
  const remote = useRemote('path', () => repository.path())
  const [chosen, setChosen] = useState<LearningPath | null>(null)
  const path = chosen ?? (remote.state === 'ready' ? remote.value : null)
  if (!path) return null
  if (!path.start) return <LevelPicker path={path} onChosen={setChosen} />

  const stage = currentStage(path.stages)
  const next = path.next
  const done = path.total > 0 ? Math.round((100 * path.done) / path.total) : 0
  const go = () => {
    if (!next) navigate('/path')
    else if (next.kind === 'exam') navigate(`/path/exam/${next.stage}`)
    else navigate(`/path/lesson/${next.lesson}`)
  }

  return (
    <section className="stack gap-3 path-home" aria-labelledby="path-home-title" data-testid="path-home">
      <div className="card elev-sm path-hero">
        <div className="path-hero-ring" style={{ '--done': `${done}%` } as React.CSSProperties} aria-hidden="true">
          {stage ? <StageBadge stage={stage} size={66} /> : <span>{path.level}</span>}
        </div>
        <div className="stack gap-1" style={{ minWidth: 0, flex: 1 }}>
          <span className="card-kicker" id="path-home-title">
            {stage ? text(stage.title) : t('path.title')}
          </span>
          {next ? (
            <>
              <strong className="path-hero-next">
                {next.kind === 'exam' ? t('path.next.exam') : t('path.next.lesson', next.position ?? 1, text(next.title))}
              </strong>
              {next.kind === 'lesson' && <span className="card-meta">{t('path.next.steps')}</span>}
            </>
          ) : (
            <strong className="path-hero-next">{stage?.lessons.length === 0 ? t('path.soon') : t('path.allDone')}</strong>
          )}
          <span className="card-meta">{t('path.progress', path.done, path.total)}</span>
        </div>
        <button type="button" className="btn btn-primary path-hero-go" onClick={go}>
          {next?.kind === 'exam' ? t('path.go.exam') : next ? t('path.go.lesson') : t('path.go.map')}
        </button>
      </div>

      {stage && stage.lessons.length > 0 && (
        <div className="card elev-sm stack gap-2 path-stage-card">
          <StageBanner stage={stage} />
          <div className="row between wrap gap-2">
            <div className="row gap-2" style={{ alignItems: 'center' }}>
              <StageBadge stage={stage} />
              <strong>{text(stage.title)}</strong>
            </div>
            <Link to="/path" className="btn btn-ghost btn-sm">
              {t('path.seeAll')}
            </Link>
          </div>
          <StageRoad stage={stage} />
        </div>
      )}
    </section>
  )
}
