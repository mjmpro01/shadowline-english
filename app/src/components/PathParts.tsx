import { Fragment, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Say } from './WordCard'
import { useI18n } from '../i18n'
import { explain } from '../lib/errors'
import { useText } from '../lib/pathText'
import { tipRuns } from '../lib/path'
import { repository, type LearningPath, type PathStage } from '../repository'

/** The stages drawn for the path; any other stage keeps its coloured circle. */
const DRAWN = new Set(['zero', 'a1', 'a2', 'b1', 'b2', 'hero'])

/** The stage's badge: its emblem with its level, or the level in a coloured
 *  circle for a stage with no art. */
export function StageBadge({ stage, size }: { stage: Pick<PathStage, 'level' | 'id' | 'state'>; size?: number }) {
  const style = size ? ({ '--badge': `${size}px` } as CSSProperties) : undefined
  if (!DRAWN.has(stage.id)) {
    return (
      <span className="path-badge" data-stage={stage.id} data-state={stage.state} style={style} aria-hidden="true">
        {stage.level}
      </span>
    )
  }
  return (
    <span className="path-badge path-badge-art" data-stage={stage.id} data-state={stage.state} style={style} aria-hidden="true">
      <img src={`/path/stage-${stage.id}.webp`} alt="" width={256} height={256} decoding="async" />
      <span className="path-badge-level">{stage.level}</span>
    </span>
  )
}

/** A stage's landscape, across the top of its card. */
export function StageBanner({ stage }: { stage: Pick<PathStage, 'id'> }) {
  if (!DRAWN.has(stage.id)) return null
  return (
    <img
      className="path-banner"
      src={`/path/banner-${stage.id}.webp`}
      alt=""
      aria-hidden="true"
      width={1200}
      height={400}
      loading="lazy"
      decoding="async"
    />
  )
}

export type KnightPose = 'hello' | 'words' | 'tip' | 'listen' | 'write' | 'cheer' | 'trophy' | 'retry'

/** The Shadowline knight, posed for what the learner is doing. */
export function Knight({ pose, size = 96 }: { pose: KnightPose; size?: number }) {
  return (
    <img
      className="path-knight"
      data-pose={pose}
      src={`/path/knight-${pose}.webp`}
      alt=""
      aria-hidden="true"
      style={{ '--knight': `${size}px` } as CSSProperties}
      decoding="async"
    />
  )
}

/** Stars earned on a lesson, 0 to 3. */
export function Stars({ n, label }: { n: number; label?: string }) {
  return (
    <span className="path-stars" aria-label={label} role={label ? 'img' : undefined}>
      {[1, 2, 3].map((i) => (
        <span key={i} data-on={i <= n || undefined} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  )
}

/**
 * "Bạn đang ở trình độ nào?": the six stages to start from, each with what a
 * learner there already knows. A choice opens the path from that stage.
 */
export function LevelPicker({ path, onChosen, current }: { path: LearningPath; onChosen: (p: LearningPath) => void; current?: string }) {
  const { t } = useI18n()
  const text = useText()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const choose = async (id: string) => {
    setBusy(id)
    setError(null)
    try {
      onChosen(await repository.setPathStart(id))
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="card elev-sm path-picker stack gap-3" aria-labelledby="path-picker-title" data-testid="path-picker">
      <div className="row gap-3 path-picker-head">
        <div className="stack gap-1" style={{ flex: 1, minWidth: 0 }}>
          <h2 id="path-picker-title" style={{ margin: 0 }}>
            {t('path.pick.title')}
          </h2>
          <div className="card-meta">{t('path.pick.intro')}</div>
        </div>
        <Knight pose="hello" size={104} />
      </div>
      <Link to="/path/placement" className="path-place-link" data-testid="placement-link">
        <span aria-hidden="true">🧭</span>
        <span className="stack" style={{ gap: 2, minWidth: 0 }}>
          <strong>{t('path.place.link')}</strong>
          <span className="card-meta">{t('path.place.linkBody')}</span>
        </span>
        <span aria-hidden="true">→</span>
      </Link>
      <div className="path-picker-grid" role="list">
        {path.stages.map((s) => (
          <button
            key={s.id}
            type="button"
            role="listitem"
            className="path-picker-item"
            data-current={s.id === current || undefined}
            disabled={busy !== null}
            onClick={() => void choose(s.id)}
            aria-label={text(s.title)}
          >
            {/* Every stage can be a start: none is shown as locked here. */}
            <StageBadge stage={{ ...s, state: 'open' }} size={60} />
            <span className="stack gap-1" style={{ minWidth: 0 }}>
              <strong>{text(s.title)}</strong>
              <span className="card-meta">{text(s.about)}</span>
            </span>
          </button>
        ))}
      </div>
      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
    </section>
  )
}

/** A stage's lessons as stepping stones along a winding road, its exam last. */
export function StageRoad({ stage }: { stage: PathStage }) {
  const { t } = useI18n()
  const text = useText()
  if (stage.lessons.length === 0) {
    return <div className="card-meta path-soon">{t('path.soon')}</div>
  }
  const next = stage.lessons.find((l) => !l.done && !l.locked)?.id
  return (
    <ol className="path-road" aria-label={text(stage.title)}>
      {stage.lessons.map((l, i) => {
        const node = (
          <>
            <span className="path-node-dot" aria-hidden="true">
              {l.done ? '✓' : l.locked ? '🔒' : i + 1}
            </span>
            <span className="path-node-text">
              <span className="path-node-title">{text(l.title)}</span>
              {l.done && <Stars n={l.stars} label={t('path.stars', l.stars)} />}
            </span>
          </>
        )
        return (
          <li
            key={l.id}
            className="path-node"
            data-state={l.done ? 'done' : l.locked ? 'locked' : l.id === next ? 'next' : 'open'}
            data-side={i % 2 ? 'right' : 'left'}
          >
            {l.locked ? (
              <span className="path-node-link" aria-disabled="true" aria-label={`${text(l.title)} · ${t('path.locked')}`}>
                {node}
              </span>
            ) : (
              <Link className="path-node-link" to={`/path/lesson/${l.id}`} aria-label={text(l.title)}>
                {node}
              </Link>
            )}
          </li>
        )
      })}
      <li className="path-node path-node-exam" data-state={stage.exam.passed ? 'done' : stage.exam.open ? 'open' : 'locked'}>
        {stage.exam.open ? (
          <Link className="path-node-link" to={`/path/exam/${stage.id}`}>
            <span className="path-node-dot" aria-hidden="true">
              <img className="path-chest" src={`/path/chest-${stage.exam.passed ? 'open' : 'closed'}.webp`} alt="" />
            </span>
            <span className="path-node-text">
              <span className="path-node-title">{t('path.exam.node')}</span>
              {stage.exam.best > 0 && <span className="card-meta">{t('path.exam.best', stage.exam.best)}</span>}
            </span>
          </Link>
        ) : (
          <span className="path-node-link" aria-disabled="true">
            <span className="path-node-dot" aria-hidden="true">
              <img className="path-chest" src="/path/chest-closed.webp" alt="" />
            </span>
            <span className="path-node-text">
              <span className="path-node-title">{t('path.exam.node')}</span>
            </span>
          </span>
        )}
      </li>
    </ol>
  )
}

/** **bold**, *italic* and `English` (with a 🔊) within a line of a tip. */
function inline(line: string, sayLabel: (s: string) => string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('**')) out.push(<strong key={k++}>{tok.slice(2, -2)}</strong>)
    else if (tok.startsWith('`')) {
      const en = tok.slice(1, -1)
      out.push(
        <span key={k++} className="path-en" lang="en">
          {en}
          <Say text={en} label={sayLabel(en)} />
        </span>,
      )
    } else out.push(<em key={k++}>{tok.slice(1, -1)}</em>)
    last = m.index + tok.length
  }
  if (last < line.length) out.push(line.slice(last))
  return out
}

/** A lesson's tip: paragraphs and lists of a small Markdown, with each
 *  English example ready to hear. Built as elements, never as HTML. */
export function Tip({ text }: { text: string }) {
  const { t } = useI18n()
  const say = (s: string) => t('path.say', s)
  return (
    <div className="path-tip">
      {tipRuns(text).map((run, i) => {
        if (run.kind === 'ul' || run.kind === 'ol') {
          const List = run.kind
          return (
            <List key={i}>
              {run.lines.map((l, j) => (
                <li key={j}>{inline(l, say)}</li>
              ))}
            </List>
          )
        }
        if (run.kind === 'table') {
          const [head, ...rows] = run.rows
          return (
            <table key={i}>
              <thead>
                <tr>
                  {head.map((c, j) => (
                    <th key={j}>{inline(c, say)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, j) => (
                  <tr key={j}>
                    {r.map((c, k) => (
                      <td key={k}>{inline(c, say)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
        return (
          <p key={i}>
            {run.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l, say)}
              </Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}
