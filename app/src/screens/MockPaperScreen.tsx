import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useT } from '../i18n'
import { Loading } from '../components/LoadState'
import { MocksBack } from '../components/MocksBack'
import { WritingCard } from '../components/WritingCard'
import { explain } from '../lib/errors'
import { catchUp, loadRun, nextSection, runOver, saveRun, startRun, type WritingRun } from '../lib/mock'
import { useRemote } from '../lib/remote'
import { clock } from '../lib/speaking'
import { wordCount } from '../lib/writing'
import { repository, type MockPaper } from '../repository'

/** One mock test before it starts, and a writing one while it is written. A
 *  speaking test goes on at /mocks/:id, where its recordings are kept. */
export function MockPaperScreen() {
  const t = useT()
  const { paper: id = '' } = useParams()
  const remote = useRemote('', () => repository.mocks())
  const paper = remote.state === 'ready' ? remote.value.papers.find((p) => p.id === id) : undefined
  return (
    <div className="stack gap-6">
      <MocksBack />
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : paper ? (
        <Paper key={paper.id} paper={paper} />
      ) : (
        <div className="card-meta">{t('error.speakingTask')}</div>
      )}
    </div>
  )
}

function Paper({ paper }: { paper: MockPaper }) {
  const t = useT()
  const navigate = useNavigate()
  const writing = paper.skill === 'writing'
  const [run, setRun] = useState<WritingRun | null>(() => {
    const kept = writing ? loadRun(paper.id) : null
    return kept && catchUp(paper, kept, Date.now())
  })
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (writing) saveRun(paper.id, run)
  }, [writing, paper.id, run])

  if (run) return <Write paper={paper} run={run} onRun={setRun} />

  const start = async () => {
    if (writing) {
      setRun(startRun(paper, Date.now()))
      return
    }
    setStarting(true)
    setError('')
    try {
      navigate(`/mocks/${(await repository.createMock(paper.id)).id}`, { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
      setStarting(false)
    }
  }

  return (
    <div className="stack gap-4">
      <div className="stack" style={{ gap: 4 }}>
        <h1 style={{ margin: 0 }}>{t('mock.paper', t(`mock.skill.${paper.skill}`), paper.number)}</h1>
        <div className="card-meta">{t('mock.size', paper.items.length, paper.minutes)}</div>
      </div>
      <section className="card elev-sm stack gap-3" data-testid="mock-intro">
        <ul className="roleplay-list">
          {paper.sections.map((s) => (
            <li key={s.first}>
              <strong>{t('mock.questions', s.first, s.last)}</strong>: {t(`mock.kind.${s.kind}`)}
              {s.seconds > 0 && ` · ${t('tests.minutes', s.seconds / 60)}`}
            </li>
          ))}
        </ul>
        <p style={{ margin: 0 }}>{t(writing ? 'mock.rules.writing' : 'mock.rules.speaking')}</p>
        <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={starting} onClick={() => void start()}>
          {t('mock.start')}
        </button>
      </section>
      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

/** A writing test under way: one section at a time, each with its own clock,
 *  then handed in. */
function Write({ paper, run, onRun }: { paper: MockPaper; run: WritingRun; onRun: (run: WritingRun | null) => void }) {
  const t = useT()
  const section = paper.sections[run.section]
  const [number, setNumber] = useState(section?.first ?? 0)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (runOver(paper, run)) return
    const timer = window.setInterval(() => {
      const at = Date.now()
      setNow(at)
      const caught = catchUp(paper, run, at)
      if (caught !== run) onRun(caught)
    }, 500)
    return () => window.clearInterval(timer)
  }, [paper, run, onRun])

  if (!section) return <HandIn paper={paper} run={run} onRun={onRun} />

  // The clock may have moved the section on under the question open.
  const open = Math.min(section.last, Math.max(section.first, number))
  const task = paper.items[open - 1].writing
  if (!task) return null
  const text = run.texts[open] ?? ''
  const last = run.section === paper.sections.length - 1

  const next = () => {
    if (window.confirm(t(last ? 'mock.confirmHandIn' : 'mock.confirmNext'))) onRun(nextSection(paper, run, Date.now()))
  }

  return (
    <div className="stack gap-4 mock-running">
      <div className="row between gap-3 mock-bar">
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <span className="card-kicker">{t(`mock.kind.${section.kind}`)}</span>
          <h1 className="mock-question">{t('mock.question', open, paper.items.length)}</h1>
        </div>
        <span className="mock-clock" role="timer">
          {clock((run.endsAt - now) / 1000)}
        </span>
      </div>

      {section.last > section.first && (
        <div className="row gap-2" role="group" aria-label={t('mock.pick')} style={{ flexWrap: 'wrap' }}>
          {paper.items.slice(section.first - 1, section.last).map((it) => (
            <button
              key={it.number}
              type="button"
              className="mock-pick"
              aria-label={t('mock.question', it.number, paper.items.length)}
              aria-current={it.number === open ? 'step' : undefined}
              data-done={!!run.texts[it.number]?.trim()}
              onClick={() => setNumber(it.number)}
            >
              {it.number}
            </button>
          ))}
        </div>
      )}

      <WritingCard task={task} />

      <label className="stack" style={{ gap: 4 }}>
        <span className="card-kicker">{t('writing.yourText')}</span>
        <textarea
          key={open}
          className={task.kind === 'sentence' ? 'input' : 'input writing-box'}
          lang="en"
          spellCheck={false}
          rows={task.kind === 'sentence' ? 3 : 12}
          maxLength={4000}
          placeholder={t('writing.placeholder')}
          value={text}
          onChange={(e) => onRun({ ...run, texts: { ...run.texts, [open]: e.target.value } })}
        />
      </label>
      <div className="row between gap-2" style={{ flexWrap: 'wrap' }}>
        <span className="card-meta" data-testid="word-count">
          {t('writing.count', wordCount(text))}
          {task.kind === 'opinion' && ` · ${t('mock.essay', task.minWords)}`}
        </span>
        <div className="row gap-2" style={{ flexWrap: 'wrap' }}>
          {open < section.last && (
            <button type="button" className="btn btn-primary" onClick={() => setNumber(open + 1)}>
              {t('speaking.next')}
            </button>
          )}
          <button type="button" className={open < section.last ? 'btn btn-secondary' : 'btn btn-primary'} onClick={next}>
            {t(last ? 'mock.handIn' : 'mock.nextPart')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The end of a writing test: sends the texts, and keeps them on this device
 *  until they have arrived. */
function HandIn({ paper, run, onRun }: { paper: MockPaper; run: WritingRun; onRun: (run: WritingRun | null) => void }) {
  const t = useT()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const blank = !Object.values(run.texts).some((text) => text.trim())

  useEffect(() => {
    if (blank) return
    let wanted = true
    // Held back a moment, so a mount thrown away at once sends nothing.
    const timer = window.setTimeout(() => {
      repository.createMock(paper.id, run.texts).then(
        (saved) => {
          saveRun(paper.id, null)
          if (wanted) navigate(`/mocks/${saved.id}`, { replace: true })
        },
        (err: unknown) => wanted && setError(explain(err, t, t('common.loadFailed'))),
      )
    }, 50)
    return () => {
      wanted = false
      window.clearTimeout(timer)
    }
    // Sent once per attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, blank])

  if (blank) {
    return (
      <div className="card elev-sm stack gap-3" role="status">
        <span>{t('mock.blankPaper')}</span>
        <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => onRun(null)}>
          {t('mock.startOver')}
        </button>
      </div>
    )
  }
  return error ? (
    <div className="card elev-sm stack gap-3" role="alert">
      <span>{error}</span>
      <span className="card-meta">{t('mock.keptHere')}</span>
      <button
        type="button"
        className="btn btn-primary"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => {
          setError('')
          setAttempt((n) => n + 1)
        }}
      >
        {t('mock.sendAgain')}
      </button>
    </div>
  ) : (
    <div className="card elev-sm" role="status">
      {t('mock.sending')}
    </div>
  )
}
