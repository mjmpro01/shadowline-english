import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { useI18n, useT } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { MocksBack } from '../components/MocksBack'
import { SpeakingCard, SpeakingRun } from '../components/SpeakingRun'
import { WritingCard } from '../components/WritingCard'
import { ApiError } from '../lib/api'
import { explain } from '../lib/errors'
import { byKind, resumeAt, sectionOf } from '../lib/mock'
import { useRemote } from '../lib/remote'
import { scoreTone } from '../lib/writing'
import { repository, type Mock, type MockItem, type MockMark, type MockPaper } from '../repository'

/** How often to ask whether the recordings have been listened to. */
const POLL_MS = 2000

/** One mock test: a speaking one while it is sat, then the wait for its marks,
 *  then the marks. */
export function MockScreen() {
  const { id = '' } = useParams()
  const remote = useRemote(id, (key) => repository.mockById(key))
  return (
    <div className="stack gap-6">
      <MocksBack />
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : (
        <Sat key={remote.value.id} first={remote.value} />
      )}
    </div>
  )
}

function Sat({ first }: { first: Mock }) {
  const [mock, setMock] = useState(first)
  const [over, setOver] = useState(first.skill === 'writing' || !first.test || resumeAt(first) > first.test.items.length)
  if (mock.report) return <Marks mock={mock} report={mock.report} />
  if (!over && mock.test) return <Speak mock={mock} paper={mock.test} onOver={() => setOver(true)} />
  return <Marking mock={mock} onMarked={setMock} />
}

/** A speaking test under way: each section is introduced, then its questions
 *  follow one another. Recordings are sent behind the next question. */
function Speak({ mock, paper, onOver }: { mock: Mock; paper: MockPaper; onOver: () => void }) {
  const t = useT()
  const [from] = useState(() => resumeAt(mock))
  const [number, setNumber] = useState(from)
  const [intro, setIntro] = useState(true)
  // Recordings on their way, and those that did not arrive.
  const waiting = useRef(new Map<number, Blob>())
  const [sending, setSending] = useState(0)
  const [lost, setLost] = useState<number[]>([])
  const [sent, setSent] = useState(from > 1)
  const [error, setError] = useState('')
  const done = number > paper.items.length

  const send = useCallback(
    async (n: number, blob: Blob) => {
      waiting.current.set(n, blob)
      setSending((k) => k + 1)
      try {
        await repository.answerMock(mock.id, n, blob)
        waiting.current.delete(n)
        setSent(true)
      } catch (err) {
        setError(explain(err, t, t('common.loadFailed')))
        setLost((list) => [...list, n])
      } finally {
        setSending((k) => k - 1)
      }
    },
    [mock.id, t],
  )

  const arrived = done && sending === 0 && lost.length === 0
  useEffect(() => {
    if (arrived && sent) onOver()
  }, [arrived, sent, onOver])

  const advance = () => {
    const section = sectionOf(paper, number)
    setIntro(section?.last === number)
    setNumber(number + 1)
    window.scrollTo(0, 0)
  }

  if (done) {
    if (lost.length > 0 && sending === 0) {
      return (
        <div className="card elev-sm stack gap-3" role="alert">
          <span>{error}</span>
          <span className="card-meta">{t('mock.lost', lost.length)}</span>
          <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setLost([])
                for (const [n, blob] of waiting.current) void send(n, blob)
              }}
            >
              {t('mock.sendAgain')}
            </button>
            {sent && (
              <button type="button" className="btn btn-secondary" onClick={onOver}>
                {t('mock.markWithout')}
              </button>
            )}
          </div>
        </div>
      )
    }
    if (arrived && !sent) {
      return (
        <div className="card elev-sm stack gap-3" role="status">
          <span>{t('mock.blankPaper')}</span>
          <Link to="/mocks" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
            {t('mock.back')}
          </Link>
        </div>
      )
    }
    return (
      <div className="card elev-sm" role="status">
        {t('mock.sending')}
      </div>
    )
  }

  const task = paper.items[number - 1].speaking
  const section = sectionOf(paper, number)
  if (!task || !section) return null

  return (
    <div className="stack gap-4 mock-running">
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">{t(`mock.kind.${section.kind}`)}</span>
        <h1 className="mock-question">
          {intro ? t('mock.questions', number, section.last) : t('mock.question', number, paper.items.length)}
        </h1>
      </div>
      {intro ? (
        <section className="card elev-sm stack gap-3">
          <p style={{ margin: 0 }}>{t(`speaking.how.${task.kind}`)}</p>
          {number === from && from > 1 && <span className="card-meta">{t('mock.resumed', number)}</span>}
          <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => setIntro(false)}>
              {t('speaking.start')}
            </button>
            {sent && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => window.confirm(t('mock.confirmHandIn')) && setNumber(paper.items.length + 1)}
              >
                {t('mock.handInEarly')}
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          <SpeakingRun
            key={number}
            task={task}
            onRecorded={(blob) => {
              void send(number, blob)
              advance()
            }}
          />
          <button type="button" className="btn btn-ghost" style={{ alignSelf: 'center' }} onClick={advance}>
            {t('mock.skip')}
          </button>
        </>
      )}
    </div>
  )
}

/** Handed in: waits for the recordings to be listened to, and has the test
 *  marked. It can be left and come back to. */
function Marking({ mock, onMarked }: { mock: Mock; onMarked: (mock: Mock) => void }) {
  const { t, locale } = useI18n()
  const [heard, setHeard] = useState<{ done: number; of: number } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let wanted = true
    let timer: number | undefined
    const look = async () => {
      try {
        let found = await repository.mockById(mock.id)
        if (!wanted) return
        const pending = found.answers.filter((a) => a.status === 'pending').length
        setHeard({ done: found.answers.length - pending, of: found.answers.length })
        if (found.status === 'open' && pending === 0) {
          try {
            found = await repository.markMock(mock.id, locale)
          } catch (err) {
            // Being marked already, from another tab: wait for those marks.
            if (!(err instanceof ApiError && err.code === 'mock.busy')) throw err
          }
          if (!wanted) return
        }
        if (found.status === 'marked') onMarked(found)
        else timer = window.setTimeout(() => void look(), POLL_MS)
      } catch (err) {
        if (wanted) setError(explain(err, t, t('common.loadFailed')))
      }
    }
    timer = window.setTimeout(() => void look(), 50)
    return () => {
      wanted = false
      window.clearTimeout(timer)
    }
    // Once per test and per retry, not again when the language changes: that
    // would have it marked twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mock.id, attempt])

  return error ? (
    <div className="card elev-sm stack gap-3" role="alert">
      <span>{error}</span>
      <span className="card-meta">{t('mock.kept')}</span>
      <button
        type="button"
        className="btn btn-primary"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => {
          setError('')
          setAttempt((n) => n + 1)
        }}
      >
        {t('speaking.markAgain')}
      </button>
    </div>
  ) : (
    <div className="card elev-sm stack gap-2" role="status" data-testid="mock-waiting">
      <span>{heard && heard.done < heard.of ? t('mock.hearing', heard.done, heard.of) : t('mock.marking')}</span>
      <span className="card-meta">{t('mock.kept')}</span>
    </div>
  )
}

function Marks({ mock, report }: { mock: Mock; report: NonNullable<Mock['report']> }) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const score = mock.score ?? 0

  const remove = async () => {
    if (!window.confirm(t('mock.confirmDelete'))) return
    try {
      await repository.deleteMock(mock.id)
      navigate('/mocks', { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    }
  }

  return (
    <>
      <div className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">{new Date(mock.createdAt).toLocaleDateString(locale)}</span>
        <h1 style={{ margin: 0 }}>{t('mock.paper', t(`mock.skill.${mock.skill}`), mock.test?.number ?? 0)}</h1>
      </div>

      <section className="card elev-sm writing-marks" aria-label={t('writing.score')} data-testid="mock-marks">
        <div className="writing-score" data-tone={scoreTone(score / 2)}>
          <span className="writing-score-number">≈ {score}</span>
          <span className="card-meta">/ 200</span>
          {report.level && <span className="tag tag-neutral">{t('writing.level', report.level)}</span>}
        </div>
        <div className="stack gap-2 writing-criteria">
          {byKind(report.items).map((k) => (
            <div key={k.kind} className="writing-criterion">
              <span className="card-meta">{t(`mock.kind.${k.kind}`)}</span>
              <span className="writing-bar" aria-hidden="true">
                <span style={{ width: `${(k.score / k.max) * 100}%` }} />
              </span>
              <strong>
                {k.score}/{k.max}
              </strong>
            </div>
          ))}
        </div>
      </section>
      <div className="card-meta">{t(mock.skill === 'speaking' ? 'mock.estimate.speaking' : 'mock.estimate.writing')}</div>

      {report.summary && (
        <section className="card elev-sm stack gap-3">
          <p style={{ margin: 0 }}>{report.summary}</p>
          <Points title={t('writing.strengths')} lines={report.strengths} />
          <Points title={t('writing.tips')} lines={report.tips} />
        </section>
      )}

      <section className="stack gap-2" aria-labelledby="mock-each">
        <h2 id="mock-each" className="card-kicker" style={{ margin: 0 }}>
          {t('mock.each')}
        </h2>
        {report.items.map((m) => (
          <Question key={m.number} mark={m} mock={mock} item={mock.test?.items[m.number - 1]} />
        ))}
        {report.items.some((m) => m.corrections.length > 0) && <div className="card-meta">{t('mock.inReview')}</div>}
      </section>

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
        <Link to="/mocks" className="btn btn-primary">
          {t('mock.another')}
        </Link>
        <button type="button" className="btn btn-ghost" onClick={() => void remove()}>
          <Icon name="trash" size={14} />
          {t('writing.delete')}
        </button>
      </div>
    </>
  )
}

function Points({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) return null
  return (
    <div className="stack gap-1">
      <span className="card-kicker">{title}</span>
      <ul className="roleplay-list">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

/** One question's marks, opened to show the task, the answer and the fixes. */
function Question({ mark, mock, item }: { mark: MockMark; mock: Mock; item?: MockItem }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const answer = mock.answers.find((a) => a.number === mark.number)
  const text = mock.texts[mark.number]
  return (
    <details className="card elev-sm mock-item" data-testid={`mock-q${mark.number}`} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>
          <strong>{mark.number}.</strong> {t(`mock.kind.${mark.kind}`)}
        </span>
        <strong>{mark.missing === 'failed' ? '–' : `${mark.score}/${mark.max}`}</strong>
      </summary>
      {open && (
        <div className="stack gap-3" style={{ marginTop: 'var(--space-3)' }}>
          {item?.speaking && <SpeakingCard task={item.speaking} />}
          {item?.writing && <WritingCard task={item.writing} />}
          {mark.missing && <span className="card-meta">{t(`mock.missing.${mark.missing}`)}</span>}
          {answer && <Recording id={answer.id} />}
          {(text || (answer?.transcript && mark.kind !== 'read')) && (
            <div className="stack gap-1">
              <span className="card-kicker">{t(text ? 'writing.yourText' : 'speaking.heard')}</span>
              <div className="writing-email" lang="en">
                {text || answer?.transcript}
              </div>
            </div>
          )}
          {answer?.words && mark.kind === 'read' && (
            <>
              <p className="speaking-text" lang="en">
                {answer.words.line.map((w, i) => (
                  <span key={i}>
                    {i > 0 && ' '}
                    {w.heard ? w.text : <mark className="speaking-missed">{w.text}</mark>}
                  </span>
                ))}
              </p>
              <span className="card-meta">{t('mock.readNote')}</span>
            </>
          )}
          {mark.comment && <p style={{ margin: 0 }}>{mark.comment}</p>}
          {mark.corrections.map((c, i) => (
            <div key={i} className="roleplay-better">
              <del className="card-meta" lang="en">
                {c.original}
              </del>
              <div>
                <strong lang="en">{c.corrected}</strong>
              </div>
              {c.why && <div className="card-meta">{c.why}</div>}
            </div>
          ))}
          {mark.better && (
            <div className="stack gap-1">
              <span className="card-kicker">{t('writing.improved')}</span>
              <div className="writing-email" lang="en">
                {mark.better}
              </div>
            </div>
          )}
        </div>
      )}
    </details>
  )
}

function Recording({ id }: { id: string }) {
  const t = useT()
  const audio = useRemote(id, (key) => repository.speakingAudio(key))
  return audio.state === 'ready' && audio.value ? <audio controls src={audio.value} aria-label={t('speaking.recording')} style={{ maxWidth: '100%' }} /> : null
}
