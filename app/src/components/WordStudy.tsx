import { useEffect, useState, type ReactNode } from 'react'
import { QuestionBody } from './QuestionBody'
import { WordCard } from './WordCard'
import { useT } from '../i18n'
import { buildQuiz, type QuizQuestion } from '../lib/dailyQuiz'
import type { BankWord, DailyExtra, DailyResult } from '../repository'

/** How long a quiz answer stays on screen before the next question. */
const FEEDBACK_MS = 1100
/** How long a wrong bank question's explanation stays up. */
const EXPLAIN_MS = 3600

/** What a study session ends with. */
export interface StudyDone {
  /** How each word went, for the server. */
  results: DailyResult[]
  quiz: QuizQuestion[]
  /** Right or wrong, by the question's word. */
  answers: Record<string, boolean>
}

/**
 * New words learnt one card at a time, then a short quiz on the ones the
 * learner did not mark as known: "Từ mới hôm nay" and a TOEIC set.
 */
export function WordStudy({
  words,
  extras,
  more = [],
  aside,
  onDone,
}: {
  words: BankWord[]
  /** Other words, for wrong answers in the quiz. */
  extras: DailyExtra[]
  /** Questions to ask after the words' own (a bank question). */
  more?: QuizQuestion[]
  /** Shown above the cards, not the quiz (the settings). */
  aside?: ReactNode
  onDone: (done: StudyDone) => void
}) {
  const t = useT()
  const [stage, setStage] = useState<'learn' | 'quiz'>('learn')
  const [index, setIndex] = useState(0)
  const [known, setKnown] = useState<Set<string>>(new Set())
  const [quiz, setQuiz] = useState<QuizQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, boolean>>({})
  const [feedback, setFeedback] = useState<{ right: boolean; answer: string; explain?: string } | null>(null)

  // Each new step starts at the top, the card or question in view.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [stage])

  const finish = (quizAsked: QuizQuestion[], got: Record<string, boolean>) =>
    onDone({
      quiz: quizAsked,
      answers: got,
      results: words.map((w) => ({
        word: w.word,
        known: known.has(w.word),
        right: known.has(w.word) || got[w.word] === true,
      })),
    })

  const startQuiz = () => {
    const questions = buildQuiz({ words, extras }, known)
    if (questions.length > 0) questions.push(...more)
    if (questions.length === 0) {
      finish([], {})
      return
    }
    setQuiz(questions)
    setIndex(0)
    setStage('quiz')
  }

  const answer = (q: QuizQuestion, chosen: string) => {
    const right = chosen === q.answer
    const got = { ...answers, [q.word]: right }
    setAnswers(got)
    const why = right ? undefined : q.explain
    setFeedback({ right, answer: q.answer, explain: why })
    window.setTimeout(
      () => {
        setFeedback(null)
        if (index + 1 < quiz.length) setIndex(index + 1)
        else finish(quiz, got)
      },
      why ? EXPLAIN_MS : FEEDBACK_MS,
    )
  }

  if (stage === 'learn') {
    const w = words[index]
    const last = index === words.length - 1
    return (
      <>
        {aside}
        <WordCard
          w={w}
          position={t('daily.position', index + 1, words.length)}
          known={known.has(w.word)}
          onKnown={() =>
            setKnown((k) => {
              const next = new Set(k)
              if (next.has(w.word)) next.delete(w.word)
              else next.add(w.word)
              return next
            })
          }
        />
        <div className="row gap-2 wrap">
          {index > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setIndex(index - 1)}>
              {t('daily.back')}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => (last ? startQuiz() : setIndex(index + 1))}>
            {last ? t('daily.toQuiz') : t('daily.next')}
          </button>
        </div>
      </>
    )
  }

  const q = quiz[index]
  return (
    <div className="card elev-sm daily-quiz">
      <div className="card-kicker">{t('daily.quizPosition', index + 1, quiz.length)}</div>
      <QuestionBody key={index} q={q} busy={feedback !== null} onAnswer={(a) => answer(q, a)} />
      {feedback && (
        <p className="daily-feedback" role="status" data-right={feedback.right ? '' : undefined}>
          {feedback.right ? t('daily.right') : t('daily.wrong', feedback.answer)}
        </p>
      )}
      {feedback?.explain && (
        <p className="path-explain" data-testid="daily-explain">
          {feedback.explain}
        </p>
      )}
    </div>
  )
}
