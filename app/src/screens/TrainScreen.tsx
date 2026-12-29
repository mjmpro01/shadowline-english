import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { Icon } from '../components/Icon'
import { useTutorEnabled } from '../lib/roleplay'

interface Choice {
  to: string
  art: string
  /** A picture other than the art's own. */
  img?: string
  title: MessageKey
  body: MessageKey
}

const CHOICES: Choice[] = [
  { to: '/library', art: 'shadow', title: 'nav.library', body: 'train.shadowBody' },
  { to: '/dictation', art: 'dictation', title: 'nav.dictation', body: 'train.dictationBody' },
  { to: '/vocabulary/today', art: 'daily', title: 'daily.title', body: 'train.dailyBody' },
  { to: '/vocabulary/practice', art: 'flashcards', title: 'train.cardsTitle', body: 'train.cardsBody' },
  { to: '/review', art: 'review', img: '/ui/train-flashcards.webp', title: 'review.title', body: 'train.reviewBody' },
  { to: '/tests', art: 'tests', img: '/ui/blog-exams.webp', title: 'tests.title', body: 'train.testsBody' },
  { to: '/dialogues', art: 'dialogue', title: 'nav.dialogues', body: 'train.dialoguesBody' },
  { to: '/speaking', art: 'speaking', img: '/ui/blog-speaking.webp', title: 'speaking.title', body: 'train.speakingBody' },
]

const TUTOR: Choice = { to: '/dialogues/roleplay', art: 'tutor', title: 'roleplay.title', body: 'roleplay.trainBody' }
const WRITING: Choice = { to: '/writing', art: 'writing', img: '/ui/blog-work.webp', title: 'writing.title', body: 'train.writingBody' }

/**
 * Practice: every way to train, each with its picture. On a phone it is its
 * own tab; a wider screen also reaches each from the sidebar.
 */
export function TrainScreen() {
  const t = useT()
  const tutor = useTutorEnabled()
  const choices = tutor ? [...CHOICES, TUTOR, WRITING] : CHOICES
  return (
    <div className="stack gap-6">
      <div className="stack" style={{ gap: 4 }}>
        <h1 style={{ margin: 0 }}>{t('nav.train')}</h1>
        <div className="card-meta">{t('train.intro')}</div>
      </div>
      <div className="train-grid">
        {choices.map((c) => (
          <Link key={c.to} to={c.to} className="card elev-sm train-choice" data-art={c.art}>
            <img src={c.img ?? `/ui/train-${c.art}.webp`} alt="" aria-hidden="true" width={720} height={480} loading="lazy" decoding="async" />
            <span className="stack train-choice-text" style={{ gap: 2 }}>
              <span className="card-title">{t(c.title)}</span>
              <span className="card-meta">{t(c.body)}</span>
            </span>
          </Link>
        ))}
      </div>
      <Link to="/dialogues/phrasebook" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
        <Icon name="notebook-pen" size={16} />
        {t('phrasebook.title')}
      </Link>
    </div>
  )
}
