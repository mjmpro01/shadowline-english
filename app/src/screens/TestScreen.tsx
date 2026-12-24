import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useT, type Translate } from '../i18n'
import { Icon } from '../components/Icon'
import { KnightNote } from '../components/Art'
import { Loading } from '../components/LoadState'
import {
  LISTENS,
  SECTIONS,
  answered,
  clearProgress,
  clock,
  loadProgress,
  newAttemptKey,
  saveProgress,
  secondsLeft,
  spokenOf,
  verdictOf,
  type Progress,
} from '../lib/bankTest'
import { explain } from '../lib/errors'
import { canListen, useListener } from '../lib/listen'
import { useRemote } from '../lib/remote'
import { canSpeak, speak, stopSpeaking } from '../lib/speak'
import '../styles/path.css'
import { repository, type BankItem, type BankQuestion, type BankResult, type BankTest } from '../repository'

/** A full test of the question bank, at /tests/:id. */
export function TestScreen() {
  const t = useT()
  const { id = '' } = useParams()
  const remote = useRemote(id, (key) => repository.bankTest(key))
  return (
    <div className="stack gap-4" data-testid="test">
      <Link to="/tests" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
        <Icon name="chevron-left" size={16} />
        {t('tests.back')}
      </Link>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">{remote.message}</div>
      ) : (
        <Exam key={remote.value.id} test={remote.value} t={t} />
      )}
    </div>
  )
}

/** Looking back over a test already taken, at /tests/attempts/:id. */
export function TestAttemptScreen() {
  const t = useT()
  const { id = '' } = useParams()
  const remote = useRemote(id, (key) => repository.bankAttempt(Number(key)))
  const list = useRemote('tests', () => repository.bankTests())
  const pass = list.state === 'ready' ? list.value.pass : 70
  return (
    <div className="stack gap-4">
      <Link to="/tests" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
        <Icon name="chevron-left" size={16} />
        {t('tests.back')}
      </Link>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">{remote.message}</div>
      ) : (
        <Result result={remote.value} pass={pass} t={t} />
      )}
    </div>
  )
}

function Exam({ test, t }: { test: BankTest; t: Translate }) {
  const [progress, setProgress] = useState<Progress | null>(() => loadProgress(test.id))
  const [result, setResult] = useState<BankResult | null>(null)
  const [pass, setPass] = useState(70)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const top = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (progress && !result) saveProgress(test.id, progress)
  }, [progress, result, test.id])

  useEffect(() => {
    if (!progress || result) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [progress, result])

  const submit = useCallback(async () => {
    if (!progress || sending) return
    setSending(true)
    setError('')
    stopSpeaking()
    try {
      const [done, list] = await Promise.all([
        repository.finishBankTest(test.id, {
          attemptKey: progress.attemptKey,
          startedAt: new Date(progress.startedAt).toISOString(),
          answers: progress.answers,
          spoken: progress.spoken,
        }),
        repository.bankTests().catch(() => null),
      ])
      if (list) setPass(list.pass)
      clearProgress(test.id)
      setResult(done)
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setSending(false)
    }
  }, [progress, sending, t, test.id])

  const left = progress ? secondsLeft(progress.startedAt, test.minutes, now) : test.minutes * 60
  // Time is up: the test is handed in as it stands.
  useEffect(() => {
    if (progress && !result && !sending && left === 0) void submit()
  }, [left, progress, result, sending, submit])

  if (result) return <Result result={result} pass={pass} t={t} />

  if (!progress) {
    return (
      <section className="card elev-sm stack gap-3" data-testid="test-intro">
        <h1 style={{ margin: 0 }}>{test.title}</h1>
        <KnightNote mood="search">
          <strong>{t('tests.introTitle', test.minutes)}</strong>
          <span className="card-meta">{t('tests.introBody')}</span>
        </KnightNote>
        <ol className="test-intro-sections">
          <li>{t('tests.section.gv')} — {t('tests.count', test.gv.length)}</li>
          <li>{t('tests.section.reading')} — {t('tests.count', test.reading.questions.length)}</li>
          <li>{t('tests.section.listening')} — {t('tests.count', test.listening.questions.length)}</li>
          <li>{t('tests.section.speaking')} — {t('tests.count', test.speaking.length)}</li>
        </ol>
        <button
          type="button"
          className="btn btn-primary"
          style={{ alignSelf: 'flex-start' }}
          onClick={() =>
            setProgress({ attemptKey: newAttemptKey(), startedAt: Date.now(), answers: {}, spoken: {}, section: 0, listens: 0 })
          }
        >
          <Icon name="play" size={16} />
          {t('tests.start')}
        </button>
      </section>
    )
  }

  const choose = (id: string, option: number) =>
    setProgress((p) => p && { ...p, answers: { ...p.answers, [id]: option } })
  const go = (section: number) => {
    stopSpeaking()
    setProgress((p) => p && { ...p, section })
    top.current?.scrollIntoView({ block: 'start' })
  }
  const count = answered(test, progress.answers)
  const section = SECTIONS[progress.section]
  const last = progress.section === SECTIONS.length - 1

  return (
    <div className="stack gap-4" ref={top}>
      <header className="test-bar card elev-sm">
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <strong>{test.title}</strong>
          <span className="card-meta" data-testid="test-answered">
            {t('tests.answered', count.done, count.total)}
          </span>
        </div>
        <span className="test-clock mono" data-low={left < 120 || undefined} role="timer" aria-label={t('tests.timeLeft')}>
          {clock(left)}
        </span>
      </header>

      <nav className="board-tabs test-tabs" role="tablist" aria-label={t('tests.sectionsLabel')}>
        {SECTIONS.map((name, i) => (
          <button
            key={name}
            type="button"
            className="board-tab"
            role="tab"
            aria-selected={progress.section === i}
            onClick={() => go(i)}
          >
            {i + 1}. {t(`tests.section.${name}`)}
          </button>
        ))}
      </nav>

      <section className="stack gap-3" data-testid={`test-section-${section}`}>
        {section === 'gv' &&
          test.gv.map((q, i) => (
            <Choice
              key={q.id}
              n={i + 1}
              id={q.id}
              q={q.stem}
              gap
              options={q.options}
              chosen={progress.answers[q.id]}
              onChoose={choose}
            />
          ))}
        {section === 'reading' && (
          <div className="test-reading">
            <article className="card elev-sm test-passage">
              <h2 style={{ margin: 0 }}>{test.reading.title}</h2>
              <p className="test-passage-text">{test.reading.text}</p>
            </article>
            <div className="stack gap-3">
              {test.reading.questions.map((q, i) => (
                <Question key={q.id} n={i + 1} q={q} chosen={progress.answers[q.id]} onChoose={choose} t={t} />
              ))}
            </div>
          </div>
        )}
        {section === 'listening' && (
          <>
            <Listening
              test={test}
              listens={progress.listens}
              onListen={() => setProgress((p) => p && { ...p, listens: p.listens + 1 })}
              t={t}
            />
            {test.listening.questions.map((q, i) => (
              <Question key={q.id} n={i + 1} q={q} chosen={progress.answers[q.id]} onChoose={choose} t={t} />
            ))}
          </>
        )}
        {section === 'speaking' && (
          <Speaking
            test={test}
            spoken={progress.spoken}
            onSpoken={(id, got) => setProgress((p) => p && { ...p, spoken: { ...p.spoken, [id]: got } })}
            t={t}
          />
        )}
      </section>

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      <div className="row gap-2 wrap">
        {progress.section > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => go(progress.section - 1)}>
            <Icon name="chevron-left" size={16} />
            {t('tests.previous')}
          </button>
        )}
        {!last && (
          <button type="button" className="btn btn-secondary" onClick={() => go(progress.section + 1)}>
            {t('tests.next')}
            <Icon name="chevron-right" size={16} />
          </button>
        )}
        <button
          type="button"
          className={last ? 'btn btn-primary' : 'btn btn-ghost'}
          disabled={sending}
          onClick={() => {
            if (count.done < count.total && !window.confirm(t('tests.confirmUnanswered', count.total - count.done))) return
            void submit()
          }}
        >
          <Icon name="check-circle" size={16} />
          {sending ? t('tests.sending') : t('tests.finish')}
        </button>
      </div>
    </div>
  )
}

/** A question with its options, the chosen one pressed. */
function Choice({
  n,
  id,
  q,
  gap,
  options,
  chosen,
  onChoose,
}: {
  n: number
  id: string
  q: string
  gap?: boolean
  options: string[]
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
          <button
            key={option}
            type="button"
            className="test-option"
            aria-pressed={chosen === i}
            onClick={() => onChoose(id, i)}
          >
            <span className="test-letter">{String.fromCharCode(65 + i)}</span>
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

function Question({
  n,
  q,
  chosen,
  onChoose,
  t,
}: {
  n: number
  q: BankQuestion
  chosen: number | undefined
  onChoose: (id: string, option: number) => void
  t: Translate
}) {
  const options = q.kind === 'tf' ? q.options.map((o) => tfLabel(o, t)) : q.options
  return <Choice n={n} id={q.id} q={q.q} options={options} chosen={chosen} onChoose={onChoose} />
}

/** True / False / Not given, in the learner's language. */
function tfLabel(option: string, t: Translate): string {
  switch (option) {
    case 'True':
      return t('tests.tf.True')
    case 'False':
      return t('tests.tf.False')
    case 'Not given':
      return t('tests.tf.Notgiven')
  }
  return option
}

/** A sentence with its gap drawn as a gap. */
function Gapped({ stem, fill }: { stem: string; fill?: string }) {
  const [before, after = ''] = stem.split('___')
  return (
    <>
      {before}
      <span className="test-gap">{fill ?? '\u00a0'}</span>
      {after}
    </>
  )
}

/** The recording, played at most twice; read in the browser's voices while
 *  its audio is still being made. */
function Listening({ test, listens, onListen, t }: { test: BankTest; listens: number; onListen: () => void; t: Translate }) {
  const [url, setUrl] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const clipId = test.listening.clipId
  const lines = test.listening.lines ?? []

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

  const play = () => {
    if (listens >= LISTENS || playing) return
    onListen()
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
      speak(lines[i].text, { voice: lines[i].speaker === 'A' ? 0 : 1, onEnd: () => step(i + 1) })
    }
    step(0)
  }

  const can = !!url || (lines.length > 0 && canSpeak())
  return (
    <div className="card elev-sm stack gap-2 test-listen" data-testid="test-listen">
      <strong>{test.listening.title}</strong>
      {url && <audio ref={audio} src={url} preload="auto" onEnded={() => setPlaying(false)} />}
      <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
        <button type="button" className="btn btn-primary" disabled={!can || listens >= LISTENS || playing} onClick={play}>
          <Icon name="volume" size={16} />
          {playing ? t('tests.playing') : t('tests.play')}
        </button>
        <span className="card-meta" data-testid="test-listens">
          {t('tests.listensLeft', Math.max(0, LISTENS - listens))}
        </span>
      </div>
      {!can && <span className="card-meta">{t('tests.noAudio')}</span>}
    </div>
  )
}

/** Each speaking item: said aloud, and how much of it was heard. */
function Speaking({
  test,
  spoken,
  onSpoken,
  t,
}: {
  test: BankTest
  spoken: Progress['spoken']
  onSpoken: (id: string, got: { heard: number; total: number }) => void
  t: Translate
}) {
  const listener = useListener()
  const [active, setActive] = useState<string | null>(null)
  const listens = canListen() && listener.failed === null

  const say = async (item: BankTest['speaking'][number]) => {
    setActive(item.id)
    const said = await listener.listen()
    setActive(null)
    if (said.trim() !== '') onSpoken(item.id, spokenOf(item, said))
  }

  return (
    <div className="stack gap-3">
      {!listens && (
        <div className="card-meta" role="note" data-testid="test-no-mic">
          {t('tests.noMic')}
        </div>
      )}
      {test.speaking.map((item, i) => {
        const got = spoken[item.id]
        return (
          <div key={item.id} className="card elev-sm stack gap-2" data-testid={`sp-${item.id}`}>
            <span className="card-kicker">{item.mode === 'read' ? t('tests.readAloud') : t('tests.answerAloud')}</span>
            <p className="test-stem">
              <span className="test-n">{i + 1}.</span> {item.text}
            </p>
            <span className="card-meta">{item.vi}</span>
            {listens && (
              <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
                {active === item.id && listener.listening ? (
                  <button type="button" className="btn btn-secondary" onClick={listener.stop}>
                    <Icon name="square" size={14} />
                    {t('tests.stopSpeaking')}
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary" disabled={active !== null} onClick={() => void say(item)}>
                    <Icon name="mic" size={14} />
                    {got ? t('tests.sayAgain') : t('tests.say')}
                  </button>
                )}
                {active === item.id && listener.listening && <span className="card-meta">{listener.said}</span>}
                {got && <span className="card-meta">{t('tests.heard', got.heard, got.total)}</span>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** A marked test: the total, each section, what to go over, every answer. */
function Result({ result, pass, t }: { result: BankResult; pass: number; t: Translate }) {
  const verdict = verdictOf(result.marked.total, pass)
  const answers = result.sheet.answers
  const weak = Object.entries(result.marked.tags)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  const gv = result.items.filter((it) => it.type === 'gv')
  const passages = result.items.filter((it) => it.type === 'reading' || it.type === 'listening')
  const speaking = result.items.filter((it) => it.type === 'speaking')

  return (
    <div className="stack gap-4" data-testid="test-result">
      <section className="card elev-sm stack gap-3">
        <KnightNote mood={verdict === 'pass' ? 'done' : 'search'}>
          <strong className="test-total" data-testid="test-total">
            {result.marked.total}/100
          </strong>
          <span>{t(`tests.verdict.${verdict}`, result.level)}</span>
        </KnightNote>
        <ul className="test-sections">
          {result.marked.sections.map((s) => (
            <li key={s.name} data-testid={`result-${s.name}`}>
              <span className="row between gap-2">
                <span>{t(`tests.section.${s.name}`)}</span>
                <span className="mono">{s.counted ? `${s.percent}%` : t('tests.notCounted')}</span>
              </span>
              <span className="progress-track" aria-hidden="true">
                <span className="progress-fill" style={{ width: `${s.counted ? s.percent : 0}%`, display: 'block' }} />
              </span>
            </li>
          ))}
        </ul>
        {weak.length > 0 && (
          <div className="stack" style={{ gap: 4 }}>
            <strong>{t('tests.goOver')}</strong>
            <span className="card-meta">
              {weak.map(([tag, n]) => t('tests.weakTag', tag.replace(/-/g, ' '), n)).join(' · ')}
            </span>
          </div>
        )}
        <div className="row gap-2 wrap">
          {result.marked.wrong.length > 0 && (
            <Link className="btn btn-primary" to="/review">
              {t('tests.toReview', result.marked.wrong.length)}
            </Link>
          )}
          <Link className="btn btn-secondary" to="/tests">
            {t('tests.back')}
          </Link>
        </div>
      </section>

      <section className="stack gap-2" aria-labelledby="test-answers">
        <h2 id="test-answers" style={{ margin: 0 }}>
          {t('tests.answers')}
        </h2>
        {gv.map((it, i) => (
          <Answer
            key={it.id}
            n={i + 1}
            stem={it.stem ?? ''}
            gap
            options={it.options ?? []}
            right={it.answer}
            chosen={answers[it.id]}
            explain={it.explain ?? ''}
            t={t}
          />
        ))}
        {passages.map((it) => (
          <div key={it.id} className="stack gap-2">
            <h3 style={{ margin: '8px 0 0' }}>
              {t(`tests.section.${it.type === 'reading' ? 'reading' : 'listening'}`)}: {it.title}
            </h3>
            {it.type === 'listening' && (
              <details className="card elev-sm">
                <summary>{t('tests.script')}</summary>
                {(it.lines ?? []).map((l, k) => (
                  <p key={k} style={{ margin: '4px 0' }}>
                    <strong>{l.name}:</strong> {l.text}
                  </p>
                ))}
              </details>
            )}
            {(it.questions ?? []).map((q, k) => (
              <Answer
                key={q.id}
                n={k + 1}
                stem={q.q}
                options={q.kind === 'tf' ? q.options.map((o) => tfLabel(o, t)) : q.options}
                right={q.answer}
                chosen={answers[q.id]}
                explain={q.explain}
                t={t}
              />
            ))}
          </div>
        ))}
        {speaking.length > 0 && <h3 style={{ margin: '8px 0 0' }}>{t('tests.section.speaking')}</h3>}
        {speaking.map((it: BankItem) => {
          const got = result.sheet.spoken[it.id]
          return (
            <div key={it.id} className="card elev-sm stack gap-1">
              <span>{it.text}</span>
              {it.model && <span className="card-meta">{t('tests.model', it.model)}</span>}
              <span className="card-meta">{got ? t('tests.heard', got.heard, got.total) : t('tests.notSaid')}</span>
            </div>
          )
        })}
      </section>
    </div>
  )
}

function Answer({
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
