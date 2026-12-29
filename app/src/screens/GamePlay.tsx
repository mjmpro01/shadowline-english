import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { Icon } from '../components/Icon'
import { catchLanes, fallMs, matchBoards, sentenceTiles, shuffled } from '../lib/games'
import { useFrame } from '../lib/frame'
import { playSentence } from '../lib/sentenceAudio'
import { canSpeak, speak } from '../lib/speak'
import type { BankWord } from '../repository'

interface GameProps {
  words: BankWord[]
  /** Right answers in a row. */
  run: number
  /** An answer is being shown: the clock stands still, nothing is taken. */
  held: boolean
  onAnswer: (word: string, right: boolean) => void
  /** Stops the clock for a moment, then goes on. */
  hold: (ms: number, then: () => void) => void
  /** There are no words left. */
  onOut: () => void
}

/** Hears 1–9 as a pick of that number, away from a field. */
function useNumberKeys(pick: (i: number) => void) {
  const latest = useRef(pick)
  useEffect(() => {
    latest.current = pick
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (/^[1-9]$/.test(e.key)) latest.current(Number(e.key) - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** Nghe và bắt từ: a word is said, four fall, and the one said is caught before
 *  it lands. The whole lane is the button, so a moving word is easy to tap. */
export function CatchGame({ words, run, held, onAnswer, hold, onOut }: GameProps) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  // With no voice to hear, or by choice, the meaning is shown instead.
  const [meaning, setMeaning] = useState(!canSpeak())
  const field = useRef<HTMLDivElement>(null)
  const fallen = useRef(0)
  const target = words[at]
  const lanes = useMemo(() => catchLanes(words, at), [words, at])

  useEffect(() => {
    if (!meaning) speak(target.word)
  }, [target, meaning])

  const pick = (word: string) => {
    if (held || picked !== null) return
    const right = word === target.word
    setPicked(word)
    onAnswer(target.word, right)
    hold(right ? 700 : 2000, () => {
      if (at + 1 >= words.length) return onOut()
      fallen.current = 0
      field.current?.style.setProperty('--fall', '0')
      setPicked(null)
      setAt(at + 1)
    })
  }

  useFrame(!held, (dt) => {
    fallen.current += dt / fallMs(run)
    field.current?.style.setProperty('--fall', String(Math.min(1, fallen.current)))
    if (fallen.current >= 1) pick('')
  })
  useNumberKeys((i) => lanes[i] && pick(lanes[i].word))

  return (
    <div className="stack gap-3">
      <div className="game-ask">
        {picked !== null ? (
          <p role="status" data-right={picked === target.word}>
            <strong lang="en">{target.word}</strong> = {target.meaningVi}
          </p>
        ) : meaning ? (
          <p>{target.meaningVi}</p>
        ) : (
          <button type="button" className="btn btn-secondary" onClick={() => speak(target.word)}>
            <Icon name="volume" size={18} />
            {t('arena.ask.hearAgain')}
          </button>
        )}
      </div>
      <div className="game-field" ref={field} data-testid="game-field" data-target={target.word}>
        {lanes.map((w, i) => (
          <button
            key={`${at}/${w.word}`}
            type="button"
            className="game-lane"
            lang="en"
            data-state={picked === null ? undefined : w.word === target.word ? 'right' : w.word === picked ? 'wrong' : 'gone'}
            onClick={() => pick(w.word)}
          >
            <span className="game-falling">{w.word}</span>
            <kbd className="duel-kbd">{i + 1}</kbd>
          </button>
        ))}
        <span className="game-fall-bar" aria-hidden="true" />
      </div>
      {canSpeak() && (
        <button type="button" className="link-button" style={{ alignSelf: 'center' }} onClick={() => setMeaning(!meaning)}>
          {t(meaning ? 'games.useSound' : 'games.useMeaning')}
        </button>
      )}
    </div>
  )
}

/** Xếp câu: the words of a sentence, tapped in order. One slip is forgiven;
 *  the second shows the sentence. */
export function BuildGame({ words, held, onAnswer, hold, onOut }: GameProps) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [placed, setPlaced] = useState<number[]>([])
  const [slip, setSlip] = useState<number | null>(null)
  const [state, setState] = useState<'right' | 'wrong' | null>(null)
  const word = words[at]
  const order = useMemo(() => word.example.trim().split(/\s+/), [word])
  const tiles = useMemo(() => sentenceTiles(word.example), [word])

  const end = (right: boolean) => {
    setState(right ? 'right' : 'wrong')
    onAnswer(word.word, right)
    void playSentence(word.example, word.clipId)
    hold(right ? 1400 : 3000, () => {
      if (at + 1 >= words.length) return onOut()
      setPlaced([])
      setSlip(null)
      setState(null)
      setAt(at + 1)
    })
  }

  const tap = (i: number) => {
    if (held || state || placed.includes(i) || tiles[i] === undefined) return
    if (tiles[i] === order[placed.length]) {
      setPlaced([...placed, i])
      if (placed.length + 1 === order.length) end(true)
    } else if (slip === null) setSlip(i)
    else end(false)
  }
  useNumberKeys(tap)

  return (
    <div className="stack gap-4" data-testid="game-build" data-sentence={word.example}>
      <div className="game-ask">
        <p>{word.exampleVi}</p>
      </div>
      <p className="game-line" lang="en" aria-live="polite" data-state={state ?? undefined}>
        {state ? word.example : placed.map((i) => tiles[i]).join(' ') || '…'}
      </p>
      <div className="game-tiles">
        {tiles.map((w, i) => (
          <button
            key={`${at}/${i}`}
            type="button"
            className="game-tile"
            lang="en"
            data-slip={slip === i || undefined}
            disabled={!!state || placed.includes(i)}
            onClick={() => tap(i)}
          >
            {w}
          </button>
        ))}
      </div>
      <p className="card-meta" style={{ textAlign: 'center', margin: 0 }} role="status">
        {state === null && slip !== null ? t('games.slip') : ''}
      </p>
    </div>
  )
}

/** Nối từ: five words and five meanings, paired by tapping one of each. A word
 *  paired wrong stays on the board but no longer scores. */
export function MatchGame({ words, held, onAnswer, hold, onOut }: GameProps) {
  const t = useT()
  const boards = useMemo(() => matchBoards(words), [words])
  const [at, setAt] = useState(0)
  const board = boards[at]
  const english = useMemo(() => shuffled(board), [board])
  const meanings = useMemo(() => shuffled(board), [board])
  const [word, setWord] = useState<string | null>(null)
  const [means, setMeans] = useState<string | null>(null)
  const [paired, setPaired] = useState<string[]>([])
  const [missed, setMissed] = useState<string[]>([])
  const [wrong, setWrong] = useState<[string, string] | null>(null)

  const pair = (en: string | null, vi: string | null) => {
    setWrong(null)
    if (en === null || vi === null) {
      setWord(en)
      setMeans(vi)
      return
    }
    setWord(null)
    setMeans(null)
    if (en !== vi) {
      setWrong([en, vi])
      if (!missed.includes(en)) {
        setMissed([...missed, en])
        onAnswer(en, false)
      }
      return
    }
    if (!missed.includes(en)) onAnswer(en, true)
    if (canSpeak()) speak(en)
    const now = [...paired, en]
    setPaired(now)
    if (now.length < board.length) return
    hold(500, () => {
      if (at + 1 >= boards.length) return onOut()
      setPaired([])
      setMissed([])
      setAt(at + 1)
    })
  }

  const tile = (w: BankWord, side: 'en' | 'vi') => {
    const chosen = side === 'en' ? word : means
    return (
      <button
        key={w.word}
        type="button"
        className="game-tile"
        lang={side === 'en' ? 'en' : 'vi'}
        data-pair={w.word}
        aria-pressed={chosen === w.word}
        data-slip={wrong?.[side === 'en' ? 0 : 1] === w.word || undefined}
        disabled={paired.includes(w.word)}
        onClick={() => {
          if (held) return
          const next = chosen === w.word ? null : w.word
          if (side === 'en') pair(next, means)
          else pair(word, next)
        }}
      >
        {side === 'en' ? w.word : w.meaningVi}
      </button>
    )
  }

  return (
    <div className="game-match" key={at}>
      <div className="game-column" role="group" aria-label={t('games.words')} data-testid="match-en">
        {english.map((w) => tile(w, 'en'))}
      </div>
      <div className="game-column" role="group" aria-label={t('games.meanings')} data-testid="match-vi">
        {meanings.map((w) => tile(w, 'vi'))}
      </div>
    </div>
  )
}
