import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { Stars } from '../components/Stars'
import { useRemote } from '../lib/remote'
import { repository, type RoomCard } from '../repository'

/** Thoát khỏi phòng: the rooms to get out of, by level. */
export function EscapesScreen() {
  const { t } = useI18n()
  const remote = useRemote('', () => repository.rooms())
  return (
    <div className="stack gap-6">
      <div className="stack gap-2">
        <Link to="/games" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
          <Icon name="chevron-left" size={16} />
          {t('games.all')}
        </Link>
        <h1 style={{ margin: 0 }}>{t('escape.title')}</h1>
        <div className="card-meta">{t('escape.intro')}</div>
      </div>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : (
        <>
          <div className="row between wrap gap-2">
            <strong data-testid="rooms-left">
              {t('escape.left', remote.value.rooms.filter((r) => r.stars).length, remote.value.rooms.length)}
            </strong>
            <span className="games-coins">{remote.value.paid ? t('games.paid') : t('escape.coins', remote.value.coins)}</span>
          </div>
          {[...new Set(remote.value.rooms.map((r) => r.level))].map((level) => (
            <section key={level} className="stack gap-3" aria-labelledby={`rooms-${level}`}>
              <h2 id={`rooms-${level}`} style={{ margin: 0 }}>
                {t('games.level')} {level}
              </h2>
              <div className="room-cards">
                {remote.value.rooms
                  .filter((r) => r.level === level)
                  .map((r) => (
                    <Card key={r.id} r={r} />
                  ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

function Card({ r }: { r: RoomCard }) {
  const { t, locale } = useI18n()
  return (
    <Link to={`/games/escape/${r.id}`} className="card elev-sm room-card" data-testid={`room-${r.id}`}>
      <span className="room-icon" aria-hidden="true">
        {r.icon}
      </span>
      <span className="stack" style={{ gap: 2, minWidth: 0 }}>
        <span className="card-title" lang="en">
          {r.title.en}
        </span>
        {locale === 'vi' && <span>{r.title.vi}</span>}
        {r.stars ? <Stars n={r.stars} /> : <span className="games-coins">{t('escape.locks', r.opened, r.locks)}</span>}
      </span>
    </Link>
  )
}
