import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { FighterSprite } from '../components/FighterSprite'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { Stars } from '../components/Stars'
import { ApiError } from '../lib/api'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { play } from '../lib/sfx'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { repository, type Case, type CaseText } from '../repository'
import '../styles/arena.css'

/** One mystery: read the clues and what each suspect says, then pick the lie
 *  and the clue that shows it. */
export function CaseScreen() {
  const { id = '' } = useParams()
  return <Load key={id} id={id} />
}

function CasesBack() {
  const { t } = useI18n()
  return (
    <Link to="/games/detective" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('cases.all')}
    </Link>
  )
}

function Load({ id }: { id: string }) {
  const { t } = useI18n()
  const remote = useRemote(id, () => repository.case(id))
  if (remote.state === 'loading') return <Loading />
  if (remote.state === 'error')
    return (
      <div className="stack gap-3">
        <CasesBack />
        <h1 style={{ margin: 0 }}>{t('cases.title')}</h1>
        <div className="card-meta" role="alert">
          {remote.status === 404 ? t('cases.unknown') : remote.message}
        </div>
      </div>
    )
  return <Mystery first={remote.value} />
}

/** An English sentence, with its Vietnamese once the case is closed. */
function Line({ text }: { text: CaseText }) {
  return (
    <span className="case-text">
      <span lang="en">{text.en}</span>
      {text.vi && (
        <span className="card-meta" lang="vi">
          {text.vi}
        </span>
      )}
    </span>
  )
}

interface Picked {
  suspect: number
  line: number
}

function Mystery({ first }: { first: Case }) {
  const { t, locale } = useI18n()
  const [c, setCase] = useState(first)
  const [said, setSaid] = useState<Picked | null>(null)
  const [clue, setClue] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [coins, setCoins] = useState(0)
  const [talking, setTalking] = useState<number | null>(null)
  const verdict = useRef<HTMLHeadingElement>(null)
  const closed = c.stars !== null
  const { answer } = c

  useEffect(() => () => stopSpeaking(), [])

  const accuse = async () => {
    if (!said || clue === null || busy) return
    setBusy(true)
    setNote(null)
    try {
      const got = await repository.accuse(c.id, { ...said, clue, misses: c.misses })
      play(got.right ? 'right' : 'wrong')
      setCase(got.case)
      setCoins(got.coins)
      if (got.case.stars !== null) {
        stopSpeaking()
        setTalking(null)
        requestAnimationFrame(() => {
          verdict.current?.focus({ preventScroll: true })
          verdict.current?.scrollIntoView({ block: 'center' })
        })
      } else setNote(got.liar ? t('cases.rightPerson') : t('cases.wrongPerson'))
    } catch (err) {
      // Tried already, on another page or by a tap sent twice: as it is now.
      if (err instanceof ApiError && err.status === 409) {
        try {
          setCase(await repository.case(c.id))
        } catch {
          setNote(t('error.server'))
        }
      } else setNote(explain(err, t, t('error.server')))
    } finally {
      setBusy(false)
    }
  }

  const hear = (at: number) => {
    if (talking === at) {
      stopSpeaking()
      setTalking(null)
      return
    }
    setTalking(at)
    speak(c.suspects[at].lines.map((l) => l.en).join(' '), {
      voice: c.suspects[at].look.female ? 0 : 1,
      onEnd: () => setTalking((now) => (now === at ? null : now)),
    })
  }

  return (
    <div className="stack gap-6 case" data-closed={closed || undefined}>
      <div className="stack gap-2">
        <CasesBack />
        <div className="row gap-2 wrap">
          <span className="tag tag-neutral">{c.level}</span>
          {closed && c.stars! > 0 && <Stars n={c.stars!} />}
        </div>
        <h1 style={{ margin: 0 }} lang="en">
          {c.title.en}
        </h1>
        {locale === 'vi' && <div className="card-meta">{c.title.vi}</div>}
      </div>

      {closed && (
        <section className="card elev-sm stack gap-3 case-verdict" data-testid="case-closed">
          <h2 ref={verdict} tabIndex={-1} style={{ margin: 0 }}>
            {c.stars ? t('cases.won') : t('cases.lost')}
          </h2>
          {coins > 0 && <span className="games-coins">{t('games.earned', coins)}</span>}
          {answer && (
            <>
              <strong>{t('cases.liarWas', c.suspects[answer.suspect].name)}</strong>
              <blockquote className="case-quote" lang="en">
                “{c.suspects[answer.suspect].lines[answer.line].en}”
              </blockquote>
              <div>
                <strong>{t('cases.clue')}:</strong> <span lang="en">{c.clues[answer.clue].en}</span>
              </div>
            </>
          )}
          {c.why && <Line text={c.why} />}
          <div className="row gap-2 wrap">
            {c.next && (
              <Link to={`/games/detective/${c.next}`} className="btn btn-primary">
                {t('cases.next')}
              </Link>
            )}
            <Link to="/games/detective" className="btn btn-secondary">
              {t('cases.all')}
            </Link>
          </div>
        </section>
      )}

      <section className="stack gap-3" aria-labelledby="case-scene">
        <h2 id="case-scene" style={{ margin: 0 }}>
          {t('cases.scene')}
        </h2>
        <div className="case-scene" style={{ backgroundImage: `url(/arena/stages/${c.stage}.png)` }} aria-hidden="true">
          {c.suspects.map((s) => (
            <FighterSprite key={s.character} character={s.look} size={84} animation="idle" />
          ))}
        </div>
        <div className="stack gap-2 case-story">
          {c.scene.map((x, i) => (
            <Line key={i} text={x} />
          ))}
        </div>
        <details className="case-words">
          <summary>{t('cases.words')}</summary>
          <dl>
            {c.words.map((w) => (
              <div key={w.word}>
                <dt lang="en">{w.word}</dt>
                <dd lang="vi">{w.meaningVi}</dd>
              </div>
            ))}
          </dl>
        </details>
        {!closed && <div className="card-meta">{t('cases.how')}</div>}
      </section>

      <section className="stack gap-3" aria-labelledby="case-clues">
        <h2 id="case-clues" style={{ margin: 0 }}>
          {t('cases.clues')}
        </h2>
        <div className="case-clues">
          {c.clues.map((x, i) => (
            <button
              key={i}
              type="button"
              className="case-pick"
              data-testid="case-clue"
              aria-pressed={closed ? answer?.clue === i : clue === i}
              disabled={closed || busy}
              onClick={() => setClue(clue === i ? null : i)}
            >
              <span className="case-number" aria-hidden="true">
                {i + 1}
              </span>
              <Line text={x} />
            </button>
          ))}
        </div>
      </section>

      <section className="stack gap-3" aria-labelledby="case-suspects">
        <h2 id="case-suspects" style={{ margin: 0 }}>
          {t('cases.suspects')}
        </h2>
        <div className="case-suspects">
          {c.suspects.map((s, at) => (
            <article key={s.character} className="card elev-sm stack gap-2" aria-label={s.name} data-liar={(closed ? answer?.suspect : c.liar) === at || undefined}>
              <div className="row gap-3">
                <FighterSprite character={s.look} size={64} animation="idle" />
                <div className="stack" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                  <strong>{s.name}</strong>
                  <span className="card-meta" lang="en">
                    {s.role.en}
                  </span>
                </div>
                {canSpeak() && (
                  <button type="button" className="btn btn-secondary" aria-label={t('cases.hear', s.name)} aria-pressed={talking === at} onClick={() => hear(at)}>
                    <Icon name={talking === at ? 'pause' : 'volume'} size={18} />
                  </button>
                )}
              </div>
              {s.lines.map((l, i) => {
                const on = closed ? answer?.suspect === at && answer.line === i : said?.suspect === at && said.line === i
                return (
                  <button
                    key={i}
                    type="button"
                    className="case-pick"
                    data-testid="case-line"
                    aria-pressed={on}
                    disabled={closed || busy}
                    onClick={() => setSaid(on ? null : { suspect: at, line: i })}
                  >
                    <Line text={l} />
                  </button>
                )
              })}
            </article>
          ))}
        </div>
      </section>

      {!closed && (
        <div className="case-bar">
          <div className="stack" style={{ gap: 2, flex: 1, minWidth: 0 }}>
            <span className="case-chosen" data-on={said !== null}>
              {said ? `${c.suspects[said.suspect].name}: “${c.suspects[said.suspect].lines[said.line].en}”` : t('cases.pickLine')}
            </span>
            <span className="case-chosen" data-on={clue !== null}>
              {clue !== null ? `${t('cases.clue')} ${clue + 1}: ${c.clues[clue].en}` : t('cases.pickClue')}
            </span>
            <span role="status" className="case-note">
              {note}
              {note && c.liar !== null && ` ${t('cases.lookAt', c.suspects[c.liar].name)}`}
            </span>
          </div>
          <button type="button" className="btn btn-primary" disabled={!said || clue === null || busy} onClick={() => void accuse()}>
            {t('cases.accuse')}
            <span className="case-tries">{t('cases.triesLeft', c.tries - c.misses)}</span>
          </button>
        </div>
      )}
    </div>
  )
}
