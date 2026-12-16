import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DictationWord } from '../components/DictationWord'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { dailyClips } from '../lib/dailyQuiz'
import { align, missedWords, score, type Mark } from '../lib/dictation'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { playSentence, stopSentence } from '../lib/sentenceAudio'
import { repository, type BankWord } from '../repository'

/**
 * Writing the day's example sentences down from hearing them: one at a time,
 * checked word by word as soon as it is typed, the sentence and its meaning
 * shown after. It counts once a day, after the day's words are learned.
 */
export function DailyDictationScreen() {
  const t = useT()
  const day = useRemote('daily', () => repository.dailyWords())

  const header = (
    <div>
      <Link className="blog-back" to="/vocabulary/today">
        ← {t('daily.title')}
      </Link>
      <h1 style={{ margin: '4px 0 2px' }}>{t('daily.dict.title')}</h1>
      <div className="card-meta">{t('daily.dict.intro')}</div>
    </div>
  )

  if (day.state === 'loading') return <Loading />
  if (day.state === 'error') {
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card-meta" role="alert">
          {day.message}
        </div>
      </div>
    )
  }
  if (!day.value.finished || day.value.words.length === 0) {
    return (
      <div className="stack gap-4 daily">
        {header}
        <div className="card elev-sm stack gap-2">
          <span>{t('daily.dict.notYet')}</span>
          <Link className="btn btn-primary" style={{ alignSelf: 'flex-start' }} to="/vocabulary/today">
            {t('daily.title')}
          </Link>
        </div>
      </div>
    )
  }
  return (
    <div className="stack gap-4 daily">
      {header}
      <Sentences words={day.value.words} />
    </div>
  )
}

function Sentences({ words }: { words: BankWord[] }) {
  const t = useT()
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const [typed, setTyped] = useState('')
  const [checked, setChecked] = useState<Mark[][]>([])
  const [result, setResult] = useState<{ first: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const sent = useRef(false)
  const input = useRef<HTMLTextAreaElement | null>(null)

  const done = checked.length === words.length
  const w = words[Math.min(index, words.length - 1)]
  const marks = checked[index] ?? null
  const totals = useMemo(
    () => checked.map(score).reduce((a, s) => ({ right: a.right + s.right, total: a.total + s.total }), { right: 0, total: 0 }),
    [checked],
  )
  const clips = dailyClips(words)

  useEffect(() => () => stopSentence(), [])

  // Once, on writing the last one down.
  useEffect(() => {
    if (!done || sent.current) return
    sent.current = true
    repository
      .finishDailyDictation(totals.right, Math.max(totals.total, 1), missedWords(checked))
      .then(setResult)
      .catch((err: unknown) => setError(explain(err, t, t('common.loadFailed'))))
  }, [done, totals, checked, t])

  const check = () => {
    if (marks) return
    setChecked((c) => [...c, align(typed, w.example)])
  }
  const next = () => {
    setIndex(index + 1)
    setTyped('')
    const after = words[index + 1]
    if (after) void playSentence(after.example, after.clipId)
    input.current?.focus()
  }

  if (done && index === words.length) {
    return (
      <div className="card elev-sm daily-done stack gap-2" data-testid="daily-dict-done">
        <span className="daily-done-mark" aria-hidden="true">
          ✍️
        </span>
        <strong>{t('daily.dict.doneTitle', words.length)}</strong>
        <span>{t('daily.dict.total', totals.right, totals.total)}</span>
        {result?.first && <span className="tag tag-accent">{t('daily.points', 3)}</span>}
        {error && (
          <span className="card-meta" role="alert">
            {error}
          </span>
        )}
        <div className="row gap-2 wrap">
          {clips.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => navigate(`/library/${clips[0]}/practice?daily=1`)}>
              {t('daily.shadow')}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/vocabulary/today')}>
            {t('daily.backToDaily')}
          </button>
        </div>
      </div>
    )
  }

  const lineScore = marks ? score(marks) : null
  return (
    <section className="card elev-sm stack gap-3 daily-dict" data-testid="daily-dict">
      <div className="row between">
        <span className="card-kicker">{t('daily.dict.position', index + 1, words.length)}</span>
        <span className="tag tag-outline">{w.word}</span>
      </div>
      <div className="row gap-2 wrap">
        <button type="button" className="btn btn-secondary" onClick={() => void playSentence(w.example, w.clipId)}>
          🔊 {t('daily.dict.listen')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => void playSentence(w.example, w.clipId, true)}>
          🐢 {t('daily.dict.slow')}
        </button>
      </div>
      <textarea
        ref={input}
        className="input daily-dict-input"
        lang="en"
        rows={2}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder={t('daily.dict.placeholder')}
        aria-label={t('daily.dict.placeholder')}
        value={typed}
        readOnly={!!marks}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (marks) next()
            else if (typed.trim()) check()
          }
        }}
      />
      {marks && lineScore && (
        <div className="stack gap-1" role="status">
          <p className="dict-text" lang="en" data-testid="daily-dict-marks">
            {marks.map((m, k) => (
              <DictationWord key={k} mark={m} t={t} />
            ))}
          </p>
          <span className="card-meta">
            {t('daily.dict.lineScore', lineScore.right, lineScore.total)} · {w.exampleVi}
          </span>
        </div>
      )}
      <div className="row gap-2 wrap">
        {!marks ? (
          <button type="button" className="btn btn-primary" disabled={!typed.trim()} onClick={check}>
            {t('daily.dict.check')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={next}>
            {index + 1 < words.length ? t('daily.dict.next') : t('daily.dict.finish')}
          </button>
        )}
      </div>
    </section>
  )
}
