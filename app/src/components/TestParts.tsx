import { useEffect, useRef, useState } from 'react'
import type { Translate } from '../i18n'
import { Icon } from './Icon'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { repository, type BankLine } from '../repository'

/** The pieces a test is made of — a question and its options, a gapped
 *  sentence, a recording, an answer looked back over — shared by the level
 *  tests and the TOEIC mini tests. */

/** A question with its options, the chosen one pressed. */
export function Choice({
  n,
  id,
  q,
  gap,
  options,
  heard,
  chosen,
  onChoose,
}: {
  n: number
  id: string
  q: string
  gap?: boolean
  options: string[]
  /** The options are heard, not read: only their letters are shown. */
  heard?: boolean
  chosen: number | undefined
  onChoose: (id: string, option: number) => void
}) {
  return (
    <div className="card elev-sm stack gap-2 test-question" data-testid={`q-${id}`}>
      <p className="test-stem">
        <span className="test-n">{n}.</span> {gap ? <Gapped stem={q} /> : q}
      </p>
      <div className="test-options" role="group" aria-label={q}>
        {options.map((option, i) => (
          <button key={option} type="button" className="test-option" aria-pressed={chosen === i} onClick={() => onChoose(id, i)}>
            <span className="test-letter">{String.fromCharCode(65 + i)}</span>
            {!heard && option}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A sentence with its gap drawn as a gap. */
export function Gapped({ stem, fill }: { stem: string; fill?: string }) {
  const [before, after = ''] = stem.split('___')
  return (
    <>
      {before}
      <span className="test-gap">{fill ?? '\u00a0'}</span>
      {after}
    </>
  )
}

/** A recording, played `left` more times (null: as often as wanted); read in
 *  the browser's voices, speaker B in its second, while its audio is still
 *  being made. */
export function Recording({
  title,
  clipId,
  lines,
  left,
  onPlay,
  t,
}: {
  title?: string
  clipId?: string
  lines: BankLine[]
  left: number | null
  onPlay: () => void
  t: Translate
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    if (!clipId) return
    let wanted = true
    repository
      .clipAudioURL(clipId)
      .then((u) => wanted && setUrl(u))
      .catch(() => undefined)
    return () => {
      wanted = false
    }
  }, [clipId])

  useEffect(() => () => stopSpeaking(), [])

  const spent = left !== null && left <= 0
  const play = () => {
    if (spent || playing) return
    onPlay()
    setPlaying(true)
    if (url && audio.current) {
      audio.current.currentTime = 0
      void audio.current.play().catch(() => setPlaying(false))
      return
    }
    const step = (i: number) => {
      if (i >= lines.length) {
        setPlaying(false)
        return
      }
      speak(lines[i].text, {
        voice: lines[i].speaker === 'A' ? 0 : 1,
        onEnd: () => step(i + 1),
      })
    }
    step(0)
  }

  const can = !!url || (lines.length > 0 && canSpeak())
  return (
    <div className="card elev-sm stack gap-2 test-listen" data-testid="test-listen">
      {title && <strong>{title}</strong>}
      {url && <audio ref={audio} src={url} preload="auto" onEnded={() => setPlaying(false)} />}
      <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
        <button type="button" className="btn btn-primary" disabled={!can || spent || playing} onClick={play}>
          <Icon name="volume" size={16} />
          {playing ? t('tests.playing') : t('tests.play')}
        </button>
        {left !== null && (
          <span className="card-meta" data-testid="test-listens">
            {t('tests.listensLeft', left)}
          </span>
        )}
      </div>
      {!can && <span className="card-meta">{t('tests.noAudio')}</span>}
    </div>
  )
}

export function Answer({
  n,
  stem,
  gap,
  options,
  right,
  chosen,
  explain,
  t,
}: {
  n: number
  stem: string
  gap?: boolean
  options: string[]
  right: number
  chosen: number | undefined
  explain: string
  t: Translate
}) {
  const ok = chosen === right
  return (
    <div className="card elev-sm stack gap-1 test-answer" data-right={ok || undefined}>
      <p className="test-stem">
        <span className="test-n">{n}.</span> {gap ? <Gapped stem={stem} fill={options[right]} /> : stem}
      </p>
      <span className="card-meta">
        {ok ? '✓ ' : '✗ '}
        {chosen === undefined ? t('tests.left') : t('tests.yours', options[chosen] ?? '')}
        {!ok && ` · ${t('tests.right', options[right] ?? '')}`}
      </span>
      <span className="card-meta">{explain}</span>
    </div>
  )
}
