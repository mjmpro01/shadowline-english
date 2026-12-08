import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import { dailyClips } from '../lib/dailyQuiz'
import { repository, type BankWord } from '../repository'

/** How often, and how many times, to look again for the day's recordings. */
const POLL_MS = 5000
const POLL_TRIES = 12

/**
 * After the day's words: their example sentences, to write down from hearing
 * them and to shadow. The server reads the sentences in the background, today's
 * first; until one has a recording, shadowing waits and says so.
 */
export function DailyPractice({ words: initial }: { words: BankWord[] }) {
  const t = useT()
  const navigate = useNavigate()
  const [words, setWords] = useState(initial)
  const [tries, setTries] = useState(0)
  const clips = dailyClips(words)
  const waiting = clips.length < words.length && tries < POLL_TRIES

  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => {
      repository
        .dailyWords()
        .then((day) => setWords(day.words))
        .catch(() => undefined)
        .finally(() => setTries((n) => n + 1))
    }, POLL_MS)
    return () => window.clearTimeout(timer)
  }, [waiting, tries])

  return (
    <section className="card elev-sm stack gap-2 daily-practice" data-testid="daily-practice">
      <strong>{t('daily.practiceTitle')}</strong>
      <span className="card-meta">{t('daily.practiceIntro')}</span>
      <div className="row gap-2 wrap">
        <button type="button" className="btn btn-primary" onClick={() => navigate('/vocabulary/today/dictation')}>
          {t('daily.dictate')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={clips.length === 0}
          onClick={() => navigate(`/library/${clips[0]}/practice?daily=1`)}
        >
          {t('daily.shadow')}
        </button>
      </div>
      {clips.length === 0 && (
        <span className="card-meta" role="status">
          {waiting ? t('daily.preparingAudio') : t('daily.audioLater')}
        </span>
      )}
    </section>
  )
}
