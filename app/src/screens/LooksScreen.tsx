import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { LookScene } from '../components/LookScene'
import { Stars } from '../components/Stars'
import { useRemote } from '../lib/remote'
import { repository, type LookCard } from '../repository'

/** Nhìn là hiểu: the lessons in pictures, by level. */
export function LooksScreen() {
  const { t } = useI18n()
  const remote = useRemote('', () => repository.lookUnits())
  return (
    <div className="stack gap-6">
      <div className="stack gap-2">
        <Link to="/games" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
          <Icon name="chevron-left" size={16} />
          {t('games.all')}
        </Link>
        <h1 style={{ margin: 0 }}>{t('look.title')}</h1>
        <div className="card-meta">{t('look.intro')}</div>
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
            <strong data-testid="look-done">
              {t('look.done', remote.value.units.filter((u) => u.stars).length, remote.value.units.length)}
            </strong>
            <span className="games-coins">{remote.value.paid ? t('games.paid') : t('look.coins', remote.value.coins)}</span>
          </div>
          {remote.value.units.some((u) => u.stars) && (
            <Link to="/games/look/practice" className="card elev-sm look-more" data-testid="look-practice">
              <LookScene picture={{ who: 'woman', verb: 'listen', object: '' }} />
              <span className="stack gap-1">
                <span className="card-title">{t('look.practice')}</span>
                <span>{t('look.practice.body')}</span>
              </span>
            </Link>
          )}
          {[...new Set(remote.value.units.map((u) => u.level))].map((level) => (
            <section key={level} className="stack gap-3" aria-labelledby={`look-${level}`}>
              <h2 id={`look-${level}`} style={{ margin: 0 }}>
                {t('games.level')} {level}
              </h2>
              <div className="look-cards">
                {remote.value.units
                  .filter((u) => u.level === level)
                  .map((u) => (
                    <Card key={u.id} u={u} />
                  ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

function Card({ u }: { u: LookCard }) {
  const { locale } = useI18n()
  return (
    <Link to={`/games/look/${u.id}`} className="card elev-sm look-card" data-testid={`look-${u.id}`}>
      <LookScene picture={u.cover} />
      <span className="row between gap-2">
        <span className="card-title" lang="en">
          {u.title.en}
        </span>
        {u.stars !== null && <Stars n={u.stars} />}
      </span>
      {locale === 'vi' && <span>{u.title.vi}</span>}
      <span className="card-meta" lang="en">
        {u.words.join(' · ')}
      </span>
    </Link>
  )
}
