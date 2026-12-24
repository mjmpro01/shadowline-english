import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { bankLevelOf } from '../lib/bankTest'
import { Loading } from '../components/LoadState'
import { LevelPicker, StageBadge, StageBanner, StageRoad } from '../components/PathParts'
import { useText } from '../lib/pathText'
import { useI18n } from '../i18n'
import { useRemote } from '../lib/remote'
import { repository, type LearningPath } from '../repository'
import '../styles/path.css'

/**
 * The whole path, zero to hero: every stage with its lessons and exam, what
 * is done, open or still locked; and where to start from, to change it.
 */
export function PathScreen() {
  const { t } = useI18n()
  const text = useText()
  const remote = useRemote('path-map', () => repository.path())
  const [path, setPath] = useState<LearningPath | null>(null)
  const [params] = useSearchParams()
  const [picking, setPicking] = useState(params.get('pick') === '1')
  const current = path ?? (remote.state === 'ready' ? remote.value : null)
  if (remote.state === 'error' && !path) return <div className="card-meta">{t('path.loadFailed')}</div>
  if (!current) return <Loading />

  return (
    <div className="stack gap-4 path" data-testid="path">
      <div className="row between wrap gap-2">
        <div>
          <h1 style={{ marginBottom: 2 }}>{t('path.title')}</h1>
          <div className="card-meta">{t('path.subtitle')}</div>
        </div>
        {current.start && (
          <button type="button" className="btn btn-ghost" onClick={() => setPicking((v) => !v)}>
            {t('path.changeStart')}
          </button>
        )}
      </div>
      {(!current.start || picking) && (
        <LevelPicker
          path={current}
          current={current.start}
          onChosen={(p) => {
            setPath(p)
            setPicking(false)
          }}
        />
      )}
      {current.stages.map((s) => (
        <section key={s.id} className="card elev-sm stack gap-2 path-stage" data-state={s.state} aria-labelledby={`stage-${s.id}`}>
          <StageBanner stage={s} />
          <div className="row between wrap gap-2">
            <div className="row gap-2" style={{ alignItems: 'center', minWidth: 0 }}>
              <StageBadge stage={s} size={56} />
              <div style={{ minWidth: 0 }}>
                <h2 id={`stage-${s.id}`} style={{ margin: 0 }}>
                  {text(s.title)}
                </h2>
                <div className="card-meta">{text(s.about)}</div>
              </div>
            </div>
            <span className="tag tag-outline" data-testid={`stage-state-${s.id}`}>
              {t(`path.state.${s.state}`)}
            </span>
          </div>
          <Link className="link-button row gap-1" style={{ alignSelf: 'flex-start' }} to={`/tests?level=${bankLevelOf(s.level)}`}>
            <Icon name="check-circle" size={14} />
            {t('path.mockTest', bankLevelOf(s.level))}
          </Link>
          {s.state !== 'locked' || s.exam.open ? (
            <>
              {s.state !== 'locked' && <StageRoad stage={s} />}
              {s.state === 'locked' && s.lessons.length > 0 && (
                <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
                  <span className="card-meta">{t('path.testOut')}</span>
                  <Link className="btn btn-secondary btn-sm" to={`/path/exam/${s.id}`}>
                    {t('path.testOutGo')}
                  </Link>
                </div>
              )}
            </>
          ) : (
            <div className="card-meta">
              {s.lessons.length === 0 ? t('path.soon') : t('path.lockedStage', s.lessons.length)}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
