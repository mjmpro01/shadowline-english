import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import { GameQuests } from '../components/GameQuests'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { LookScene } from '../components/LookScene'
import { Stars } from '../components/Stars'
import { explain } from '../lib/errors'
import { askedAgain, PRACTICE, sentence, stepsOf, type Question, type Step } from '../lib/look'
import { useRemote } from '../lib/remote'
import { play } from '../lib/sfx'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { repository, type LookDone, type LookPicture, type LookUnit } from '../repository'

/** One lesson of Nhìn là hiểu: watch, choose, answer, then a story. */
export function LookScreen() {
  const { id = '' } = useParams()
  return <Load key={id} id={id} />
}

function Back() {
  const { t } = useI18n()
  return (
    <Link to="/games/look" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('look.all')}
    </Link>
  )
}

function Load({ id }: { id: string }) {
  const { t } = useI18n()
  const [round, setRound] = useState(0)
  const remote = useRemote(id, () => repository.lookUnit(id))
  if (remote.state === 'loading') return <Loading />
  if (remote.state === 'error')
    return (
      <div className="stack gap-3">
        <Back />
        <h1 style={{ margin: 0 }}>{t('look.title')}</h1>
        <div className="card-meta" role="alert">
          {remote.status === 404 ? t(id === 'practice' ? 'look.practice.none' : 'look.unknown') : remote.message}
        </div>
      </div>
    )
  return <Lesson key={round} unit={remote.value} onRedo={() => setRound(round + 1)} />
}

function Lesson({ unit, onRedo }: { unit: LookUnit; onRedo: () => void }) {
  const { t, locale } = useI18n()
  const [steps, setSteps] = useState<Step[]>(() => stepsOf(unit))
  const [at, setAt] = useState(-1)
  const practice = !unit.story.length
  // The actions missed, one for each question got wrong at its first asking.
  const [missed, setMissed] = useState<string[]>([])
  const top = useRef<HTMLDivElement>(null)

  useEffect(() => () => stopSpeaking(), [])

  const next = () => {
    stopSpeaking()
    setAt(at + 1)
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true })
      top.current?.scrollIntoView({ block: 'nearest' })
    })
  }

  if (at >= steps.length) return <Done unit={unit} missed={missed} onRedo={onRedo} />

  const step = steps[at]
  return (
    <div className="stack gap-4 look">
      <Back />
      <div className="row gap-2 wrap">
        {practice ? (
          <h1>{t('look.practice')}</h1>
        ) : (
          <>
            <span className="tag tag-neutral">{unit.level}</span>
            <h1 lang="en">{unit.title.en}</h1>
            {locale === 'vi' && <span className="card-meta">{unit.title.vi}</span>}
          </>
        )}
      </div>
      {at < 0 ? (
        <section className="card elev-sm stack gap-3 look-how">
          <LookScene picture={unit.cover} />
          {practice ? (
            <div>{t('look.practice.how', PRACTICE, unit.verbs.length)}</div>
          ) : (
            <ol>
              <li>{t('look.how.1')}</li>
              <li>{t('look.how.2')}</li>
              <li>{t('look.how.3')}</li>
            </ol>
          )}
          <button type="button" className="btn btn-primary" onClick={next}>
            {t('look.start')}
          </button>
        </section>
      ) : (
        <div ref={top} tabIndex={-1} className="stack gap-3 look-step" data-testid="look-step" data-kind={step.kind}>
          <div className="look-bar" role="progressbar" aria-label={t('look.step', at + 1, steps.length)} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={at + 1}>
            <span style={{ width: `${((at + 1) / steps.length) * 100}%` }} />
          </div>
          {step.kind === 'meet' || step.kind === 'story' ? (
            <Watch key={at} step={step} onNext={next} />
          ) : (
            <Asked
              key={at}
              step={step}
              unit={unit}
              onNext={next}
              onMiss={() => {
                if (step.again) return
                setMissed([...missed, step.verb])
                setSteps(askedAgain(steps, at))
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** Hear it again, or slower. */
function Hear({ text }: { text: string }) {
  const { t } = useI18n()
  if (!canSpeak()) return null
  return (
    <div className="row gap-2 look-hear">
      <button type="button" className="btn btn-secondary" onClick={() => speak(text)}>
        <Icon name="volume" size={18} />
        {t('look.again')}
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => speak(text, { rate: 0.6 })}>
        {t('look.slow')}
      </button>
    </div>
  )
}

/** The words of a sentence, with the action in bold. */
function Words({ text, ing }: { text: string; ing?: string }) {
  const i = ing ? text.indexOf(ing) : -1
  return (
    <p className="look-text" lang="en">
      {i < 0 ? (
        text
      ) : (
        <>
          {text.slice(0, i)}
          <b>{ing}</b>
          {text.slice(i + ing!.length)}
        </>
      )}
    </p>
  )
}

function Watch({ step, onNext }: { step: Extract<Step, { kind: 'meet' | 'story' }>; onNext: () => void }) {
  const { t, locale } = useI18n()
  const [told, setTold] = useState(false)
  useEffect(() => speak(step.text), [step.text])
  return (
    <>
      <div className="look-do">{t(step.kind === 'meet' ? 'look.watch' : 'look.story')}</div>
      <LookScene picture={step.picture} label={step.text} />
      <Words text={step.text} ing={step.kind === 'meet' ? step.verb.ing : undefined} />
      <Hear text={step.text} />
      {step.kind === 'meet' &&
        locale === 'vi' &&
        (told ? (
          <p className="look-means" lang="vi">
            {step.verb.base}: {step.verb.vi}
          </p>
        ) : (
          <button type="button" className="link-button look-means" onClick={() => setTold(true)}>
            {t('look.means')}
          </button>
        ))}
      <button type="button" className="btn btn-primary look-next" onClick={onNext}>
        {t('look.next')}
      </button>
    </>
  )
}

function Asked({ step, unit, onNext, onMiss }: { step: Question; unit: LookUnit; onNext: () => void; onMiss: () => void }) {
  const { t } = useI18n()
  const [picked, setPicked] = useState<number | null>(null)
  // A sentence is for the ears first; a question is read as well.
  const heard = step.kind === 'pick' && !step.story
  const [reading, setReading] = useState(!heard || !canSpeak())
  const nextButton = useRef<HTMLButtonElement>(null)
  useEffect(() => speak(step.text), [step.text])

  const right = picked === step.answer
  const saidOf = (p: LookPicture) => {
    const verb = [...unit.verbs, ...unit.known].find((v) => v.id === p.verb)
    return verb ? sentence(verb, p) : ''
  }
  // After a story's question, its answer in a sentence.
  const told = step.kind === 'say' ? step.told : step.story ? saidOf(step.options[step.answer]) : step.text

  const pick = (i: number) => {
    if (picked !== null) return
    setPicked(i)
    play(i === step.answer ? 'tick' : 'block')
    if (i !== step.answer) onMiss()
    speak(told)
    requestAnimationFrame(() => nextButton.current?.focus({ preventScroll: true }))
  }
  const state = (i: number) => (picked === null ? undefined : i === step.answer ? 'right' : i === picked ? 'wrong' : 'gone')

  return (
    <>
      <div className="look-do">{t(step.kind === 'say' ? 'look.say' : step.story ? 'look.askStory' : 'look.pick')}</div>
      {step.kind === 'say' && <LookScene picture={step.picture} />}
      {reading || picked !== null ? (
        <Words text={step.text} />
      ) : (
        <button type="button" className="link-button look-show" onClick={() => setReading(true)}>
          {t('look.show')}
        </button>
      )}
      {picked === null && <Hear text={step.text} />}
      {step.kind === 'pick' ? (
        <div className="look-options" data-answer={step.answer}>
          {step.options.map((p, i) => (
            <button key={i} type="button" className="look-option" aria-label={t('look.option', i + 1)} data-state={state(i)} disabled={picked !== null} onClick={() => pick(i)}>
              <LookScene picture={p} />
            </button>
          ))}
        </div>
      ) : (
        <div className="look-says" data-answer={step.answer} data-many={step.options.length > 2 ? '' : undefined}>
          {step.options.map((o, i) => (
            <button key={o} type="button" className="look-option" lang="en" data-state={state(i)} disabled={picked !== null} onClick={() => pick(i)}>
              {o}
            </button>
          ))}
        </div>
      )}
      <div role="status" className="look-verdict" data-right={picked === null ? undefined : right}>
        {picked !== null && (
          <>
            <strong>{t(right ? 'look.right' : 'look.notQuite')}</strong>{' '}
            {told !== step.text && <span lang="en">{told}</span>}
            {!right && step.kind === 'pick' && saidOf(step.options[picked]) && (
              <div className="look-chosen">
                {t('look.thatIs')} <span lang="en">{saidOf(step.options[picked])}</span>
              </div>
            )}
          </>
        )}
      </div>
      {picked !== null && (
        <button ref={nextButton} type="button" className="btn btn-primary look-next" onClick={onNext}>
          {t('look.next')}
        </button>
      )}
    </>
  )
}

function Done({ unit, missed, onRedo }: { unit: LookUnit; missed: string[]; onRedo: () => void }) {
  const { t, locale } = useI18n()
  const [done, setDone] = useState<LookDone | null>(null)
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const sent = useRef(false)
  // Of the lesson's own actions: a story may ask about an earlier one.
  const words = unit.verbs.filter((v) => missed.includes(v.id)).map((v) => v.id)
  const practice = !unit.story.length
  // Practice looks back only at what was missed.
  const shown = practice ? unit.verbs.filter((v) => words.includes(v.id)) : unit.verbs

  const save = () => {
    setError(null)
    repository
      .finishLook(unit.id, missed.length, words)
      .then((got) => {
        setDone(got)
        play('win')
      })
      .catch((err: unknown) => setError(explain(err, t, t('error.server'))))
  }
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
    save()
    // Once, when the lesson ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="stack gap-6 look">
      <Back />
      <section className="card elev-sm stack gap-3" data-testid="look-finished">
        <h1 ref={heading} tabIndex={-1}>
          {t(practice ? 'look.practice.done' : 'look.finished')}
        </h1>
        {done ? (
          <>
            <Stars n={done.stars} />
            {done.coins > 0 && <span className="games-coins">{t('games.earned', done.coins)}</span>}
          </>
        ) : error ? (
          <div className="stack gap-2" role="alert">
            {error}
            <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={save}>
              {t('look.retry')}
            </button>
          </div>
        ) : (
          <div role="status">{t('look.saving')}</div>
        )}
        <div>
          {t('look.slips', missed.length)} {words.length > 0 && t('look.review')}
        </div>
        <div className="row gap-2 wrap">
          {done?.next && (
            <Link to={`/games/look/${done.next}`} className="btn btn-primary">
              {t('look.nextUnit')}
            </Link>
          )}
          <button type="button" className={practice ? 'btn btn-primary' : 'btn btn-secondary'} onClick={onRedo}>
            {t(practice ? 'look.practice.more' : 'look.redo')}
          </button>
        </div>
      </section>
      {shown.length > 0 && <section className="stack gap-3" aria-labelledby="look-words">
        <h2 id="look-words" style={{ margin: 0 }}>
          {t(practice ? 'look.practice.missed' : 'look.words')}
        </h2>
        <div className="look-cards">
          {shown.map((v) => {
            const picture = unit.story.find((l) => l.picture.verb === v.id)?.picture ?? {
              who: 'girl' as const,
              verb: v.id,
              object: Object.keys(v.objects)[0],
            }
            return (
              <div key={v.id} className="card look-card">
                <LookScene picture={picture} />
                <strong lang="en">{v.base}</strong>
                {locale === 'vi' && <span lang="vi">{v.vi}</span>}
                <span className="card-meta" lang="en">
                  {sentence(v, picture)}
                </span>
              </div>
            )
          })}
        </div>
      </section>}
      {done && <GameQuests />}
    </div>
  )
}
