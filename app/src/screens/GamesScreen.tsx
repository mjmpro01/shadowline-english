import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { Medal } from '../components/Art'
import { GameQuests } from '../components/GameQuests'
import { Loading } from '../components/LoadState'
import { LookScene } from '../components/LookScene'
import { GAMES } from '../lib/games'
import { useRemote } from '../lib/remote'
import { repository, type GamesState, type WordLevel } from '../repository'
import '../styles/arena.css'

const LEVELS: WordLevel[] = ['A1', 'A2', 'B1', 'B2']

/** Trò chơi: the quick games, at a level the learner picks, the cases and the rooms. */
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
      <GameQuests folds />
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
        <Link to="/games/look" className="card elev-sm train-choice" data-testid="game-look">
          <span className="look-cover">
            <LookScene picture={{ who: 'boy', verb: 'jump', object: '' }} fills />
            <LookScene picture={{ who: 'girl', verb: 'dance', object: '' }} fills />
          </span>
          <span className="stack train-choice-text" style={{ gap: 4 }}>
            <span className="card-title">{t('look.title')}</span>
            <span className="card-meta">{t('look.body')}</span>
            <span className="games-best">{t('look.range')}</span>
          </span>
        </Link>
        <Link to="/games/detective" className="card elev-sm train-choice" data-testid="game-detective">
          <img src="/ui/train-detective.webp" alt="" aria-hidden="true" width={720} height={480} decoding="async" />
          <span className="stack train-choice-text" style={{ gap: 4 }}>
            <span className="card-title">{t('cases.title')}</span>
            <span className="card-meta">{t('cases.body')}</span>
            <span className="games-best">{t('cases.range')}</span>
          </span>
        </Link>
        <Link to="/games/escape" className="card elev-sm train-choice" data-testid="game-escape">
          <img src="/arena/stages/tower.png" alt="" aria-hidden="true" className="case-stage" decoding="async" />
          <span className="stack train-choice-text" style={{ gap: 4 }}>
            <span className="card-title">{t('escape.title')}</span>
            <span className="card-meta">{t('escape.body')}</span>
            <span className="games-best">{t('escape.range')}</span>
          </span>
        </Link>
      </div>
      <WeekBoard />
      <Link to="/arena" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
        {t('games.arena')}
      </Link>
    </>
  )
}

/** The week's board: each learner's best play in each game, added up. */
function WeekBoard() {
  const t = useT()
  const remote = useRemote('', () => repository.gameBoard())
  if (remote.state !== 'ready') return null
  const board = remote.value
  return (
    <section className="stack gap-2" aria-labelledby="games-board">
      <div className="row between wrap gap-2">
        <h2 id="games-board" style={{ margin: 0 }}>
          {t('games.board.title')}
        </h2>
        <span className="tag tag-neutral">{t('arena.board.endsIn', Math.max(1, board.daysLeft))}</span>
      </div>
      <div className="card-meta">{t('games.board.intro')}</div>
      <div className="card-meta">{LEVELS.map((l) => `${l} ×${board.weights[l] / 100}`).join(' · ')}</div>
      {board.lastWeek.length > 0 && (
        <div className="card-meta">
          {t('arena.board.lastWeek')}{' '}
          {board.lastWeek.map((p, i) => (
            <span key={p.userId}>
              {i > 0 && ' · '}
              <Medal place={p.rank} size={18} /> {p.name}
            </span>
          ))}
        </div>
      )}
      {board.rows.length === 0 ? (
        <div className="card-meta">{t('games.board.empty')}</div>
      ) : (
        <ol className="arena-board games-board" data-testid="games-board">
          {board.rows.map((row) => (
            <li key={row.userId} data-you={row.isYou || undefined}>
              <span className="mono arena-board-rank">{row.rank <= 3 ? <Medal place={row.rank} size={22} label={`#${row.rank}`} /> : row.rank}</span>
              <strong>
                {row.name}
                {row.isYou && ` (${t('dash.you')})`}
              </strong>
              <span className="card-meta">{t('games.board.games', row.games, GAMES.length)}</span>
              <span className="mono">{t('arena.board.points', row.points)}</span>
            </li>
          ))}
        </ol>
      )}
      {board.you && <div className="card-meta">{t('arena.board.you', board.you.rank, board.you.points)}</div>}
    </section>
  )
}
