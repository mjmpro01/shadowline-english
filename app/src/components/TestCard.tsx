import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { verdictOf } from '../lib/bankTest'
import type { BankTestCard } from '../repository'
import { Icon } from './Icon'

/** A test to open, with how long it takes and the learner's best score. */
export function TestCard({ card, pass }: { card: BankTestCard; pass: number }) {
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
