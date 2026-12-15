import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { StageRoad } from './PathParts'
import { Icon } from './Icon'
import { useText } from '../lib/pathText'
import { useT } from '../i18n'
import { currentStage } from '../lib/path'
import type { LearningPath, PathStage } from '../repository'
import '../styles/path.css'

/** One destination in the spotlight: a lesson, its exam, or the whole map. */
export function PathHome({ path }: { path: LearningPath }) {
  const t = useT()
  const text = useText()
  const navigate = useNavigate()
  const stage = currentStage(path.stages)
  const next = path.next
  const go = () => {
    if (!next) navigate('/path')
    else if (next.kind === 'exam') navigate(`/path/exam/${next.stage}`)
    else navigate(`/path/lesson/${next.lesson}`)
  }

  return (
    <section className="path-home dash-lesson" aria-labelledby="path-home-title" data-testid="path-home">
      <span className="card-kicker">
        <Icon name="map" size={16} />
        {stage ? text(stage.title) : t('path.title')}
      </span>
      <h2 id="path-home-title">
        {next
          ? next.kind === 'exam'
            ? t('path.next.exam')
            : t('path.next.lesson', next.position ?? 1, text(next.title))
          : stage?.lessons.length === 0 ? t('path.soon') : t('path.allDone')}
      </h2>
      {path.total > 0 && (
        <>
          <progress
            className="dash-meter"
            value={path.done}
            max={path.total}
            aria-label={t('path.progress', path.done, path.total)}
          />
          <span className="card-meta">{t('path.progress', path.done, path.total)}</span>
        </>
      )}
      <button type="button" className="btn btn-primary path-hero-go" onClick={go}>
        <Icon name="play" size={16} />
        {next?.kind === 'exam' ? t('path.go.exam') : next ? t('path.go.lesson') : t('path.go.map')}
      </button>
    </section>
  )
}

/** A single row of steps here; the complete winding road lives on /path. */
export function StagePreview({ stage }: { stage: PathStage }) {
  const t = useT()
  const text = useText()
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Reveal the next step without scrolling the page away from the lesson.
    const road = rail.current?.querySelector<HTMLElement>('.path-road')
    const current = road?.querySelector<HTMLElement>('[data-state="next"]') ?? road?.lastElementChild
    if (road && current instanceof HTMLElement) {
      road.scrollLeft = current.offsetLeft - (road.clientWidth - current.offsetWidth) / 2
    }
  }, [stage])

  return (
    <div ref={rail} className="dash-stage">
      <div className="dash-section-head">
        <h2>{text(stage.title)}</h2>
        <Link className="dash-link" to="/path">
          {t('path.seeAll')} <Icon name="chevron-right" size={16} />
        </Link>
      </div>
      <StageRoad stage={stage} />
    </div>
  )
}
