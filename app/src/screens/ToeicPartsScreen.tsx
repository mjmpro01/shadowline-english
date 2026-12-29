import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { Loading } from '../components/LoadState'
import { ToeicBack } from '../components/ToeicBack'
import { useRemote } from '../lib/remote'
import { repository, type ToeicPartCard } from '../repository'

/** Luyện từng Part: the seven parts of the Listening and Reading test, with
 *  how much of each the learner has practised. */
export function ToeicPartsScreen() {
  const t = useT()
  const remote = useRemote('', () => repository.toeicParts())

  return (
    <div className="stack gap-6">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
        <h1 style={{ margin: 0 }}>{t('toeicPart.title')}</h1>
        <div className="card-meta">{t('toeicPart.intro')}</div>
      </div>
      {remote.state === 'loading' ? (
        <Loading />
      ) : remote.state === 'error' ? (
        <div className="card-meta" role="alert">
          {remote.message}
        </div>
      ) : (
        [true, false].map((listening) => (
          <section key={String(listening)} className="stack gap-2" aria-labelledby={`parts-${listening}`}>
            <h2 id={`parts-${listening}`} style={{ margin: 0 }}>
              {t(listening ? 'toeic.listening' : 'toeic.reading')}
            </h2>
            <div className="grid-dialogues">
              {remote.value.parts
                .filter((p) => p.listening === listening)
                .map((p) => (
                  <PartCard key={p.part} card={p} />
                ))}
            </div>
          </section>
        ))
      )}
    </div>
  )
}

function PartCard({ card }: { card: ToeicPartCard }) {
  const t = useT()
  return (
    <Link to={`/toeic/practice/${card.part}`} className="card elev-sm stack writing-task" style={{ gap: 6 }} data-testid={`part-${card.part}`}>
      <span className="card-title">
        {t('toeic.partName', card.part)} · {t(`toeic.part.${card.part}` as 'toeic.part.1')}
      </span>
      <span className="card-meta">{t(`toeic.how.${card.part}` as 'toeic.how.1')}</span>
      <span className="writing-bar" aria-hidden="true" style={{ marginTop: 'auto' }}>
        <span style={{ width: `${(card.seen / Math.max(1, card.items)) * 100}%` }} />
      </span>
      <span className="card-meta">
        {card.seen === 0 ? t('mock.notYet') : t('toeicPart.seen', card.seen, card.items, Math.round((card.got / card.asked) * 100))}
      </span>
    </Link>
  )
}
