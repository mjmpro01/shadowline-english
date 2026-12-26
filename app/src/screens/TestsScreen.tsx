import { Link, useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { ToeicPartGrid } from '../components/ToeicPartGrid'
import { verdictOf } from '../lib/bankTest'
import { useRemote } from '../lib/remote'
import '../styles/path.css'
import { repository, type BankLevel, type BankTestCard } from '../repository'

const LEVELS: BankLevel[] = ['A1', 'A2', 'B1', 'B2']

/**
 * Đề thi: the question bank's full tests, three a level, each in four sections
 * — grammar and vocabulary, reading, listening, speaking — with the learner's
 * best score, and the TOEIC tests above them: the full ones, then the minis. `?level=A2` opens on one
 * level, as the path's stages link here.
 */
export function TestsScreen() {
  const t = useT()
  const [params] = useSearchParams()
  const remote = useRemote('tests', () => repository.bankTests())
  const focus = params.get('level')

  return (
    <div className="stack gap-6" data-testid="tests">
      <div className="stack" style={{ gap: 4 }}>
        <h1 style={{ margin: 0 }}>{t('tests.title')}</h1>
        <div className="card-meta">{t('tests.intro')}</div>
      </div>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : (
        <>
          {remote.value.tests.some((c) => c.level === 'TOEIC') && (
            <section
              className="stack gap-2"
              aria-labelledby="level-TOEIC"
              data-focus={focus === 'TOEIC' || undefined}
              data-testid="tests-toeic"
            >
              <h2 id="level-TOEIC" className="row gap-2" style={{ margin: 0 }}>
                <span className="tag tag-accent">TOEIC</span>
                {t('toeic.title')}
              </h2>
              <div className="card-meta">{t('toeic.intro')}</div>
              <Link className="card elev-sm daily-entry" to="/vocabulary/toeic" data-testid="tests-toeic-words">
                <span className="daily-entry-mark" aria-hidden="true">
                  💼
                </span>
                <span className="stack gap-1">
                  <strong>{t('toeicWords.fromTests')}</strong>
                  <span className="card-meta">{t('toeicWords.entry')}</span>
                </span>
                <Icon name="chevron-right" size={18} />
              </Link>
              <ToeicPartGrid />
              {(['full', 'mini'] as const).map((form) => {
                const cards = remote.value.tests.filter(
                  (c) => c.level === 'TOEIC' && (c.form === 'full') === (form === 'full'),
                )
                if (cards.length === 0) return null
                return (
                  <div key={form} className="stack gap-2" data-testid={`tests-toeic-${form}`}>
                    <h3 style={{ margin: '8px 0 0' }}>{form === 'full' ? t('toeic.fullTitle') : t('toeic.miniTitle')}</h3>
                    {form === 'full' && <div className="card-meta">{t('toeic.fullIntro')}</div>}
                    <div className="tests-grid">
                      {cards.map((c) => (
                        <TestCard key={c.id} card={c} pass={remote.value.pass} />
                      ))}
                    </div>
                  </div>
                )
              })}
            </section>
          )}
          {LEVELS.map((level) => {
            const tests = remote.value.tests.filter((c) => c.level === level)
            if (tests.length === 0) return null
            return (
              <section
                key={level}
                className="stack gap-2"
                aria-labelledby={`level-${level}`}
                data-focus={focus === level || undefined}
              >
                <h2 id={`level-${level}`} className="row gap-2" style={{ margin: 0 }}>
                  <span className="tag tag-outline">{level}</span>
                  {t(`tests.level.${level}`)}
                </h2>
                <div className="tests-grid">
                  {tests.map((c) => (
                    <TestCard key={c.id} card={c} pass={remote.value.pass} />
                  ))}
                </div>
              </section>
            )
          })}
        </>
      )}
    </div>
  )
}

function TestCard({ card, pass }: { card: BankTestCard; pass: number }) {
  const t = useT()
  const toeic = card.level === 'TOEIC'
  const verdict = card.best === null || toeic ? null : verdictOf(card.best, pass)
  const halves = [
    card.bestListening !== undefined && t('toeic.bestListening', card.bestListening),
    card.bestReading !== undefined && t('toeic.bestReading', card.bestReading),
  ].filter((h): h is string => !!h)
  return (
    <Link to={`/tests/${card.id}`} className="card elev-sm test-card" data-testid={`test-${card.id}`}>
      <span className="row between gap-2">
        <span className="card-title">{card.title}</span>
        {verdict && (
          <span className={verdict === 'pass' ? 'tag tag-accent' : 'tag tag-outline'}>
            {t(`tests.verdict.${verdict}`, card.level)}
          </span>
        )}
      </span>
      <span className="card-meta row gap-2">
        <Icon name="history" size={14} />
        {t('tests.minutes', card.minutes)} ·{' '}
        {card.form === 'full' ? t('toeic.fullCard') : toeic ? t('toeic.card') : t('tests.sections')}
      </span>
      <span className="card-meta">
        {card.best !== null
          ? toeic
            ? t('toeic.best', card.best, card.attempts)
            : t('tests.best', card.best, card.attempts)
          : halves.length === 0 && t('tests.notYet')}
      </span>
      {halves.length > 0 && (
        <span className="card-meta" data-testid="test-halves">
          {halves.join(' · ')}
        </span>
      )}
    </Link>
  )
}
