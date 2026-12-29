import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useT } from '../i18n'
import { Icon } from '../components/Icon'
import { KnightNote } from '../components/Art'
import { Loading } from '../components/LoadState'
import { Recording } from '../components/TestParts'
import { explain } from '../lib/errors'
import { useRemote } from '../lib/remote'
import { stopSpeaking } from '../lib/speak'
import { itemIds } from '../lib/toeic'
import { repository, type BankPart, type BankToeicItem, type ToeicPracticed } from '../repository'
import { ToeicAnswer, ToeicItem } from './ToeicTest'

/** One part practised: a set of its questions, each explained as soon as it is
 *  answered. A new set is fetched for every go. */
export function ToeicPartScreen() {
  const { part = '' } = useParams()
  const [round, setRound] = useState(1)
  return <PartRound key={`${part}/${round}`} part={part} onAgain={() => setRound((r) => r + 1)} />
}

function PartsBack() {
  const t = useT()
  return (
    <Link to="/toeic/practice" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('toeicPart.back')}
    </Link>
  )
}

function PartRound({ part, onAgain }: { part: string; onAgain: () => void }) {
  const t = useT()
  const remote = useRemote(part, () => repository.toeicPart(part))
  if (remote.state === 'loading') return <Loading />
  if (remote.state === 'error' || remote.value.items.length === 0) {
    return (
      <div className="stack gap-3">
        <PartsBack />
        <h1 style={{ margin: 0 }}>{t('toeicPart.title')}</h1>
        <div className="card-meta" role="alert">
          {remote.state === 'error' && remote.status !== 404 ? remote.message : t('toeicPart.unknown')}
        </div>
      </div>
    )
  }
  return <PartSet set={remote.value} onAgain={onAgain} />
}

function PartSet({ set, onAgain }: { set: BankPart; onAgain: () => void }) {
  const t = useT()
  const [at, setAt] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [marked, setMarked] = useState<ToeicPracticed | null>(null)
  const [score, setScore] = useState({ got: 0, asked: 0 })
  const [done, setDone] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const top = useRef<HTMLHeadingElement>(null)
  const next = useRef<HTMLButtonElement>(null)

  // The question just answered is gone, so the keyboard goes on from "Next".
  useEffect(() => {
    if (marked) next.current?.focus({ preventScroll: true })
  }, [marked])

  const name = `${t('toeic.partName', set.part)} · ${t(`toeic.part.${set.part}` as 'toeic.part.1')}`
  const item = set.items[at]
  const last = at === set.items.length - 1

  const show = () => window.requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }))

  const check = async () => {
    setSending(true)
    setError('')
    stopSpeaking()
    try {
      const result = await repository.practiseToeic(item.id, answers)
      setMarked(result)
      setScore((s) => ({ got: s.got + result.got, asked: s.asked + result.asked }))
      show()
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setSending(false)
    }
  }

  const goOn = () => {
    stopSpeaking()
    if (last) {
      setDone(true)
      window.scrollTo({ top: 0 })
      return
    }
    setAt(at + 1)
    setAnswers({})
    setMarked(null)
    show()
  }

  if (done) {
    return (
      <div className="stack gap-4" data-testid="part-done">
        <PartsBack />
        <h1 style={{ margin: 0 }}>{name}</h1>
        <section className="card elev-sm stack gap-3">
          <KnightNote mood="done">
            <strong className="test-total">{t('toeic.right', score.got, score.asked)}</strong>
            <span className="card-meta">{t(set.part === 5 && score.got < score.asked ? 'toeicPart.doneReview' : 'toeicPart.done')}</span>
          </KnightNote>
          <div className="row gap-2 wrap">
            <button type="button" className="btn btn-primary" onClick={onAgain}>
              {t('toeicPart.again')}
            </button>
            {set.part === 5 && score.got < score.asked && (
              <Link className="btn btn-secondary" to="/review">
                {t('toeicPart.review')}
              </Link>
            )}
            <Link className="btn btn-secondary" to="/toeic/practice">
              {t('toeicPart.other')}
            </Link>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="stack gap-4">
      <PartsBack />
      <div className="stack gap-2">
        <h1 ref={top} style={{ margin: 0, scrollMarginTop: 16 }}>
          {name}
        </h1>
        <div className="row between gap-3 card-meta">
          <span data-testid="part-at">{t('toeicPart.at', at + 1, set.items.length)}</span>
          {score.asked > 0 && <span data-testid="part-score">{t('toeic.right', score.got, score.asked)}</span>}
        </div>
        <span className="writing-bar" aria-hidden="true">
          <span style={{ width: `${((at + (marked ? 1 : 0)) / set.items.length) * 100}%` }} />
        </span>
        {!marked && <span className="card-meta">{t(`toeic.how.${set.part}` as 'toeic.how.1')}</span>}
      </div>

      {marked ? (
        <Explained item={item} marked={marked} n={at + 1} answers={answers} />
      ) : (
        <ToeicItem
          key={item.id}
          item={item}
          n={at + 1}
          answers={answers}
          onChoose={(id, option) => setAnswers((a) => ({ ...a, [id]: option }))}
          left={null}
          onPlay={() => undefined}
          t={t}
        />
      )}

      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {marked ? (
        <button ref={next} type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={goOn}>
          {t(last ? 'toeicPart.finish' : 'toeicPart.next')}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary"
          style={{ alignSelf: 'flex-start' }}
          disabled={sending || itemIds(item).some((id) => !(id in answers))}
          onClick={() => void check()}
        >
          {t('toeicPart.check')}
        </button>
      )}
    </div>
  )
}

/** An item answered: right or wrong, the recording to hear again, and why. */
function Explained({ item, marked, n, answers }: { item: BankToeicItem; marked: ToeicPracticed; n: number; answers: Record<string, number> }) {
  const t = useT()
  const right = marked.got === marked.asked
  return (
    <div className="stack gap-3" data-testid="part-explained">
      <strong role="status" className="toeic-verdict" data-right={right || undefined}>
        {marked.asked === 1 ? t(right ? 'toeicPart.right' : 'toeicPart.wrong') : t('toeic.right', marked.got, marked.asked)}
      </strong>
      {item.part <= 4 && <Recording clipId={item.clipId} lines={item.lines ?? []} left={null} onPlay={() => undefined} t={t} />}
      <ToeicAnswer item={marked.item} n={n} answers={answers} t={t} open />
    </div>
  )
}
