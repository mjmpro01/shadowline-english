import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import { KnightNote } from '../components/Art'
import { GameQuests } from '../components/GameQuests'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { explain } from '../lib/errors'
import { useFrame } from '../lib/frame'
import { GAMES, multiplier, scoreGame, type GameAnswer } from '../lib/games'
import { useRemote } from '../lib/remote'
import { playSentence, stopSentence } from '../lib/sentenceAudio'
import { play, setSoundOn, soundOn, unlockSound } from '../lib/sfx'
import { canSpeak, speak, stopSpeaking, unlockSpeech } from '../lib/speak'
import { repository, type GameName, type GameResult, type GameRound } from '../repository'
import { BuildGame, CafeGame, CatchGame, EarGame, HuntGame, MatchGame } from './GamePlay'

const PLAY = { catch: CatchGame, build: BuildGame, match: MatchGame, hunt: HuntGame, cafe: CafeGame, ear: EarGame }

/** One game at one level: how it is played, the play, and what it came to. */
export function GameScreen() {
  const { game = '' } = useParams()
  const [params] = useSearchParams()
  const level = params.get('level') ?? 'A1'
  const [round, setRound] = useState(1)
  return <Round key={`${game}/${level}/${round}`} game={game} level={level} started={round > 1} onAgain={() => setRound((r) => r + 1)} />
}

function GamesBack() {
  const t = useT()
  return (
    <Link to="/games" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('games.all')}
    </Link>
  )
}

interface RoundProps {
  game: string
  level: string
  /** Played again: no need to be told how once more. */
  started: boolean
  onAgain: () => void
}

function Round({ game, level, started, onAgain }: RoundProps) {
  const t = useT()
  const [playing, setPlaying] = useState(started)
  const [answers, setAnswers] = useState<GameAnswer[] | null>(null)
  const remote = useRemote('', () => repository.gameRound(game, level))
  const rules = GAMES.find((g) => g.name === game)

  useEffect(() => () => stopSentence(), [])

  if (remote.state === 'loading') return <Loading />
  if (remote.state === 'error' || !rules) {
    return (
      <div className="stack gap-3">
        <GamesBack />
        <h1 style={{ margin: 0 }}>{t('nav.games')}</h1>
        <div className="card-meta" role="alert">
          {remote.state === 'error' && remote.status !== 404 ? remote.message : t('games.unknown')}
        </div>
      </div>
    )
  }
  if (answers) return <Outcome game={rules.name} level={level} answers={answers} round={remote.value} onAgain={onAgain} />
  if (playing) return <Playing game={rules.name} seconds={rules.seconds} round={remote.value} onDone={setAnswers} />
  return (
    <div className="stack gap-4 game">
      <GamesBack />
      <h1 style={{ margin: 0 }}>
        {t(`games.${rules.name}`)} <span className="tag tag-neutral">{level}</span>
      </h1>
      <KnightNote mood="hurry">
        <ul className="game-rules">
          <li>{t(`games.${rules.name}.how`)}</li>
          <li>{t('games.howTime', rules.seconds)}</li>
          <li>{t('games.howCombo')}</li>
        </ul>
      </KnightNote>
      <button
        type="button"
        className="btn btn-primary"
        autoFocus
        onClick={() => {
          unlockSpeech()
          unlockSound()
          setPlaying(true)
        }}
      >
        {t('games.start')}
      </button>
    </div>
  )
}

interface PlayingProps {
  game: GameName
  seconds: number
  round: GameRound
  onDone: (answers: GameAnswer[]) => void
}

/** The clock, the score and the run, around the game itself. The clock stands
 *  still while an answer is being shown. */
function Playing({ game, seconds, round, onDone }: PlayingProps) {
  const t = useT()
  const [answers, setAnswers] = useState<GameAnswer[]>([])
  const [left, setLeft] = useState(seconds)
  const [held, setHeld] = useState(false)
  const [sound, setSound] = useState(soundOn)
  const ms = useRef(seconds * 1000)
  const given = useRef<GameAnswer[]>([])
  const over = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const { score, run } = scoreGame(answers)
  const Game = PLAY[game]

  useEffect(() => () => clearTimeout(timer.current), [])

  const finish = useCallback(() => {
    if (over.current) return
    over.current = true
    clearTimeout(timer.current)
    stopSpeaking()
    onDone(given.current)
  }, [onDone])

  useFrame(!held, (dt) => {
    ms.current -= dt
    setLeft(Math.max(0, Math.ceil(ms.current / 1000)))
    if (ms.current <= 0) finish()
  })

  const answer = useCallback((word: string, right: boolean) => {
    if (over.current) return
    given.current = [...given.current, { word, right }]
    setAnswers(given.current)
    play(right ? 'right' : 'wrong')
  }, [])

  const hold = useCallback((wait: number, then: () => void) => {
    setHeld(true)
    timer.current = setTimeout(() => {
      setHeld(false)
      then()
    }, wait)
  }, [])

  return (
    <div className="stack gap-4 game" data-testid="game-play">
      <h1 className="visually-hidden">{t(`games.${game}`)}</h1>
      <div className="game-bar">
        <span className="game-clock" data-low={left <= 10 || undefined} role="timer" aria-label={t('games.left', left)}>
          {left}
        </span>
        <span className="game-score" data-testid="game-score">
          {score}
        </span>
        <span className="game-combo" data-on={multiplier(run) > 1 || undefined} key={multiplier(run)}>
          {t('games.combo', multiplier(run))}
        </span>
        <button
          type="button"
          className="btn btn-ghost"
          aria-label={t(sound ? 'arena.sound.off' : 'arena.sound.on')}
          onClick={() => {
            setSoundOn(!sound)
            setSound(!sound)
          }}
        >
          <span aria-hidden="true">{sound ? '🔔' : '🔕'}</span>
        </button>
        <Link to="/games" className="btn btn-ghost" aria-label={t('games.quit')}>
          <Icon name="x" size={18} />
        </Link>
      </div>
      <div className="game-time" aria-hidden="true">
        <span style={{ width: `${(left / seconds) * 100}%` }} />
      </div>
      <Game words={round.words} lines={round.lines ?? []} orders={round.orders ?? []} menu={round.menu ?? []} sounds={round.sounds ?? []} run={run} held={held} onAnswer={answer} hold={hold} onOut={finish} />
    </div>
  )
}

interface OutcomeProps {
  game: GameName
  level: string
  answers: GameAnswer[]
  round: GameRound
  onAgain: () => void
}

/** The score, kept as the screen opens, and the words to look at again. */
function Outcome({ game, level, answers, round, onAgain }: OutcomeProps) {
  const t = useT()
  const [tries, setTries] = useState(0)
  const [result, setResult] = useState<GameResult | null>(null)
  const [error, setError] = useState('')
  const { score, streak } = scoreGame(answers)
  const right = answers.filter((a) => a.right).length
  const missed = answers.filter((a) => !a.right).flatMap((a) => round.words.find((w) => w.word === a.word) ?? [])

  useEffect(() => {
    if (!answers.length) return
    repository
      .finishGame(game, { round: round.id, answers })
      .then((r) => {
        setError('')
        setResult(r)
        if (r.record) play('win')
      })
      .catch((err: unknown) => setError(explain(err, t, t('games.notSaved'))))
    // Once a play, and again only when asked to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tries])

  return (
    <div className="stack gap-4 game" data-testid="game-done">
      <GamesBack />
      <h1 style={{ margin: 0 }}>
        {t(`games.${game}`)} <span className="tag tag-neutral">{level}</span>
      </h1>
      <KnightNote mood={right ? 'done' : 'sleep'}>
        <strong className="game-final">{t('games.points', score)}</strong>
        <div role="status">
          {!answers.length ? t('games.none') : result?.record ? t('games.record') : result ? t('games.best', result.best) : ''}
        </div>
        <div className="card-meta">{t('games.summary', right, answers.length, streak)}</div>
        {!!result?.points && <div>{t('games.board.worth', result.points)}</div>}
        {!!result?.coins && <div className="games-coins">{t('games.earned', result.coins)}</div>}
      </KnightNote>
      {error && (
        <div className="row gap-2" role="alert">
          {error}
          <button type="button" className="btn btn-secondary" onClick={() => setTries((n) => n + 1)}>
            {t('common.retry')}
          </button>
        </div>
      )}
      <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" autoFocus onClick={onAgain}>
          {t('games.again')}
        </button>
        <Link to="/games" className="btn btn-secondary">
          {t('games.other')}
        </Link>
      </div>
      {/* Once the play is kept, so that it counts. */}
      {(result || !answers.length) && <GameQuests />}
      {right < answers.length && (
        <section className="stack gap-2" aria-labelledby="game-missed">
          <h2 id="game-missed" style={{ margin: 0 }}>
            {t(game === 'hunt' ? 'games.hunt.missed' : game === 'cafe' ? 'games.cafe.missed' : 'games.missed')}
          </h2>
          {game !== 'cafe' && <div className="card-meta">{t('games.missedBody')}</div>}
          <ul className="game-missed">
            {(round.orders ?? [])
              .filter((o) => answers.some((a) => !a.right && a.word === o.id))
              .map((o) => (
                <li key={o.id} lang="en">
                  {canSpeak() && (
                    <button type="button" className="btn btn-ghost" aria-label={t('games.hear', o.say)} onClick={() => speak(o.say, { voice: o.look.female ? 0 : 1 })}>
                      <Icon name="volume" size={18} />
                    </button>
                  )}
                  <span className="stack" style={{ gap: 0 }}>
                    <span>{o.say}</span>
                    <strong>{round.menu?.map((f) => f.options.find((x) => x.id === o.ticket[f.id])?.label).join(' · ')}</strong>
                  </span>
                </li>
              ))}
            {(round.sounds ?? [])
              .filter((q) => answers.some((a) => !a.right && a.word === q.id))
              .map((q) => (
                <li key={q.id} className="ear-missed">
                  {/* The one that was said first, then what it is not. */}
                  {[...q.options].sort((a, b) => Number(b.word === q.word) - Number(a.word === q.word)).map((o) => (
                    <span key={o.word} className="row gap-1">
                      {canSpeak() && (
                        <button type="button" className="btn btn-ghost" aria-label={t('games.hear', o.word)} onClick={() => speak(o.word)}>
                          <Icon name="volume" size={18} />
                        </button>
                      )}
                      <span className="stack" style={{ gap: 0 }}>
                        <span>
                          {o.word === q.word ? <strong lang="en">{o.word}</strong> : <span lang="en">{o.word}</span>} <span className="mono">/{o.ipa}/</span>
                        </span>
                        <span className="card-meta">{o.meaningVi}</span>
                      </span>
                    </span>
                  ))}
                  <span className="card-meta">{q.why}</span>
                </li>
              ))}
            {(round.lines ?? [])
              .filter((l) => answers.some((a) => !a.right && a.word === l.id))
              .map((l) => {
                const whole = l.words.map((w, i) => (i === l.at ? l.right : w)).join(' ')
                return (
                  <li key={l.id}>
                    {canSpeak() && (
                      <button type="button" className="btn btn-ghost" aria-label={t('games.hear', whole)} onClick={() => speak(whole)}>
                        <Icon name="volume" size={18} />
                      </button>
                    )}
                    <span className="stack" style={{ gap: 0 }}>
                      <span lang="en">
                        {l.words.slice(0, l.at).join(' ')} <s>{l.words[l.at]}</s> <strong>{l.right}</strong> {l.words.slice(l.at + 1).join(' ')}
                      </span>
                      <span className="card-meta">{l.why}</span>
                    </span>
                  </li>
                )
              })}
            {missed.map((w) => (
              <li key={w.word}>
                {(canSpeak() || w.clipId) && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-label={t('games.hear', w.word)}
                    onClick={() => (game === 'build' ? void playSentence(w.example, w.clipId) : speak(w.word))}
                  >
                    <Icon name="volume" size={18} />
                  </button>
                )}
                <span className="stack" style={{ gap: 0 }}>
                  <strong lang="en">{game === 'build' ? w.example : w.word}</strong>
                  <span className="card-meta">{game === 'build' ? w.exampleVi : w.meaningVi}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
