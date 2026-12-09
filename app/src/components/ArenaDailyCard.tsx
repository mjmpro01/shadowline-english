import { useState } from 'react'
import { Celebrate } from './Celebrate'
import { useI18n, type Translate } from '../i18n'
import { setArenaWaiting } from '../lib/arenaDot'
import { explain } from '../lib/errors'
import { percent } from '../lib/duel'
import { useRemote } from '../lib/remote'
import { repository, type ArenaDaily, type QuestKind } from '../repository'

/**
 * The Arena's day, at the top of the Arena: the check-in round of seven days,
 * three quests from the day's duels, and a chest for all three. A reward
 * taken updates the purse and the energy above and below it.
 */
export function ArenaDailyCard({ onReward }: { onReward: () => void }) {
  const { t } = useI18n()
  const remote = useRemote('daily', () => repository.arenaDaily())
  const [day, setDay] = useState<ArenaDaily | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [cheer, setCheer] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const current = day ?? (remote.state === 'ready' ? remote.value : null)
  if (!current) return null

  const took = (next: ArenaDaily, message: string) => {
    setDay(next)
    setArenaWaiting(next.unclaimed)
    setCheer(message)
    onReward()
  }

  const checkin = async () => {
    setBusy('checkin')
    setError(null)
    try {
      const { reward, daily } = await repository.checkin()
      took(daily, reward.fillEnergy ? t('arena.daily.gotEnergy', reward.coins) : t('arena.daily.got', reward.coins))
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    } finally {
      setBusy(null)
    }
  }

  const claim = async (quest: string, coins: number, energy: number) => {
    setBusy(quest)
    setError(null)
    try {
      const next = await repository.claimQuest(quest)
      took(next, energy > 0 ? t('arena.daily.gotQuest', coins, energy) : t('arena.daily.got', coins))
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    } finally {
      setBusy(null)
    }
  }

  const { checkin: round } = current
  // The day the round has reached: today's box once checked in, otherwise
  // the one today's check-in will fill.
  const today = round.claimedToday ? ((round.streak - 1) % 7) + 1 : round.next
  const doneCount = current.quests.filter((q) => q.done).length

  return (
    <section className="card elev-sm arena-daily stack gap-3" aria-labelledby="arena-daily-title" data-testid="arena-daily">
      {cheer && <Celebrate message={cheer} onDone={() => setCheer(null)} />}
      <div className="row between wrap gap-2">
        <h2 id="arena-daily-title" style={{ margin: 0 }}>
          {t('arena.daily.title')}
        </h2>
        {round.streak > 0 && <span className="tag tag-accent">{t('arena.daily.streak', round.streak)}</span>}
      </div>

      <div className="arena-checkin" role="list" aria-label={t('arena.daily.checkin')}>
        {round.round.map((r) => {
          const state = r.day < today || (r.day === today && round.claimedToday) ? 'taken' : r.day === today ? 'today' : 'later'
          return (
            <div key={r.day} role="listitem" className="arena-checkin-day" data-state={state} data-big={r.day === 7 ? '' : undefined}>
              <span className="arena-checkin-label">{t('arena.daily.day', r.day)}</span>
              <span className="arena-checkin-icon" aria-hidden="true">
                {state === 'taken' ? '✓' : r.day === 7 ? '🎁' : '🪙'}
              </span>
              <span className="arena-checkin-coins">+{r.coins}</span>
              {r.fillEnergy && <span className="arena-checkin-energy">⚡</span>}
            </div>
          )
        })}
      </div>
      {!round.claimedToday && (
        <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={busy !== null} onClick={() => void checkin()}>
          {t('arena.daily.checkinNow', current.checkin.round[today - 1].coins)}
        </button>
      )}

      <div className="stack gap-2">
        <div className="row between">
          <strong>{t('arena.daily.quests')}</strong>
          <span className="card-meta">{t('arena.daily.questsDone', doneCount, current.quests.length)}</span>
        </div>
        <ul className="arena-quests">
          {current.quests.map((q) => (
            <li key={q.kind} className="arena-quest" data-done={q.done ? '' : undefined} data-quest={q.kind}>
              <div className="stack gap-1" style={{ flex: 1, minWidth: 0 }}>
                <span>{questLabel(t, q.kind, q.target)}</span>
                <div className="arena-quest-bar" aria-hidden="true">
                  <span style={{ width: `${percent(q.progress, q.target)}%` }} />
                </div>
                <span className="card-meta">
                  {q.progress}/{q.target} · +{q.coins} 🪙 +{q.energy} ⚡
                </span>
              </div>
              {q.claimed ? (
                <span className="tag tag-outline">{t('arena.daily.claimed')}</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!q.done || busy !== null}
                  onClick={() => void claim(q.kind, q.coins, q.energy)}
                >
                  {t('arena.daily.claim')}
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="arena-chest" data-ready={current.chest.ready ? '' : undefined}>
          <span aria-hidden="true">{current.chest.claimed ? '📭' : '🧰'}</span>
          <span style={{ flex: 1 }}>{t('arena.daily.chest', current.chest.coins)}</span>
          {current.chest.claimed ? (
            <span className="tag tag-outline">{t('arena.daily.claimed')}</span>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!current.chest.ready || busy !== null}
              onClick={() => void claim('chest', current.chest.coins, 0)}
            >
              {t('arena.daily.open')}
            </button>
          )}
        </div>
      </div>
      {error && (
        <span className="card-meta" role="alert">
          {error}
        </span>
      )}
    </section>
  )
}

function questLabel(t: Translate, kind: QuestKind, n: number): string {
  switch (kind) {
    case 'win_duels':
      return t('arena.quest.win_duels', n)
    case 'right_answers':
      return t('arena.quest.right_answers', n)
    case 'use_special':
      return t('arena.quest.use_special', n)
    case 'fight_shadow':
      return t('arena.quest.fight_shadow', n)
    case 'clear_new_floor':
      return t('arena.quest.clear_new_floor', n)
    case 'fast_answers':
      return t('arena.quest.fast_answers', n)
  }
}
