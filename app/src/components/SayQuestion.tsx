import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '../i18n'
import { canListen, useListener } from '../lib/listen'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { betterTry, saidWhole } from '../lib/voiceDuel'
import type { DuelQuestion } from '../repository'
import { Icon } from './Icon'

/**
 * A voice duel's question: a word or a sentence to say aloud. Said whole, it
 * strikes at once; otherwise the learner strikes with what was heard, or says
 * it again while there is time, and the better try counts.
 */
export function SayQuestion({
  q,
  busy,
  onAnswer,
  onHeard,
  onQuiet,
  children,
}: {
  q: DuelQuestion
  busy: boolean
  onAnswer: (said: string) => void
  /** The best try so far, for when the time runs out. */
  onHeard: (said: string) => void
  /** Goes on by choosing answers instead. */
  onQuiet: () => void
  children?: ReactNode
}) {
  const t = useT()
  const listener = useListener()
  const [best, setBest] = useState<string | null>(null)
  const kept = useRef('')
  const alive = useRef(true)
  const mic = useRef<HTMLButtonElement>(null)
  const works = canListen() && listener.failed === null

  useEffect(() => {
    alive.current = true
    mic.current?.focus({ preventScroll: true })
    return () => {
      alive.current = false
      stopSpeaking()
    }
  }, [])

  // What is being heard counts too, should the time run out half way.
  const { said, listening } = listener
  useEffect(() => {
    if (said) onHeard(betterTry(q.prompt, kept.current, said))
  }, [said, q.prompt, onHeard])

  const say = async () => {
    if (listening) {
      listener.stop()
      return
    }
    stopSpeaking()
    const now = await listener.listen()
    if (!alive.current) return
    kept.current = betterTry(q.prompt, kept.current, now)
    setBest(kept.current)
    if (saidWhole(q.prompt, kept.current)) onAnswer(kept.current)
  }

  return (
    <div className="duel-question" data-kind="say">
      {children}
      <p className="duel-ask">{t('arena.ask.say')}</p>
      <p className="duel-word" data-long={q.prompt.includes(' ') || undefined} lang="en" data-testid="say-line">
        {q.prompt}
      </p>
      {q.ipa && <p className="duel-hint mono">/{q.ipa}/</p>}
      {q.hint && <p className="duel-hint">{q.hint}</p>}
      {works ? (
        <>
          <div className="duel-say">
            {canSpeak() && (
              <button type="button" className="btn btn-secondary" disabled={busy || listening} onClick={() => speak(q.prompt)}>
                <Icon name="volume" size={18} />
                {t('arena.say.model')}
              </button>
            )}
            <button
              type="button"
              ref={mic}
              className="btn btn-primary duel-mic"
              data-on={listening || undefined}
              disabled={busy}
              onClick={() => void say()}
            >
              <Icon name="mic" size={22} />
              {listening ? t('arena.say.listening') : best === null ? t('arena.say.go') : t('arena.say.again')}
            </button>
            {best && !listening && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onAnswer(best)}>
                <Icon name="sword" size={18} />
                {t('arena.say.strike')}
              </button>
            )}
          </div>
          <p className="card-meta duel-said" role="status">
            {listening ? said : best === null ? '' : best ? t('arena.say.heard', best) : t('arena.say.nothing')}
          </p>
        </>
      ) : (
        <p className="card-meta duel-said" role="alert">
          {t(listener.failed === 'not-allowed' ? 'arena.say.noMic' : 'arena.say.noEars')}
        </p>
      )}
      <button type="button" className={works ? 'link-button duel-quiet' : 'btn btn-primary duel-quiet'} disabled={busy} onClick={onQuiet}>
        {t('arena.say.quiet')}
      </button>
    </div>
  )
}
