import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { FighterSprite } from '../components/FighterSprite'
import { Icon } from '../components/Icon'
import { catchLanes, driftMs, fallMs, matchBoards, patienceMs, sentenceTiles, shuffled } from '../lib/games'
import { useFrame } from '../lib/frame'
import { playSentence } from '../lib/sentenceAudio'
import { canSpeak, speak } from '../lib/speak'
import '../styles/arena.css'
import type { BankWord, CafeOrder, EarQuestion, HuntLine, MenuField } from '../repository'

interface GameProps {
  words: BankWord[]
  /** A hunt's sentences. */
  lines: HuntLine[]
  /** A café's orders, and the lines of its ticket. */
  orders: CafeOrder[]
  menu: MenuField[]
  /** Words to tell apart by ear. */
  sounds: EarQuestion[]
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

/** Săn lỗi sai: a sentence comes down with one wrong word in it, to be tapped
 *  before it lands. Then it is shown put right, and why. */
export function HuntGame({ lines, run, held, onAnswer, hold, onOut }: GameProps) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const field = useRef<HTMLDivElement>(null)
  const fallen = useRef(0)
  const line = lines[at]

  const pick = (i: number) => {
    if (held || picked !== null || i >= line.words.length) return
    const right = i === line.at
    setPicked(i)
    onAnswer(line.id, right)
    hold(right ? 1800 : 4000, () => {
      if (at + 1 >= lines.length) return onOut()
      fallen.current = 0
      field.current?.style.setProperty('--fall', '0')
      setPicked(null)
      setAt(at + 1)
    })
  }

  useFrame(!held, (dt) => {
    fallen.current += dt / driftMs(line.words.length, run)
    field.current?.style.setProperty('--fall', String(Math.min(1, fallen.current)))
    if (fallen.current >= 1) pick(-1)
  })
  useNumberKeys(pick)

  return (
    <div className="stack gap-3">
      <div className="game-field game-sky" ref={field} data-testid="game-hunt" data-line={line.id} data-at={line.at}>
        <div className="game-drift" key={at} lang="en" data-state={picked === null ? undefined : picked === line.at ? 'right' : 'wrong'}>
          {line.words.map((w, i) => (
            <button
              key={i}
              type="button"
              className="game-word"
              data-wrong={(picked !== null && i === line.at) || undefined}
              data-slip={(picked === i && i !== line.at) || undefined}
              disabled={picked !== null}
              onClick={() => pick(i)}
            >
              {picked !== null && i === line.at ? (
                <>
                  <s>{w}</s> <ins>{line.right}</ins>
                </>
              ) : (
                w
              )}
            </button>
          ))}
        </div>
        <span className="game-fall-bar" aria-hidden="true" />
      </div>
      <div className="game-ask game-why">
        <p role="status">{picked === null ? t('games.hunt.ask') : line.why}</p>
      </div>
    </div>
  )
}

/** Quán cà phê: a customer says what they want, and the ticket is filled in
 *  before they lose patience. Then the order is shown, with what was wrong. */
export function CafeGame({ orders, menu, run, held, onAnswer, hold, onOut }: GameProps) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [ticket, setTicket] = useState<Record<string, string>>({})
  const [served, setServed] = useState<'right' | 'wrong' | 'late' | null>(null)
  // With no voice to hear, or by choice, the order is read instead.
  const [reading, setReading] = useState(!canSpeak())
  const bar = useRef<HTMLSpanElement>(null)
  const waited = useRef(0)
  const order = orders[at]
  const voice = order.look.female ? 0 : 1
  const full = menu.every((f) => ticket[f.id])

  useEffect(() => {
    if (!reading) speak(order.say, { voice })
  }, [order, voice, reading])

  const serve = (late = false) => {
    if (held || served) return
    const right = !late && menu.every((f) => ticket[f.id] === order.ticket[f.id])
    setServed(right ? 'right' : late ? 'late' : 'wrong')
    onAnswer(order.id, right)
    hold(right ? 1500 : 5000, () => {
      if (at + 1 >= orders.length) return onOut()
      waited.current = 0
      setTicket({})
      setServed(null)
      setAt(at + 1)
    })
  }

  useFrame(!held, (dt) => {
    waited.current += dt / patienceMs(order.say, menu.length, run)
    if (bar.current) bar.current.style.width = `${Math.max(0, 1 - waited.current) * 100}%`
    if (waited.current >= 1) serve(true)
  })

  return (
    <div className="stack gap-3" data-testid="game-cafe" data-order={order.id} data-ticket={JSON.stringify(order.ticket)}>
      <div className="cafe-customer">
        <FighterSprite key={order.id} character={order.look} size={96} animation={served === 'right' ? 'win' : served ? 'hit' : 'idle'} />
        <div className="cafe-says">
          {served || reading ? (
            <p lang="en">{order.say}</p>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => speak(order.say, { voice })}>
              <Icon name="volume" size={18} />
              {t('arena.ask.hearAgain')}
            </button>
          )}
          <p role="status" className="cafe-word" data-right={served === 'right'}>
            {served && t(`games.cafe.${served}`)}
          </p>
          <span className="cafe-patience" aria-hidden="true">
            <span ref={bar} />
          </span>
        </div>
      </div>
      <div className="cafe-ticket" data-served={served ?? undefined}>
        {menu.map((f) => (
          <div key={f.id} role="group" aria-label={t(`games.cafe.${f.id}` as 'games.cafe.drink')} className="cafe-line" data-field={f.id}>
            {f.options.map((o) => {
              const on = ticket[f.id] === o.id
              const right = order.ticket[f.id] === o.id
              return (
                <button
                  key={o.id}
                  type="button"
                  lang="en"
                  aria-pressed={on}
                  disabled={served !== null}
                  data-state={served === null ? undefined : right ? 'right' : on ? 'wrong' : undefined}
                  onClick={() => setTicket({ ...ticket, [f.id]: o.id })}
                >
                  {o.icon && <span aria-hidden="true">{o.icon} </span>}
                  {o.label}
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-primary" disabled={!full || served !== null} onClick={() => serve()}>
        {t('games.cafe.serve')}
      </button>
      {canSpeak() && (
        <button type="button" className="link-button" style={{ alignSelf: 'center' }} onClick={() => setReading(!reading)}>
          {t(reading ? 'games.useSound' : 'games.cafe.read')}
        </button>
      )}
    </div>
  )
}

/** Tai thính: a word is said, and picked from the two or three it could be.
 *  Then how each is said is shown; picked wrong, both are said, one after the
 *  other, to hear the difference. */
export function EarGame({ sounds, held, onAnswer, hold, onOut }: GameProps) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  // With no voice to hear, or by choice, how it is said is read instead.
  const [reading, setReading] = useState(!canSpeak())
  const q = sounds[at]
  const right = picked === q.word

  useEffect(() => {
    if (!reading) speak(q.word)
  }, [q, reading])

  const pick = (word: string) => {
    if (held || picked !== null) return
    setPicked(word)
    onAnswer(q.id, word === q.word)
    if (word !== q.word && !reading) speak(q.word, { onEnd: () => speak(word) })
    hold(word === q.word ? 900 : 4500, () => {
      if (at + 1 >= sounds.length) return onOut()
      setPicked(null)
      setAt(at + 1)
    })
  }
  useNumberKeys((i) => q.options[i] && pick(q.options[i].word))

  return (
    <div className="stack gap-3" data-testid="game-ear" data-word={q.word} data-question={q.id}>
      <div className="game-ask">
        {reading ? (
          <p className="mono">/{q.options.find((o) => o.word === q.word)?.ipa}/</p>
        ) : (
          <button type="button" className="btn btn-secondary" disabled={picked !== null} onClick={() => speak(q.word)}>
            <Icon name="volume" size={18} />
            {t('arena.ask.hearAgain')}
          </button>
        )}
      </div>
      <div className="ear-options">
        {q.options.map((o, i) => (
          <button
            key={`${q.id}/${o.word}`}
            type="button"
            className="game-tile"
            data-state={picked === null ? undefined : o.word === q.word ? 'right' : o.word === picked ? 'wrong' : 'gone'}
            onClick={() => pick(o.word)}
          >
            <strong lang="en">{o.word}</strong>
            {/* Its place is kept, so that nothing moves when it comes. */}
            <span className="mono ear-ipa">
              {picked === null ? '' : `/${o.ipa}/`}
            </span>
            <span className="card-meta">{o.meaningVi}</span>
            <kbd className="duel-kbd">{i + 1}</kbd>
          </button>
        ))}
      </div>
      <p role="status" className="game-why ear-why">
        {picked !== null && (right ? t('games.ear.right') : `${t('games.ear.wrong', q.word)} ${q.why}`)}
      </p>
      {canSpeak() && (
        <button type="button" className="link-button" style={{ alignSelf: 'center' }} onClick={() => setReading(!reading)}>
          {t(reading ? 'games.useSound' : 'games.ear.read')}
        </button>
      )}
    </div>
  )
}
