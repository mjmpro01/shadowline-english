import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { Stars } from '../components/Stars'
import { TextLine } from '../components/TextLine'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { play } from '../lib/sfx'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { repository, type EscapeRoom, type RoomThing } from '../repository'

/** One room: look at the things in it, and read how each lock opens. */
export function EscapeScreen() {
  const { id = '' } = useParams()
  return <Load key={id} id={id} />
}

function RoomsBack() {
  const { t } = useI18n()
  return (
    <Link to="/games/escape" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('escape.all')}
    </Link>
  )
}

function Load({ id }: { id: string }) {
  const { t } = useI18n()
  const remote = useRemote(id, () => repository.room(id))
  if (remote.state === 'loading') return <Loading />
  if (remote.state === 'error')
    return (
      <div className="stack gap-3">
        <RoomsBack />
        <h1 style={{ margin: 0 }}>{t('escape.title')}</h1>
        <div className="card-meta" role="alert">
          {remote.status === 404 ? t('escape.unknown') : remote.message}
        </div>
      </div>
    )
  return <Room first={remote.value} />
}

function Room({ first }: { first: EscapeRoom }) {
  const { t, locale } = useI18n()
  const [room, setRoom] = useState(first)
  const [at, setAt] = useState<string | null>(null)
  // What has been looked at, in that order: the learner's notes.
  const [read, setRead] = useState<string[]>([])
  const [coins, setCoins] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const verdict = useRef<HTMLHeadingElement>(null)
  const out = room.stars !== null
  const thing = room.things.find((x) => x.id === at)
  const notes = read.filter((id) => id !== at).flatMap((id) => room.things.find((x) => x.id === id) ?? [])

  useEffect(() => () => stopSpeaking(), [])

  const look = (id: string) => {
    stopSpeaking()
    setAt(id)
    if (!read.includes(id)) setRead([...read, id])
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true })
      heading.current?.closest('section')?.scrollIntoView({ block: 'nearest' })
    })
  }

  const moved = (next: EscapeRoom, paid = 0) => {
    setRoom(next)
    if (next.stars === null || out) return
    setCoins(paid)
    setAt(null)
    requestAnimationFrame(() => {
      verdict.current?.focus({ preventScroll: true })
      verdict.current?.scrollIntoView({ block: 'center' })
    })
  }

  return (
    <div className="stack gap-6 case room">
      <div className="stack gap-2">
        <RoomsBack />
        <div className="row gap-2 wrap">
          <span className="tag tag-neutral">{room.level}</span>
          {out ? (
            <Stars n={room.stars!} />
          ) : (
            <span className="card-meta" data-testid="room-progress">
              {t('escape.locks', room.opened, room.locks)} · {t('escape.slips', room.misses + room.hints)}
            </span>
          )}
        </div>
        <h1 style={{ margin: 0 }} lang="en">
          {room.title.en}
        </h1>
        {locale === 'vi' && <div className="card-meta">{room.title.vi}</div>}
      </div>

      {out && (
        <section className="card elev-sm stack gap-3 case-verdict" data-testid="room-out">
          <h2 ref={verdict} tabIndex={-1} style={{ margin: 0 }}>
            {t('escape.out')}
          </h2>
          {coins > 0 && <span className="games-coins">{t('games.earned', coins)}</span>}
          <div>{t('escape.how.done', room.misses, room.hints)}</div>
          <div className="row gap-2 wrap">
            {room.next && (
              <Link to={`/games/escape/${room.next}`} className="btn btn-primary">
                {t('escape.next')}
              </Link>
            )}
            <Link to="/games/escape" className="btn btn-secondary">
              {t('escape.all')}
            </Link>
          </div>
          <ul className="room-answers">
            {room.things.map(
              (x) =>
                x.lock?.why && (
                  <li key={x.id}>
                    <span aria-hidden="true">{x.icon}</span>
                    <TextLine text={x.lock.why} />
                  </li>
                ),
            )}
          </ul>
        </section>
      )}

      <div className="stack gap-2 case-story">
        {room.scene.map((x, i) => (
          <TextLine key={i} text={x} />
        ))}
      </div>
      {!out && <div className="card-meta">{t('escape.how')}</div>}

      <section className="stack gap-3" aria-labelledby="room-things">
        <h2 id="room-things" style={{ margin: 0 }}>
          {t('escape.things')}
        </h2>
        <div className="room-things">
          {room.things.map((x) => (
            <button key={x.id} type="button" data-testid={`thing-${x.id}`} data-new={(!out && !read.includes(x.id)) || undefined} aria-pressed={x.id === at} onClick={() => look(x.id)}>
              <span className="room-icon" aria-hidden="true">
                {x.icon}
              </span>
              <span lang="en">{x.name.en}</span>
              {x.lock && (
                <span className="room-lock">
                  <span aria-hidden="true">{x.lock.open ? '🔓' : '🔒'}</span>
                  <span className="visually-hidden">{t(x.lock.open ? 'escape.open' : 'escape.locked')}</span>
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      {thing && (
        <section className="card elev-sm stack gap-3" aria-labelledby="room-thing" data-testid="room-thing">
          <div className="row gap-3">
            <span className="room-icon" aria-hidden="true">
              {thing.icon}
            </span>
            <h2 id="room-thing" ref={heading} tabIndex={-1} style={{ margin: 0, flex: 1 }}>
              <span lang="en">{thing.name.en}</span>
              {thing.name.vi && <span className="card-meta"> {thing.name.vi}</span>}
            </h2>
            {canSpeak() && (
              <button type="button" className="btn btn-secondary" aria-label={t('games.hear', thing.name.en)} onClick={() => speak(thing.text.map((x) => x.en).join(' '))}>
                <Icon name="volume" size={18} />
              </button>
            )}
          </div>
          <div className="stack gap-2 case-story">
            {thing.text.map((x, i) => (
              <TextLine key={i} text={x} />
            ))}
          </div>
          {thing.lock && <Lock key={thing.id} room={room} thing={thing} seen={read} onMove={moved} onLook={look} />}
        </section>
      )}

      {!out && notes.length > 0 && (
        <section className="stack gap-2" aria-labelledby="room-notes">
          <h2 id="room-notes" style={{ margin: 0 }}>
            {t('escape.notes')}
          </h2>
          <ul className="room-notes" lang="en">
            {notes.map((x) => (
              <li key={x.id}>
                <strong>
                  <span aria-hidden="true">{x.icon}</span> {x.name.en}
                </strong>{' '}
                {x.text.map((s) => s.en).join(' ')}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="case-words">
        <summary>{t('escape.words')}</summary>
        <dl>
          {room.words.map((w) => (
            <div key={w.word}>
              <dt lang="en">{w.word}</dt>
              <dd lang="vi">{w.meaningVi}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  )
}

interface LockProps {
  room: EscapeRoom
  thing: RoomThing
  /** The things looked at. */
  seen: string[]
  onMove: (room: EscapeRoom, coins?: number) => void
  onLook: (id: string) => void
}

/** A thing's lock: an answer to try, hints, and why once it is open. */
function Lock({ room, thing, seen, onMove, onLook }: LockProps) {
  const { t } = useI18n()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const lock = thing.lock!
  const ready = lock.kind === 'pick' ? answer !== '' : answer.length === lock.length

  const act = async (what: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setNote('')
    try {
      await what()
    } catch (err) {
      setNote(explain(err, t, t('error.server')))
    } finally {
      setBusy(false)
    }
  }
  const open = (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    void act(async () => {
      const got = await repository.openLock(room.id, thing.id, answer)
      play(got.right ? 'right' : 'wrong')
      if (!got.right) {
        setNote(t('escape.wrong'))
        setAnswer('')
      }
      onMove(got.room, got.coins)
    })
  }
  const hint = () => void act(async () => onMove(await repository.hintLock(room.id, thing.id, lock.hints.length)))

  if (lock.open) {
    const found = room.things.filter((x) => !seen.includes(x.id))
    return (
      <div className="room-opened stack gap-2" data-testid="lock-open">
        <strong role="status">
          🔓 {t('escape.opened')} <span lang="en">{lock.answer}</span>
        </strong>
        {lock.why && <TextLine text={lock.why} />}
        {room.stars === null && found.length > 0 && (
          <div className="row gap-2 wrap">
            <span>{t('escape.found')}</span>
            {found.map((x) => (
              <button key={x.id} type="button" className="btn btn-secondary" onClick={() => onLook(x.id)}>
                <span aria-hidden="true">{x.icon}</span> <span lang="en">{x.name.en}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }
  return (
    <form className="stack gap-3 room-try" onSubmit={open}>
      <label htmlFor="lock-answer" id="lock-ask" lang="en">
        🔒 {lock.ask.en}
      </label>
      {lock.kind === 'pick' ? (
        <div className="row gap-2 wrap" role="group" aria-labelledby="lock-ask">
          {lock.options?.map((o) => (
            <button key={o} type="button" className="topic-chip" lang="en" aria-pressed={o === answer} onClick={() => setAnswer(o)}>
              {o}
            </button>
          ))}
        </div>
      ) : (
        <input
          id="lock-answer"
          className="room-code"
          value={answer}
          size={lock.length + 1}
          maxLength={lock.length}
          inputMode={lock.kind === 'digits' ? 'numeric' : 'text'}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={'•'.repeat(lock.length)}
          onChange={(e) => setAnswer(e.target.value.replace(lock.kind === 'digits' ? /\D/g : /[^a-z]/gi, '').toUpperCase())}
        />
      )}
      {note && (
        <div role="alert" className="case-note">
          {note}
        </div>
      )}
      {lock.hints.map((h, i) => (
        <div key={i} className="room-hint">
          <strong>{t(i === 0 ? 'escape.hint' : 'escape.answer')}</strong> <TextLine text={h} />
        </div>
      ))}
      <div className="row gap-2 wrap">
        <button type="submit" className="btn btn-primary" disabled={!ready || busy}>
          {t('escape.try')}
        </button>
        {lock.hints.length < room.maxHints && (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={hint}>
            {t(lock.hints.length === 0 ? 'escape.askHint' : 'escape.askAnswer')}
          </button>
        )}
      </div>
    </form>
  )
}
