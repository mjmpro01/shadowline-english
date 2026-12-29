import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Translate } from '../i18n'
import { Icon } from '../components/Icon'
import { KnightNote } from '../components/Art'
import { Answer, Choice, Recording } from '../components/TestParts'
import { clearProgress, clock, loadProgress, newAttemptKey, saveProgress, secondsLeft, type Progress } from '../lib/bankTest'
import { explain } from '../lib/errors'
import { stopSpeaking } from '../lib/speak'
import { answerIds, gapsOf, halfMinutes, halfParts, playsLeft, toeicAnswered, toeicPhoto } from '../lib/toeic'
import {
  repository,
  type BankItem,
  type BankPassage,
  type BankResult,
  type BankTest,
  type BankToeicItem,
  type ToeicHalf,
} from '../repository'

/** A TOEIC test: the seven parts, heard once each as in the real test (or
 *  replayed, in practice), handed in by the learner or by the clock. A full
 *  test can be taken whole, or only its Listening or its Reading half. */
export function ToeicExam({ test, t }: { test: BankTest; t: Translate }) {
  const parts = test.parts ?? []
  const full = test.form === 'full'
  const [progress, setProgress] = useState<Progress | null>(() => loadProgress(test.id))
  const [practice, setPractice] = useState(false)
  const [half, setHalf] = useState<ToeicHalf | ''>('')
  const [result, setResult] = useState<BankResult | null>(null)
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
      const done = await repository.finishBankTest(test.id, {
        attemptKey: progress.attemptKey,
        startedAt: new Date(progress.startedAt).toISOString(),
        answers: progress.answers,
        spoken: {},
        ...(progress.half ? { half: progress.half } : {}),
      })
      clearProgress(test.id)
      setResult(done)
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setSending(false)
    }
  }, [progress, sending, t, test.id])

  const left = progress ? secondsLeft(progress.startedAt, halfMinutes(test, progress.half), now) : test.minutes * 60
  useEffect(() => {
    if (progress && !result && !sending && left === 0) void submit()
  }, [left, progress, result, sending, submit])

  if (result) return <ToeicResult result={result} t={t} />

  if (!progress) {
    const chosen = half || undefined
    const questions = halfParts(parts, chosen).flatMap(answerIds).length
    return (
      <section className="card elev-sm stack gap-3" data-testid="test-intro">
        <h1 style={{ margin: 0 }}>{test.title}</h1>
        <KnightNote mood="search">
          <strong>{t('toeic.introTitle', halfMinutes(test, chosen), questions)}</strong>
          <span className="card-meta">{t('toeic.introBody')}</span>
        </KnightNote>
        {full && (
          <fieldset className="stack gap-2 toeic-half-choice" data-testid="toeic-half">
            <legend className="card-kicker">{t('toeic.halfLabel')}</legend>
            {(['', 'listening', 'reading'] as const).map((h) => (
              <label key={h || 'whole'} className="row gap-2" style={{ alignItems: 'center' }}>
                <input
                  type="radio"
                  name="toeic-half"
                  value={h || 'whole'}
                  checked={half === h}
                  onChange={() => setHalf(h)}
                />
                <span>
                  {h === ''
                    ? t('toeic.half.whole', test.minutes)
                    : t(`toeic.half.${h}`, halfMinutes(test, h))}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <ol className="test-intro-sections">
          {halfParts(parts, chosen).map((p) => (
            <li key={p.part}>
              {t('toeic.partName', p.part)} · {t(`toeic.part.${p.part}` as 'toeic.part.1')}
            </li>
          ))}
        </ol>
        {chosen !== 'reading' && (
          <label className="row gap-2" style={{ alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={practice}
              onChange={(e) => setPractice(e.target.checked)}
              data-testid="toeic-practice"
            />
            <span>{t('toeic.practice')}</span>
          </label>
        )}
        <button
          type="button"
          className="btn btn-primary"
          style={{ alignSelf: 'flex-start' }}
          onClick={() =>
            setProgress({
              attemptKey: newAttemptKey(),
              startedAt: Date.now(),
              answers: {},
              spoken: {},
              section: 0,
              listens: 0,
              heard: {},
              practice: practice && chosen !== 'reading',
              ...(chosen ? { half: chosen } : {}),
            })
          }
        >
          <Icon name="play" size={16} />
          {t('tests.start')}
        </button>
      </section>
    )
  }

  const choose = (id: string, option: number) => setProgress((p) => p && { ...p, answers: { ...p.answers, [id]: option } })
  const played = (id: string) => setProgress((p) => p && { ...p, heard: { ...p.heard, [id]: (p.heard?.[id] ?? 0) + 1 } })
  const go = (section: number) => {
    stopSpeaking()
    setProgress((p) => p && { ...p, section })
    top.current?.scrollIntoView({ block: 'start' })
  }
  const asked = halfParts(parts, progress.half)
  const count = toeicAnswered(test, progress.answers, progress.half)
  const part = asked[progress.section] ?? asked[0]
  const last = progress.section === asked.length - 1
  const left1 = (id: string) => playsLeft(progress.heard?.[id], !!progress.practice)

  return (
    <div className="stack gap-4" ref={top}>
      <header className="test-bar card elev-sm">
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <strong>
            {test.title}
            {progress.half && ` · ${t(progress.half === 'listening' ? 'toeic.listening' : 'toeic.reading')}`}
          </strong>
          <span className="card-meta" data-testid="test-answered">
            {t('tests.answered', count.done, count.total)}
          </span>
        </div>
        <span className="test-clock mono" data-low={left < 120 || undefined} role="timer" aria-label={t('tests.timeLeft')}>
          {clock(left)}
        </span>
      </header>

      <nav className="board-tabs test-tabs" role="tablist" aria-label={t('tests.sectionsLabel')}>
        {asked.map((p, i) => (
          <button
            key={p.part}
            type="button"
            className="board-tab"
            role="tab"
            aria-selected={progress.section === i}
            title={t(`toeic.part.${p.part}` as 'toeic.part.1')}
            onClick={() => go(i)}
          >
            {t('toeic.partName', p.part)}
          </button>
        ))}
      </nav>

      <section className="stack gap-3" data-testid={`test-section-p${part.part}`}>
        <div className="stack" style={{ gap: 2 }}>
          <span className="card-kicker">{part.listening ? t('toeic.listening') : t('toeic.reading')}</span>
          <h2 style={{ margin: 0 }}>
            {t('toeic.partName', part.part)} · {t(`toeic.part.${part.part}` as 'toeic.part.1')}
          </h2>
          <span className="card-meta">{t(`toeic.how.${part.part}` as 'toeic.how.1')}</span>
        </div>
        {part.items.map((it, i) => (
          <ToeicItem
            key={it.id}
            item={it}
            n={i + 1}
            answers={progress.answers}
            onChoose={choose}
            left={left1(it.id)}
            onPlay={() => played(it.id)}
            t={t}
          />
        ))}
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

/** A part 1 photo, or the scene in words until the photo is there. */
function Photo({ image, scene, t }: { image?: string; scene?: string; t: Translate }) {
  const [missing, setMissing] = useState(!image)
  if (missing) {
    return (
      <div className="toeic-scene" data-testid="toeic-scene">
        <Icon name="eye" size={20} />
        <span>
          <span className="card-kicker">{t('toeic.scene')}</span>
          <br />
          {scene}
        </span>
      </div>
    )
  }
  return <img className="toeic-photo" src={toeicPhoto(image ?? '')} alt={scene ?? ''} onError={() => setMissing(true)} />
}

/** One text of a part 7 set: its number, kind and title, then the text. */
function PassageCard({ passage, n }: { passage: BankPassage; n: number }) {
  return (
    <article className="card elev-sm test-passage">
      <span className="card-kicker">
        {n}. {passage.kind}
      </span>
      <h3 style={{ margin: 0 }}>{passage.title}</h3>
      <p className="test-passage-text">{passage.text}</p>
    </article>
  )
}

/** Part 6's text, its gaps numbered. */
function GappedText({ text }: { text: string }) {
  return (
    <p className="test-passage-text">
      {gapsOf(text).map((piece, i) =>
        typeof piece === 'number' ? (
          <span key={i} className="test-gap">
            [{piece}]
          </span>
        ) : (
          piece
        ),
      )}
    </p>
  )
}

/** One item as it is asked, in a test or in practice. */
export function ToeicItem({
  item,
  n,
  answers,
  onChoose,
  left,
  onPlay,
  t,
}: {
  item: BankToeicItem
  n: number
  answers: Record<string, number>
  onChoose: (id: string, option: number) => void
  left: number | null
  onPlay: () => void
  t: Translate
}) {
  const questions = (item.questions ?? []).map((q, k) => (
    <Choice
      key={q.id}
      n={k + 1}
      id={q.id}
      q={item.type === 'p6' ? t('toeic.gap', q.q) : q.q}
      options={q.options}
      chosen={answers[q.id]}
      onChoose={onChoose}
    />
  ))
  const recording = (
    <Recording title={item.title} clipId={item.clipId} lines={item.lines ?? []} left={left} onPlay={onPlay} t={t} />
  )
  switch (item.type) {
    case 'p1':
    case 'p2':
      return (
        <div className="card elev-sm stack gap-2" data-testid={`toeic-${item.id}`}>
          {item.type === 'p1' && <Photo image={item.image} scene={item.scene} t={t} />}
          {recording}
          <Choice
            n={n}
            id={item.id}
            q={item.type === 'p1' ? t('toeic.pickStatement') : t('toeic.pickReply')}
            options={item.options ?? []}
            heard
            chosen={answers[item.id]}
            onChoose={onChoose}
          />
        </div>
      )
    case 'listening':
      return (
        <div className="stack gap-2" data-testid={`toeic-${item.id}`}>
          {recording}
          {questions}
        </div>
      )
    case 'gv':
      return (
        <Choice
          n={n}
          id={item.id}
          q={item.stem ?? ''}
          gap
          options={item.options ?? []}
          chosen={answers[item.id]}
          onChoose={onChoose}
        />
      )
    default:
      if (item.texts && item.texts.length > 0) {
        return (
          <div className="test-reading" data-testid={`toeic-${item.id}`}>
            <div className="stack gap-2 toeic-passages" data-testid="toeic-passages">
              <span className="card-kicker">
                {item.title} · {t('toeic.passages', item.texts.length)}
              </span>
              {item.texts.map((text, k) => (
                <PassageCard key={k} passage={text} n={k + 1} />
              ))}
            </div>
            <div className="stack gap-3">{questions}</div>
          </div>
        )
      }
      return (
        <div className="test-reading" data-testid={`toeic-${item.id}`}>
          <article className="card elev-sm test-passage">
            <h3 style={{ margin: 0 }}>{item.title}</h3>
            {item.type === 'p6' ? <GappedText text={item.text ?? ''} /> : <p className="test-passage-text">{item.text}</p>}
          </article>
          <div className="stack gap-3">{questions}</div>
        </div>
      )
  }
}

/** A marked TOEIC test: the estimated score (of the half alone, when a full
 *  test's half was taken), each part, every answer with what was heard. */
export function ToeicResult({ result, t }: { result: BankResult; t: Translate }) {
  const score = result.marked.score
  const half = score?.half
  const answers = result.sheet.answers
  const weak = Object.entries(result.marked.tags)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
  const byPart = new Map<number, BankItem[]>()
  for (const it of result.items) byPart.set(it.part ?? 0, [...(byPart.get(it.part ?? 0) ?? []), it])

  return (
    <div className="stack gap-4" data-testid="test-result">
      <section className="card elev-sm stack gap-3">
        <KnightNote mood="done">
          <strong className="test-total" data-testid="test-total">
            {half ? t('toeic.halfTotal', result.marked.total) : t('toeic.total', result.marked.total)}
          </strong>
          <span className="card-meta">
            {half ? t('toeic.halfEstimate', t(half === 'listening' ? 'toeic.listening' : 'toeic.reading')) : t('toeic.estimate')}
          </span>
        </KnightNote>
        {score && (
          <div className="toeic-halves">
            {half !== 'reading' && (
              <div data-testid="toeic-listening">
                <span className="card-kicker">{t('toeic.listening')}</span>
                <strong className="mono">{score.listening}</strong>
                <span className="card-meta">{t('toeic.right', score.listeningRight, score.out)}</span>
              </div>
            )}
            {half !== 'listening' && (
              <div data-testid="toeic-reading">
                <span className="card-kicker">{t('toeic.reading')}</span>
                <strong className="mono">{score.reading}</strong>
                <span className="card-meta">{t('toeic.right', score.readingRight, score.out)}</span>
              </div>
            )}
          </div>
        )}
        <ul className="test-sections">
          {result.marked.sections.map((s) => {
            const part = Number(s.name.slice(1))
            return (
              <li key={s.name} data-testid={`result-${s.name}`}>
                <span className="row between gap-2">
                  <span>
                    {t('toeic.partName', part)} · {t(`toeic.part.${part}` as 'toeic.part.1')}
                  </span>
                  <span className="mono">
                    {s.right}/{s.total}
                  </span>
                </span>
                <span className="progress-track" aria-hidden="true">
                  <span className="progress-fill" style={{ width: `${s.percent}%`, display: 'block' }} />
                </span>
              </li>
            )
          })}
        </ul>
        {weak.length > 0 && (
          <div className="stack" style={{ gap: 4 }}>
            <strong>{t('tests.goOver')}</strong>
            <span className="card-meta">{weak.map(([tag, n]) => t('tests.weakTag', tag.replace(/-/g, ' '), n)).join(' · ')}</span>
          </div>
        )}
        <div className="row gap-2 wrap">
          {result.marked.wrong.length > 0 && (
            <Link className="btn btn-primary" to="/review">
              {t('tests.toReview', result.marked.wrong.length)}
            </Link>
          )}
          <Link className="btn btn-secondary" to="/toeic">
            {t('tests.back')}
          </Link>
        </div>
      </section>

      <section className="stack gap-2" aria-labelledby="test-answers">
        <h2 id="test-answers" style={{ margin: 0 }}>
          {t('tests.answers')}
        </h2>
        {[...byPart.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([part, items]) => (
            <div key={part} className="stack gap-2">
              <h3 style={{ margin: '8px 0 0' }}>
                {t('toeic.partName', part)} · {t(`toeic.part.${part}` as 'toeic.part.1')}
              </h3>
              {items.map((it, i) => (
                <ToeicAnswer key={it.id} item={it} n={i + 1} answers={answers} t={t} />
              ))}
            </div>
          ))}
      </section>
    </div>
  )
}

function Script({ item, open, t }: { item: BankItem; open?: boolean; t: Translate }) {
  return (
    <details className="card elev-sm" open={open}>
      <summary>{t('tests.script')}</summary>
      {(item.lines ?? []).map((l, k) => (
        <p key={k} style={{ margin: '4px 0' }}>
          {item.type === 'listening' && <strong>{l.name}: </strong>}
          {l.text}
        </p>
      ))}
    </details>
  )
}

/** One item looked back over: the right answers and why. `open` shows its
 *  script or passage straight away, as when it was only just answered. */
export function ToeicAnswer({
  item,
  n,
  answers,
  open,
  t,
}: {
  item: BankItem
  n: number
  answers: Record<string, number>
  open?: boolean
  t: Translate
}) {
  const questions = (item.questions ?? []).map((q, k) => (
    <Answer
      key={q.id}
      n={k + 1}
      stem={item.type === 'p6' ? t('toeic.gap', q.q) : q.q}
      options={q.options}
      right={q.answer}
      chosen={answers[q.id]}
      explain={q.explain}
      t={t}
    />
  ))
  const letter = (i: number) => String.fromCharCode(65 + i)
  switch (item.type) {
    case 'p1':
    case 'p2':
      return (
        <div className="stack gap-2">
          {item.type === 'p1' && <Photo image={item.image} scene={item.scene} t={t} />}
          <Answer
            n={n}
            stem={item.type === 'p1' ? t('toeic.pickStatement') : (item.text ?? '')}
            options={(item.options ?? []).map((o, i) => `${letter(i)}. ${o}`)}
            right={item.answer}
            chosen={answers[item.id]}
            explain={item.explain ?? ''}
            t={t}
          />
        </div>
      )
    case 'listening':
      return (
        <div className="stack gap-2">
          <strong>{item.title}</strong>
          <Script item={item} open={open} t={t} />
          {questions}
        </div>
      )
    case 'gv':
      return (
        <Answer
          n={n}
          stem={item.stem ?? ''}
          gap
          options={item.options ?? []}
          right={item.answer}
          chosen={answers[item.id]}
          explain={item.explain ?? ''}
          t={t}
        />
      )
    default:
      return (
        <div className="stack gap-2">
          <details className="card elev-sm" open={open}>
            <summary>{item.title}</summary>
            {item.texts && item.texts.length > 0 ? (
              item.texts.map((text, k) => (
                <div key={k} className="stack" style={{ gap: 2, marginTop: 8 }}>
                  <strong>
                    {k + 1}. {text.title}
                  </strong>
                  <p className="test-passage-text">{text.text}</p>
                </div>
              ))
            ) : (
              <p className="test-passage-text">{item.text}</p>
            )}
          </details>
          {questions}
        </div>
      )
  }
}
