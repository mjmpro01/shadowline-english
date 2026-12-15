import { useState } from 'react'
import { Medal } from './Art'
import { useNavigate } from 'react-router-dom'
import { FighterSprite } from './FighterSprite'
import { useI18n } from '../i18n'
import { bossDaysLeft, percent } from '../lib/duel'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { PHONE, useViewport } from '../lib/viewport'
import { repository, type WorldBoss } from '../repository'

/**
 * The week's boss: one fighter every learner fights together. Its health bar
 * is shared; each learner has three fights a day, and the damage board ranks
 * who hit it hardest.
 */
export function WorldBossSection() {
  const { t, locale } = useI18n()
  const lang = locale === 'vi' ? 'vi' : 'en'
  const navigate = useNavigate()
  const { width } = useViewport()
  const remote = useRemote('boss', () => repository.worldBoss())
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  if (remote.state !== 'ready') return null
  const boss: WorldBoss = remote.value
  const name = boss.character.name[lang]

  const fight = async () => {
    setBusy(true)
    setNote(null)
    try {
      await repository.startBossDuel()
      navigate('/arena/duel')
    } catch (err) {
      setNote(explain(err, t, t('error.server')))
      setBusy(false)
    }
  }

  const canFight = boss.activeDuel !== null || (!boss.defeated && boss.fightsLeft > 0)
  const why = boss.defeated ? null : boss.fightsLeft === 0 && boss.activeDuel === null ? t('arena.boss.tiredToday') : null

  return (
    <section className="card elev-sm world-boss stack gap-3" aria-labelledby="world-boss-title" data-testid="world-boss" data-defeated={boss.defeated || undefined}>
      <div className="row between wrap gap-2">
        <div>
          <span className="card-kicker">{t('arena.boss.kicker')}</span>
          <h2 id="world-boss-title" style={{ margin: 0 }}>
            {name}
          </h2>
        </div>
        <span className="tag tag-neutral">{t('arena.board.endsIn', bossDaysLeft(boss.endsAt))}</span>
      </div>

      <div className="world-boss-main">
        <div className="world-boss-figure">
          <FighterSprite character={boss.character} facing="left" size={width < PHONE ? 96 : 128} animation={boss.defeated ? 'ko' : 'idle'} />
        </div>
        <div className="stack gap-2" style={{ minWidth: 0, flex: 1 }}>
          <div className="card-meta world-boss-intro">{t('arena.boss.intro')}</div>
          <div
            className="world-boss-bar"
            role="meter"
            aria-label={t('arena.boss.health', name)}
            aria-valuemin={0}
            aria-valuemax={boss.hpMax}
            aria-valuenow={boss.hp}
          >
            <span style={{ width: `${percent(boss.hp, boss.hpMax)}%` }} />
          </div>
          <span className="mono world-boss-hp" data-testid="boss-hp">
            {t('arena.boss.left', boss.hp.toLocaleString(locale), boss.hpMax.toLocaleString(locale))}
          </span>
          {boss.defeated ? (
            <div className="world-boss-fallen" role="status">
              🏆 {t('arena.boss.fallen')}
            </div>
          ) : (
            <div className="card-meta" data-testid="boss-fights">
              {t('arena.boss.fights', boss.fightsToday, boss.fightsToday + boss.fightsLeft)}
              {boss.myDamage > 0 && <> · {t('arena.boss.mine', boss.myDamage.toLocaleString(locale))}</>}
            </div>
          )}
          {!boss.defeated && (
            <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
              <button type="button" className="btn btn-primary" disabled={busy || !canFight} onClick={() => void fight()}>
                {boss.activeDuel !== null ? t('arena.tower.continue') : t('arena.boss.fight')}
              </button>
              {why && <span className="card-meta">{why}</span>}
            </div>
          )}
          {note && (
            <div className="card-meta" role="alert">
              {note}
            </div>
          )}
          <div className="card-meta">{t('arena.boss.prizes')}</div>
        </div>
      </div>

      <div className="stack gap-1">
        <span className="card-kicker">{t('arena.boss.board')}</span>
        {boss.board.length === 0 ? (
          <div className="card-meta">{t('arena.boss.noneYet')}</div>
        ) : (
          <ol className="arena-board" aria-label={t('arena.boss.board')}>
            {boss.board.map((row) => (
              <li key={`${row.rank}-${row.name}`} data-you={row.isYou || undefined}>
                <span className="mono arena-board-rank">{row.rank <= 3 ? <Medal place={row.rank} size={22} label={`#${row.rank}`} /> : row.rank}</span>
                <strong>{row.name}</strong>
                <span />
                <span className="mono">{t('arena.boss.damage', row.damage.toLocaleString(locale))}</span>
              </li>
            ))}
          </ol>
        )}
        {boss.you && <div className="card-meta">{t('arena.boss.you', boss.you.rank, boss.you.damage.toLocaleString(locale))}</div>}
      </div>

      {boss.lastWeek && (
        <div className="card-meta" data-testid="boss-last-week">
          {boss.lastWeek.defeated
            ? t('arena.boss.lastFell', boss.lastWeek.character.name[lang], boss.lastWeek.coins)
            : t('arena.boss.lastStood', boss.lastWeek.character.name[lang], boss.lastWeek.coins)}
        </div>
      )}
    </section>
  )
}
