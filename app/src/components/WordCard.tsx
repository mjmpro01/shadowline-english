import { useMemo } from 'react'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { canPlaySentence, playSentence } from '../lib/sentenceAudio'
import { canSpeak, speak } from '../lib/speak'
import type { BankWord } from '../repository'

/** 🔊 for an example sentence: the server's recording when there is one. */
export function SaySentence({ text, clipId, label }: { text: string; clipId?: string | null; label: string }) {
  if (!canPlaySentence(clipId)) return null
  return (
    <button
      type="button"
      className="daily-say"
      aria-label={label}
      data-voice={clipId ? 'server' : 'browser'}
      onClick={() => void playSentence(text, clipId)}
    >
      🔊
    </button>
  )
}

export function Say({ text, label }: { text: string; label: string }) {
  if (!canSpeak()) return null
  return (
    <button type="button" className="daily-say" aria-label={label} onClick={() => speak(text)}>
      🔊
    </button>
  )
}

/** A word to learn: the word and its sound, its meaning, and an example
 *  read aloud. With onKnown, a button to say it is already known. */
export function WordCard({
  w,
  position,
  known = false,
  onKnown,
}: {
  w: BankWord
  position: string
  known?: boolean
  onKnown?: () => void
}) {
  const t = useT()
  const pos = useMemo(() => (w.pos ? t(`daily.pos.${w.pos}` as MessageKey) : ''), [t, w.pos])
  return (
    <section className="card elev-sm daily-card" data-testid="daily-card" data-known={known ? '' : undefined} aria-label={w.word}>
      <div className="row between">
        <span className="card-kicker">{position}</span>
        {w.level && <span className="tag tag-outline">{w.level}</span>}
      </div>
      <div className="daily-headword">
        <h2 className="daily-word" lang="en">
          {w.word}
        </h2>
        <Say text={w.word} label={t('daily.sayWord', w.word)} />
      </div>
      <div className="card-meta daily-meta">
        {w.ipa && <span className="mono">/{w.ipa}/</span>}
        <span>{pos}</span>
      </div>
      <p className="daily-meaning">{w.meaningVi}</p>
      <div className="daily-example">
        <p lang="en">
          {w.example} <SaySentence text={w.example} clipId={w.clipId} label={t('daily.sayExample')} />
        </p>
        <p className="card-meta">{w.exampleVi}</p>
      </div>
      {onKnown && (
        <button type="button" className="btn btn-ghost daily-known" aria-pressed={known} onClick={onKnown}>
          {known ? `✓ ${t('daily.knownOn')}` : t('daily.known')}
        </button>
      )}
    </section>
  )
}
