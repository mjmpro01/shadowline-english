import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { explain } from '../lib/errors'
import { repository, type TodaysQuestion as Question } from '../repository'

/**
 * Câu hỏi hôm nay: one of the bank's grammar or vocabulary questions a day, at
 * the learner's level. Answered once: the right one and why show after, and a
 * right answer is a point toward the day's goal.
 */
export function TodaysQuestion({ onAnswered }: { onAnswered: () => void }) {
  const t = useT()
  const [q, setQ] = useState<Question | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    repository
      .todaysQuestion()
      .then((got) => alive && setQ(got))
      .catch(() => alive && setQ(null))
    return () => {
      alive = false
    }
  }, [])

  if (!q) return null
  const answered = q.chosen !== null && q.answer !== undefined
  const choose = async (i: number) => {
    if (busy || answered) return
    setBusy(true)
    setError('')
    try {
      const got = await repository.answerTodaysQuestion(i)
      setQ(got)
      if (got.first) onAnswered()
    } catch (err) {
      setError(explain(err, t, t('error.server')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="today-question" aria-labelledby="today-question-title" data-testid="todays-question">
      <h3 id="today-question-title" className="today-question-title">
        {t('today.question')} <span className="today-question-level mono">{q.level}</span>
      </h3>
      <p className="today-question-stem">{q.stem}</p>
      <div className="today-question-options" role="group" aria-label={q.stem}>
        {q.options.map((option, i) => {
          const state = !answered ? undefined : i === q.answer ? 'right' : i === q.chosen ? 'wrong' : undefined
          return (
            <button
              key={i}
              type="button"
              className="today-question-option"
              data-state={state}
              aria-pressed={answered ? i === q.chosen : undefined}
              disabled={busy || answered}
              onClick={() => void choose(i)}
            >
              {option}
            </button>
          )
        })}
      </div>
      {answered && (
        <div className="today-question-after" role="status">
          <strong>{q.chosen === q.answer ? t('today.questionRight') : t('today.questionWrong', q.options[q.answer!])}</strong>
          {q.explain && <p>{q.explain}</p>}
        </div>
      )}
      {!answered && <p className="today-question-hint">{t('today.questionHint')}</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
