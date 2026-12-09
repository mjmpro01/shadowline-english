import type { CSSProperties } from 'react'
import type { Fx } from '../lib/duel'

/** A point on the stage, in pixels from its top left. */
export interface Spot {
  x: number
  y: number
}

/** Sparks thrown out by an impact, at these angles. */
const SPARKS = [0, 60, 120, 180, 240, 300]

/**
 * A blow drawn across the stage: gathered at the one who throws it, flying to
 * the other, bursting on them. Each skill has its own look — a blazing
 * crescent, two quick fists, a dark orb that drains life back, a pillar of
 * light, a bolt from above, a beam — and a plain hit is a burst on the target.
 * Shapes and colour only, drawn by CSS: nothing to load.
 */
export function SkillFx({ fx, me, opp }: { fx: Fx; me: Spot; opp: Spot }) {
  const mine = fx.from === 'me'
  const [a, b] = mine ? [me, opp] : [opp, me]
  const style = {
    '--ax': `${a.x}px`,
    '--ay': `${a.y}px`,
    '--tx': `${b.x}px`,
    '--ty': `${b.y}px`,
    '--span': `${Math.abs(b.x - a.x)}px`,
    '--dir': mine ? 1 : -1,
  } as CSSProperties
  const skill = fx.kind !== 'heavy' && fx.kind !== 'light'
  return (
    <div
      className="fx"
      data-fx={fx.kind}
      data-from={fx.from}
      data-ultimate={fx.ultimate ? '' : undefined}
      style={style}
      aria-hidden="true"
    >
      {skill && <span className="fx-cast" />}
      {fx.kind === 'heal' && <span className="fx-pillar" />}
      {fx.kind === 'focus' && <span className="fx-beam" />}
      {fx.kind === 'stun' ? (
        <svg className="fx-bolt" viewBox="0 0 40 120" preserveAspectRatio="none">
          <polyline points="22,0 10,48 24,50 8,120 34,40 20,38 30,0" />
        </svg>
      ) : (
        skill && fx.kind !== 'focus' && <span className="fx-shot" />
      )}
      {fx.kind === 'combo' && <span className="fx-shot fx-shot-2" />}
      <span className="fx-hit">
        {SPARKS.map((a) => (
          <i key={a} style={{ '--a': `${a}deg` } as CSSProperties} />
        ))}
      </span>
      {fx.kind === 'combo' && <span className="fx-hit fx-hit-2" />}
      {fx.kind === 'drain' && <span className="fx-back" />}
      {fx.kind === 'stun' && <span className="fx-stars">★ ★ ★</span>}
    </div>
  )
}
