import { useState } from 'react'
import { Celebrate } from './Celebrate'
import { QuestList } from './QuestList'
import { useT, type Translate } from '../i18n'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { repository, type GameQuestKind, type GameQuests as Day } from '../repository'

/** The day's quests in the games: on their page, and after each play. `folds`
 *  keeps them to one line on a phone, above the games, until a reward waits. */
export function GameQuests({ folds = false }: { folds?: boolean }) {
  const t = useT()
  const remote = useRemote('', () => repository.gameQuests())
  const [taken, setTaken] = useState<Day | null>(null)
  const [open, setOpen] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [cheer, setCheer] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const day = taken ?? (remote.state === 'ready' ? remote.value : null)
  if (!day) return null
  const waiting = day.quests.some((q) => q.done && !q.claimed) || (day.chest.ready && !day.chest.claimed)

  const claim = async (kind: string) => {
    setBusy(true)
    setError(null)
    try {
      setTaken(await repository.claimGameQuest(kind))
      setCheer(t('arena.daily.got', day.quests.find((q) => q.kind === kind)?.coins ?? day.chest.coins))
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card elev-sm" aria-label={t('games.quests')} data-testid="game-quests">
      {cheer && <Celebrate message={cheer} onDone={() => setCheer(null)} />}
      <details className="quest-fold" open={open ?? (!folds || waiting || window.matchMedia('(min-width: 700px)').matches)} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <strong>{t('games.quests')}</strong>
          <span className="card-meta">{t('arena.daily.questsDone', day.quests.filter((q) => q.done).length, day.quests.length)}</span>
        </summary>
        <QuestList
          quests={day.quests.map((q) => ({ ...q, label: label(t, q.kind, q.target), pays: `+${q.coins} 🪙` }))}
          chest={day.chest}
          busy={busy}
          onClaim={(kind) => void claim(kind)}
        />
      </details>
      {error && (
        <span className="card-meta" role="alert">
          {error}
        </span>
      )}
    </section>
  )
}

function label(t: Translate, kind: GameQuestKind, n: number): string {
  return t(`games.quest.${kind}`, n)
}
