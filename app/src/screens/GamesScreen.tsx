import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { Loading } from '../components/LoadState'
import { GAMES } from '../lib/games'
import { useRemote } from '../lib/remote'
import { repository, type GamesState, type WordLevel } from '../repository'

const LEVELS: WordLevel[] = ['A1', 'A2', 'B1', 'B2']

/** Trò chơi: three quick games on the word bank, at a level the learner picks. */
export function GamesScreen() {
  const t = useT()
  const remote = useRemote('', () => repository.games())
  return (
    <div className="stack gap-6">
      <div className="stack" style={{ gap: 4 }}>
        <h1 style={{ margin: 0 }}>{t('nav.games')}</h1>
        <div className="card-meta">{t('games.intro')}</div>
      </div>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : (
        <Hub state={remote.value} />
      )}
    </div>
  )
}

function Hub({ state }: { state: GamesState }) {
  const t = useT()
  const [level, setLevel] = useState(state.level)
  return (
    <>
      <div className="row gap-2 games-levels" role="group" aria-label={t('games.level')}>
        <span className="card-meta">{t('games.level')}</span>
        {LEVELS.map((l) => (
          <button key={l} type="button" className="topic-chip" aria-pressed={l === level} onClick={() => setLevel(l)}>
            {l}
          </button>
        ))}
      </div>
      <div className="train-grid games-grid">
        {GAMES.map((g) => {
          const best = state.best.find((b) => b.game === g.name && b.level === level)
          return (
            <Link key={g.name} to={`/games/${g.name}?level=${level}`} className="card elev-sm train-choice" data-testid={`game-${g.name}`}>
              <img src={g.art} alt="" aria-hidden="true" width={720} height={480} decoding="async" />
              <span className="stack train-choice-text" style={{ gap: 4 }}>
                <span className="card-title">{t(`games.${g.name}`)}</span>
                <span className="card-meta">{t(`games.${g.name}.body`)}</span>
                <span className="games-best">{best ? t('games.best', best.score) : t('games.noBest')}</span>
                <span className="games-coins">{state.paid.includes(g.name) ? t('games.paid') : t('games.coins', state.coins)}</span>
              </span>
            </Link>
          )
        })}
      </div>
      <Link to="/arena" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
        {t('games.arena')}
      </Link>
    </>
  )
}
