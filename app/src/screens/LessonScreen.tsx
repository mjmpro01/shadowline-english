import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Celebrate } from '../components/Celebrate'
import { DictationWord } from '../components/DictationWord'
import { Loading } from '../components/LoadState'
import { Knight, Stars, Tip, type KnightPose } from '../components/PathParts'
import { useText } from '../lib/pathText'
import { QuestionBody } from '../components/QuestionBody'
import { Say, WordCard } from '../components/WordCard'
import { useI18n } from '../i18n'
import type { QuizQuestion } from '../lib/dailyQuiz'
import { reading } from '../lib/dialogue'
import { align, score as scoreMarks, type Mark } from '../lib/dictation'
import { explain } from '../lib/errors'
import { canListen, useListener } from '../lib/listen'
import { LESSON_PASS, dictationLines, lessonQuiz, percentRight, wrongAnswer } from '../lib/path'
import { playSentence } from '../lib/sentenceAudio'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import { repository, type PathLesson, type PathLine, type WrongAnswer } from '../repository'
import { useApp } from '../store/context'
import '../styles/arena.css'
import '../styles/path.css'

const STEPS = ['words', 'tip', 'talk', 'write', 'quiz', 'done'] as const
type Step = (typeof STEPS)[number]

/** The knight's pose at each step of a lesson. */
const POSE: Record<Exclude<Step, 'done'>, KnightPose> = {
  words: 'words',
  tip: 'tip',
  talk: 'listen',
  write: 'write',
  quiz: 'tip',
}

/** How long a quiz answer stays on screen before the next question. */
const FEEDBACK_MS = 1100
/** How long a wrong grammar question's explanation stays up. */
const EXPLAIN_MS = 3600

/** A line said aloud counts once this share of its words was heard. */
const SAID_ENOUGH = 0.6

/**
 * One lesson of the path, step by step: its words, a short note, a dialogue
 * to hear and say, three lines to write down, then a check. A pass (70% of
 * the check) earns stars and puts the words in the learner's vocabulary.
 */
export function LessonScreen() {
  const { id = '' } = useParams()
  return <Lesson key={id} id={id} />
}

function Lesson({ id }: { id: string }) {
  const { t } = useI18n()
  const text = useText()
  const navigate = useNavigate()
  const { refreshVocab } = useApp()
  const [lesson, setLesson] = useState<PathLesson | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('words')
  const [word, setWord] = useState(0)
  const [quiz, setQuiz] = useState<QuizQuestion[]>([])
  const [index, setIndex] = useState(0)
  const [right, setRight] = useState(0)
  const [feedback, setFeedback] = useState<{ right: boolean; answer: string; explain?: string } | null>(null)
  // The questions got wrong, for the review (Ôn lỗi sai).
  const missed = useRef<WrongAnswer[]>([])
  const [missedCount, setMissedCount] = useState(0)
  const [result, setResult] = useState<{ score: number; passed: boolean; stars: number; first: boolean; added: number } | null>(null)
  const [cheer, setCheer] = useState(false)
  const finishing = useRef(false)

  useEffect(() => {
    let alive = true
    repository
      .pathLesson(id)
      .then((l) => {
        if (!alive) return
        setLesson(l)
        setQuiz(lessonQuiz(l))
      })
      .catch((err) => alive && setError(explain(err, t, t('path.loadFailed'))))
    return () => {
      alive = false
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // Each step starts at the top.
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step])

  const finish = useCallback(
    async (score: number) => {
      if (finishing.current) return
      finishing.current = true
      try {
        setMissedCount(missed.current.length)
      const got = await repository.finishPathLesson(id, score, missed.current)
        setResult({ score, ...got })
        if (got.passed) setCheer(true)
        if (got.added > 0) void refreshVocab()
      } catch (err) {
        setError(explain(err, t, t('error.server')))
      }
    },
    [id, refreshVocab, t],
  )

  if (error && !lesson) {
    return (
      <div className="stack gap-3">
        <div className="card-meta" role="alert">
          {error}
        </div>
        <Link to="/dashboard" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
          {t('path.backHome')}
        </Link>
      </div>
    )
  }
  if (!lesson) return <Loading />

  const at = STEPS.indexOf(step)
  const go = (s: Step) => setStep(s)

  const answer = (q: QuizQuestion, chosen: string) => {
    const ok = chosen === q.answer
    const total = right + (ok ? 1 : 0)
    if (ok) setRight(total)
    else missed.current.push(wrongAnswer(q))
    // A wrong grammar question shows why, and stays up long enough to read it.
    const why = ok ? undefined : q.explain
    setFeedback({ right: ok, answer: q.answer, explain: why })
    window.setTimeout(() => {
      setFeedback(null)
      if (index + 1 < quiz.length) setIndex(index + 1)
      else {
        go('done')
        void finish(percentRight(total, quiz.length))
      }
    }, why ? EXPLAIN_MS : FEEDBACK_MS)
  }

  const retry = () => {
    finishing.current = false
    missed.current = []
    setResult(null)
    setRight(0)
    setIndex(0)
    setQuiz(lessonQuiz(lesson))
    setStep('quiz')
  }

  return (
    <div className="stack gap-4 path-lesson" data-testid="lesson" data-step={step}>
      {cheer && <Celebrate message={t('path.done.cheer')} onDone={() => setCheer(false)} />}
      <div className="stack gap-1">
        <div className="row between gap-2" style={{ alignItems: 'center' }}>
          <Link to="/dashboard" className="btn btn-ghost btn-sm">
            ← {t('path.backHome')}
          </Link>
          <span className="card-meta">{t('path.lessonOf', lesson.position, lesson.count)}</span>
        </div>
        <div className="row gap-3 path-lesson-head">
          <div className="stack gap-1" style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ margin: 0 }}>{text(lesson.title)}</h1>
            <div className="path-steps" role="list" aria-label={t('path.steps')}>
              {STEPS.slice(0, 5).map((s, i) => (
                <span key={s} role="listitem" className="path-step" data-state={i < at ? 'done' : i === at ? 'now' : 'later'}>
                  {t(`path.step.${s}`)}
                </span>
              ))}
            </div>
          </div>
          {step !== 'done' && <Knight pose={POSE[step]} size={92} />}
        </div>
      </div>

      {step === 'words' && (
        <section className="stack gap-3" aria-label={t('path.step.words')}>
          <WordCard w={lesson.entries[word]} position={t('path.wordOf', word + 1, lesson.entries.length)} />
          <div className="row gap-2">
            {word > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => setWord(word - 1)}>
                {t('path.back')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (word + 1 < lesson.entries.length ? setWord(word + 1) : go('tip'))}
            >
              {t('path.next')}
            </button>
          </div>
        </section>
      )}

      {step === 'tip' && (
        <section className="card elev-sm stack gap-3" aria-label={t('path.step.tip')}>
          <span className="card-kicker">💡 {t('path.step.tip')}</span>
          <Tip text={lesson.tip} />
          <div className="row gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => go('words')}>
              {t('path.back')}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => go('talk')}>
              {t('path.next')}
            </button>
          </div>
        </section>
      )}

      {step === 'talk' && <Talk lines={lesson.dialogue.lines} title={lesson.dialogue.title} onBack={() => go('tip')} onNext={() => go('write')} />}

      {step === 'write' && <Write lines={dictationLines(lesson)} onBack={() => go('talk')} onNext={() => go('quiz')} />}

      {step === 'quiz' && quiz[index] && (
        <section className="card elev-sm daily-quiz" aria-label={t('path.step.quiz')}>
          <div className="card-kicker">{t('path.quizOf', index + 1, quiz.length)}</div>
          <QuestionBody key={index} q={quiz[index]} busy={feedback !== null} onAnswer={(a) => answer(quiz[index], a)} />
          {feedback && (
            <p className="daily-feedback" role="status" data-right={feedback.right ? '' : undefined}>
              {feedback.right ? t('daily.right') : t('daily.wrong', feedback.answer)}
            </p>
          )}
          {feedback?.explain && (
            <p className="path-explain" data-testid="path-explain">
              {feedback.explain}
            </p>
          )}
        </section>
      )}

      {step === 'done' && (
        <section className="card elev-sm stack gap-2 path-done" data-testid="lesson-done" data-passed={result?.passed || undefined}>
          {!result ? (
            <Loading />
          ) : result.passed ? (
            <>
              <Knight pose="cheer" size={150} />
              <strong>{t('path.done.passed')}</strong>
              <Stars n={result.stars} label={t('path.stars', result.stars)} />
              <span>{t('path.done.score', result.score)}</span>
              {missedCount > 0 && (
                <Link to="/review" className="card-meta" data-testid="to-review">
                  {t('path.done.mistakes')}
                </Link>
              )}
              {result.first && <span className="tag tag-accent">{t('path.done.points', 10)}</span>}
              {result.added > 0 && <span className="card-meta">{t('path.done.added', result.added)}</span>}
              <div className="row gap-2 wrap">
                {lesson.nextLesson ? (
                  <button type="button" className="btn btn-primary" onClick={() => navigate(`/path/lesson/${lesson.nextLesson}`)}>
                    {t('path.done.nextLesson')}
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={() => navigate(`/path/exam/${lesson.stage}`)}>
                    {t('path.done.toExam')}
                  </button>
                )}
                <Link to="/dashboard" className="btn btn-ghost">
                  {t('path.backHome')}
                </Link>
              </div>
              {lesson.talk && <TalkToTutor lessonId={lesson.id} />}
            </>
          ) : (
            <>
              <Knight pose="retry" size={150} />
              <strong>{t('path.done.failed', LESSON_PASS)}</strong>
              <span>{t('path.done.score', result.score)}</span>
              {missedCount > 0 && (
                <Link to="/review" className="card-meta" data-testid="to-review">
                  {t('path.done.mistakes')}
                </Link>
              )}
              <div className="row gap-2 wrap">
                <button type="button" className="btn btn-primary" onClick={retry}>
                  {t('path.done.retry')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setStep('words')}>
                  {t('path.done.review')}
                </button>
              </div>
            </>
          )}
          {error && (
            <div className="card-meta" role="alert">
              {error}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

/** Hear and say: each line read aloud, then said back and heard. */
/**
 * After a lesson from A2 on: the lesson's conversation again, freely, with
 * the tutor playing the other side and correcting each turn.
 */
function TalkToTutor({ lessonId }: { lessonId: string }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const start = async () => {
    setBusy(true)
    setError('')
    try {
      const session = await repository.startRoleplay({ scenario: 'lesson', lessonId })
      navigate(`/dialogues/roleplay/${session.id}`)
    } catch (err) {
      setError(explain(err, t, t('error.server')))
      setBusy(false)
    }
  }
  return (
    <div className="card path-tutor stack gap-2" data-testid="lesson-tutor">
      <strong>{t('path.tutor.title')}</strong>
      <span className="card-meta">{t('path.tutor.body')}</span>
      <div>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void start()}>
          {busy ? t('roleplay.starting') : t('path.tutor.start')}
        </button>
      </div>
      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

function Talk({ lines, title, onBack, onNext }: { lines: PathLine[]; title: string; onBack: () => void; onNext: () => void }) {
  const { t } = useI18n()
  const listener = useListener()
  const [saying, setSaying] = useState<number | null>(null)
  const [heard, setHeard] = useState<Record<number, number>>({})
  const [showVi, setShowVi] = useState(true)
  const mic = canListen()

  const playAll = () => {
    const at = (i: number) => {
      if (i >= lines.length) return
      speak(lines[i].en, { voice: lines[i].speaker === 'A' ? 0 : 1, onEnd: () => at(i + 1) })
    }
    at(0)
  }

  const say = async (i: number) => {
    stopSpeaking()
    setSaying(i)
    const said = await listener.listen()
    setSaying(null)
    const r = reading(said, lines[i].en)
    setHeard((h) => ({ ...h, [i]: r.total ? r.heard / r.total : 0 }))
  }

  return (
    <section className="card elev-sm stack gap-3" aria-label={t('path.step.talk')}>
      <div className="row between wrap gap-2">
        <span className="card-kicker">🗣 {title}</span>
        <div className="row gap-2">
          {canSpeak() && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={playAll}>
              ▶ {t('path.talk.playAll')}
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={showVi} onClick={() => setShowVi((v) => !v)}>
            {t('path.talk.vi')}
          </button>
        </div>
      </div>
      <div className="card-meta">{mic ? t('path.talk.how') : t('path.talk.noMic')}</div>
      <ol className="path-lines">
        {lines.map((l, i) => {
          const share = heard[i]
          return (
            <li key={i} className="path-line" data-speaker={l.speaker} data-said={share !== undefined ? (share >= SAID_ENOUGH ? 'ok' : 'try') : undefined}>
              <span className="path-line-who" aria-hidden="true">
                {l.speaker}
              </span>
              <div className="stack gap-1" style={{ minWidth: 0, flex: 1 }}>
                <span lang="en" className="path-line-en">
                  {l.en}
                </span>
                {showVi && <span className="card-meta">{l.vi}</span>}
                {saying === i && <span className="card-meta">🎙 {listener.said || t('path.talk.listening')}</span>}
                {share !== undefined && saying !== i && (
                  <span className="card-meta">{share >= SAID_ENOUGH ? `✓ ${t('path.talk.good')}` : t('path.talk.again')}</span>
                )}
              </div>
              <div className="row gap-1">
                <Say text={l.en} label={t('path.say', l.en)} />
                {mic && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={t('path.talk.sayLine', l.en)}
                    disabled={saying !== null}
                    onClick={() => void say(i)}
                  >
                    🎙
                  </button>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <div className="row gap-2">
        <button type="button" className="btn btn-ghost" onClick={onBack}>
          {t('path.back')}
        </button>
        <button type="button" className="btn btn-primary" onClick={onNext}>
          {t('path.next')}
        </button>
      </div>
    </section>
  )
}

/** Write it down: three lines heard and typed, then marked word by word. */
function Write({ lines, onBack, onNext }: { lines: PathLine[]; onBack: () => void; onNext: () => void }) {
  const { t } = useI18n()
  const [at, setAt] = useState(0)
  const [typed, setTyped] = useState('')
  const [marks, setMarks] = useState<Mark[] | null>(null)
  const [right, setRight] = useState(0)
  const [total, setTotal] = useState(0)
  const line = lines[at]
  const result = useMemo(() => (marks ? scoreMarks(marks) : null), [marks])
  if (!line) return null

  const check = () => {
    const m = align(typed, line.en)
    const s = scoreMarks(m)
    setMarks(m)
    setRight((r) => r + s.right)
    setTotal((n) => n + s.total)
  }
  const next = () => {
    if (at + 1 < lines.length) {
      setAt(at + 1)
      setTyped('')
      setMarks(null)
    } else onNext()
  }

  return (
    <section className="card elev-sm stack gap-3" aria-label={t('path.step.write')}>
      <span className="card-kicker">✍️ {t('path.write.of', at + 1, lines.length)}</span>
      <div className="row gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void playSentence(line.en, null)}>
          🔊 {t('path.write.hear')}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void playSentence(line.en, null, true)}>
          🐢 {t('path.write.slow')}
        </button>
      </div>
      <textarea
        className="input"
        rows={2}
        lang="en"
        aria-label={t('path.write.label')}
        value={typed}
        disabled={marks !== null}
        onChange={(e) => setTyped(e.target.value)}
      />
      {marks && result && (
        <div className="stack gap-1" role="status">
          <p className="dict-marks" lang="en">
            {marks.map((m, k) => (
              <DictationWord key={k} mark={m} t={t} />
            ))}
          </p>
          <span className="card-meta">
            {t('path.write.score', result.right, result.total)} · {line.vi}
          </span>
        </div>
      )}
      <div className="row gap-2 wrap">
        {at === 0 && marks === null && (
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            {t('path.back')}
          </button>
        )}
        {marks === null ? (
          <>
            <button type="button" className="btn btn-primary" disabled={!typed.trim()} onClick={check}>
              {t('path.write.check')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={next}>
              {t('path.write.skip')}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={next}>
            {at + 1 < lines.length ? t('path.write.nextLine') : t('path.next')}
          </button>
        )}
        {total > 0 && <span className="card-meta">{t('path.write.total', right, total)}</span>}
      </div>
    </section>
  )
}
