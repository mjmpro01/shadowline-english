import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { KnightNote } from '../components/Art'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { explain } from '../lib/errors'
import { stopSpeaking } from '../lib/speak'
import { itemAnswered, nextItem, setQuestions, setScore } from '../lib/toeicPractice'
import { repository, type ToeicCheck, type ToeicPractice, type ToeicPracticeMode } from '../repository'
import '../styles/path.css'
import { ToeicAnswer, ToeicItem } from './ToeicTest'

/**
 * Luyện theo Part: a set of one TOEIC part, an item at a time. Each is checked
 * as soon as it is answered, with the right answer and why; the recordings
 * can be heard as often as wanted. A reload picks the set up where it was.
 */
export function ToeicPracticeScreen() {
  const t = useT()
  const navigate = useNavigate()
  const { id = '' } = useParams()
  const [set, setSet] = useState<ToeicPractice | null>(null)
  const [at, setAt] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [checking, setChecking] = useState(false)
  const [first, setFirst] = useState(false)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const top = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let wanted = true
    repository
      .toeicPractice(Number(id))
      .then((got) => {
        if (!wanted) return
        setSet(got)
        setAt(nextItem(got))
        setAnswers({})
        setFirst(false)
        setError('')
      })
      .catch((err: unknown) => wanted && setError(explain(err, t, t('common.loadFailed'))))
    return () => {
      wanted = false
      stopSpeaking()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const back = (
    <Link className="blog-back" to="/tests">
      ← {t('tests.title')}
    </Link>
  )

  if (!set) {
    return error ? (
      <div className="stack gap-4">
        {back}
        <div className="card-meta" role="alert">
          {error}
        </div>
      </div>
    ) : (
      <Loading />
    )
  }

  const name = `${t('toeic.partName', set.part)} · ${t(`toeic.part.${set.part}` as 'toeic.part.1')}`
  const total = set.items.length
  const scroll = () => top.current?.scrollIntoView({ block: 'start' })

  const again = async (mode: ToeicPracticeMode) => {
    if (starting) return
    setStarting(true)
    setError('')
    try {
      const next = await repository.startToeicPractice(set.part, mode)
      navigate(`/tests/toeic/practice/${next.id}`, { replace: true })
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setStarting(false)
    }
  }

  if (at >= total) {
    const score = setScore(set)
    const missed = Object.values(set.checked).some((c) => c.right < c.asked)
    return (
      <div className="stack gap-4" ref={top}>
        {back}
        <h1 style={{ margin: 0 }}>{name}</h1>
        <section className="card elev-sm stack gap-3" data-testid="toeic-practice-done">
          <KnightNote mood="done">
            <strong className="test-total">{t('toeicPart.score', score.right, score.asked)}</strong>
            <span className="card-meta">{missed ? t('toeicPart.missedNote') : t('toeicPart.allRight')}</span>
          </KnightNote>
          {first && <span className="tag tag-accent" style={{ alignSelf: 'flex-start' }}>{t('daily.points', 5)}</span>}
          {error && (
            <span className="card-meta" role="alert">
              {error}
            </span>
          )}
          <div className="row gap-2 wrap">
            <button type="button" className="btn btn-primary" disabled={starting} onClick={() => void again('new')}
              data-testid="toeic-practice-more">
              {t('toeicPart.more')}
            </button>
            {missed && (
              <button type="button" className="btn btn-secondary" disabled={starting} onClick={() => void again('wrong')}
                data-testid="toeic-practice-redo">
                {t('toeicPart.redoNow')}
              </button>
            )}
            <Link className="btn btn-ghost" to="/tests">
              {t('toeicPart.toTests')}
            </Link>
          </div>
        </section>
      </div>
    )
  }

  const item = set.items[at]
  const checked: ToeicCheck | undefined = set.checked[item.id]
  const ready = itemAnswered(item, answers)

  const check = async () => {
    if (checking || !ready) return
    setChecking(true)
    setError('')
    stopSpeaking()
    try {
      const got = await repository.checkToeicPractice(set.id, item.id, answers)
      setSet((s) => s && { ...s, checked: { ...s.checked, [item.id]: got }, done: got.done })
      if (got.first) setFirst(true)
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setChecking(false)
    }
  }

  const next = () => {
    setAnswers({})
    setAt(nextItem(set))
    scroll()
  }

  return (
    <div className="stack gap-4" ref={top}>
      {back}
      <header className="test-bar card elev-sm">
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 20 }}>{name}</h1>
          <span className="card-meta" data-testid="toeic-practice-position">
            {t('toeicPart.position', at + 1, total)} · {t('toeicPart.questions', setQuestions(set.items))}
          </span>
        </div>
        {set.mode === 'wrong' && <span className="tag tag-neutral">{t('toeicPart.redoMode')}</span>}
      </header>
      <span className="card-meta">{t(`toeic.how.${set.part}` as 'toeic.how.1')}</span>

      <section className="stack gap-3" data-testid="toeic-practice-item" data-checked={checked ? 'yes' : undefined}>
        {checked ? (
          <>
            <div
              className={`tag ${checked.right === checked.asked ? 'tag-good' : 'tag-outline'}`}
              style={{ alignSelf: 'flex-start' }}
              data-testid="toeic-practice-verdict"
            >
              {checked.right === checked.asked
                ? t('toeicPart.right')
                : t('toeicPart.partly', checked.right, checked.asked)}
            </div>
            <ToeicAnswer item={checked.item} n={at + 1} answers={checked.answers} t={t} />
          </>
        ) : (
          <ToeicItem
            item={item}
            n={at + 1}
            answers={answers}
            onChoose={(qid, option) => setAnswers((a) => ({ ...a, [qid]: option }))}
            left={null}
            onPlay={() => undefined}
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
        {checked ? (
          <button type="button" className="btn btn-primary" onClick={next} data-testid="toeic-practice-next">
            {nextItem(set) >= total ? t('toeicPart.finish') : t('toeicPart.next')}
            <Icon name="chevron-right" size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ready || checking}
            onClick={() => void check()}
            data-testid="toeic-practice-check"
          >
            <Icon name="check-circle" size={16} />
            {checking ? t('tests.sending') : t('toeicPart.check')}
          </button>
        )}
      </div>
    </div>
  )
}
