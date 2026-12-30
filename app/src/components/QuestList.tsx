import { useT } from '../i18n'
import { percent } from '../lib/duel'
import '../styles/arena.css'

interface Quest {
  kind: string
  label: string
  target: number
  progress: number
  done: boolean
  claimed: boolean
  /** What it pays, in words. */
  pays: string
}

interface Props {
  /** Left out where it is said above the list. */
  title?: string
  quests: Quest[]
  chest: { ready: boolean; claimed: boolean; coins: number }
  /** A reward is being taken. */
  busy: boolean
  /** Takes a quest's reward, or the chest's ("chest"). */
  onClaim: (kind: string) => void
}

/** A day's three quests, how far each is, and the chest for all of them. */
export function QuestList({ title, quests, chest, busy, onClaim }: Props) {
  const t = useT()
  return (
    <div className="stack gap-2">
      {title && (
        <div className="row between">
          <strong>{title}</strong>
          <span className="card-meta">{t('arena.daily.questsDone', quests.filter((q) => q.done).length, quests.length)}</span>
        </div>
      )}
      <ul className="arena-quests">
        {quests.map((q) => (
          <li key={q.kind} className="arena-quest" data-done={q.done ? '' : undefined} data-quest={q.kind}>
            <div className="stack gap-1" style={{ flex: 1, minWidth: 0 }}>
              <span>{q.label}</span>
              <div className="arena-quest-bar" aria-hidden="true">
                <span style={{ width: `${percent(q.progress, q.target)}%` }} />
              </div>
              <span className="card-meta">
                {q.progress}/{q.target} · {q.pays}
              </span>
            </div>
            {q.claimed ? (
              <span className="tag tag-outline">{t('arena.daily.claimed')}</span>
            ) : (
              <button type="button" className="btn btn-secondary" disabled={!q.done || busy} onClick={() => onClaim(q.kind)}>
                {t('arena.daily.claim')}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="arena-chest" data-ready={chest.ready ? '' : undefined}>
        <span aria-hidden="true">{chest.claimed ? '📭' : '🧰'}</span>
        <span style={{ flex: 1 }}>{t('arena.daily.chest', chest.coins)}</span>
        {chest.claimed ? (
          <span className="tag tag-outline">{t('arena.daily.claimed')}</span>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!chest.ready || busy} onClick={() => onClaim('chest')}>
            {t('arena.daily.open')}
          </button>
        )}
      </div>
    </div>
  )
}
