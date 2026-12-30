import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { Stars } from '../components/Stars'
import { useRemote } from '../lib/remote'
import { repository, type CaseCard } from '../repository'

/** Thám tử: the mysteries to solve, by level. */
export function CasesScreen() {
  const { t } = useI18n()
  const remote = useRemote('', () => repository.cases())
  return (
    <div className="stack gap-6">
      <div className="stack gap-2">
        <Link to="/games" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
          <Icon name="chevron-left" size={16} />
          {t('games.all')}
        </Link>
        <h1 style={{ margin: 0 }}>{t('cases.title')}</h1>
        <div className="card-meta">{t('cases.intro')}</div>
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
            <strong data-testid="cases-solved">
              {t('cases.solved', remote.value.cases.filter((c) => c.stars).length, remote.value.cases.length)}
            </strong>
            <span className="games-coins">{remote.value.paid ? t('games.paid') : t('cases.coins', remote.value.coins)}</span>
          </div>
          {[...new Set(remote.value.cases.map((c) => c.level))].map((level) => (
            <section key={level} className="stack gap-3" aria-labelledby={`cases-${level}`}>
              <h2 id={`cases-${level}`} style={{ margin: 0 }}>
                {t('games.level')} {level}
              </h2>
              <div className="train-grid">
                {remote.value.cases
                  .filter((c) => c.level === level)
                  .map((c) => (
                    <Card key={c.id} c={c} />
                  ))}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}

function Card({ c }: { c: CaseCard }) {
  const { t, locale } = useI18n()
  return (
    <Link to={`/games/detective/${c.id}`} className="card elev-sm train-choice" data-testid={`case-${c.id}`}>
      <img className="case-stage" src={`/arena/stages/${c.stage}.png`} alt="" aria-hidden="true" loading="lazy" decoding="async" />
      <span className="stack train-choice-text" style={{ gap: 2 }}>
        <span className="card-title" lang="en">
          {c.title.en}
        </span>
        {locale === 'vi' && <span>{c.title.vi}</span>}
        {c.stars === null ? (
          <span className="games-coins">{t('cases.open')}</span>
        ) : c.stars === 0 ? (
          <span>{t('cases.unsolved')}</span>
        ) : (
          <Stars n={c.stars} />
        )}
      </span>
    </Link>
  )
}
