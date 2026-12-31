import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { TestCard } from '../components/TestCard'
import { useRemote } from '../lib/remote'
import { useTutorEnabled } from '../lib/roleplay'
import { repository } from '../repository'
import { taskName } from '../lib/toeicPlan'
import '../styles/path.css'
import '../styles/toeicPlan.css'

interface Skill {
  to: string
  img: string
  title: MessageKey
  body: MessageKey
}

const WORDS: Skill = { to: '/vocabulary/toeic', img: '/ui/blog-vocabulary.webp', title: 'toeicWords.title', body: 'toeicWords.entry' }
const SPEAKING: Skill = { to: '/speaking', img: '/ui/blog-speaking.webp', title: 'speaking.title', body: 'train.speakingBody' }
const WRITING: Skill = { to: '/writing', img: '/ui/blog-work.webp', title: 'writing.title', body: 'train.writingBody' }

const PARTS: Skill = { to: '/toeic/practice', img: '/ui/blog-study.webp', title: 'toeicPart.title', body: 'toeicPart.entry' }
const MOCKS: Skill = { to: '/mocks', img: '/ui/blog-exams.webp', title: 'mock.title', body: 'mock.entry' }

/**
 * Luyện TOEIC: everything for the TOEIC in one place — its words, speaking
 * and writing, then the Listening and Reading tests, the full ones first.
 */
export function ToeicScreen() {
  const t = useT()
  // Writing and the mock tests are marked by the tutor, so they are offered
  // only with one.
  const skills = useTutorEnabled() ? [WORDS, PARTS, SPEAKING, WRITING, MOCKS] : [WORDS, PARTS, SPEAKING]
  const remote = useRemote('tests', () => repository.bankTests())

  return (
    <div className="stack gap-6" data-testid="toeic">
      <div className="stack" style={{ gap: 4 }}>
        <h1 style={{ margin: 0 }}>{t('nav.toeic')}</h1>
        <div className="card-meta">{t('toeic.hubIntro')}</div>
      </div>

      <PlanEntry />

      <Link to="/toeic/progress" className="card elev-sm row between gap-3 toeic-progress-link" data-testid="toeic-progress-link">
        <span className="stack" style={{ gap: 2 }}>
          <strong>{t('toeicProgress.title')}</strong>
          <span className="card-meta">{t('toeicProgress.entry')}</span>
        </span>
        <Icon name="chevron-right" size={18} />
      </Link>

      <section className="stack gap-2" aria-labelledby="toeic-skills">
        <h2 id="toeic-skills" style={{ margin: 0 }}>
          {t('toeic.skills')}
        </h2>
        <div className="train-grid">
          {skills.map((s) => (
            <Link key={s.to} to={s.to} className="card elev-sm train-choice">
              <img src={s.img} alt="" aria-hidden="true" width={720} height={480} decoding="async" />
              <span className="stack train-choice-text" style={{ gap: 2 }}>
                <span className="card-title">{t(s.title)}</span>
                <span className="card-meta">{t(s.body)}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="stack gap-2" aria-labelledby="toeic-tests" data-testid="tests-toeic">
        <h2 id="toeic-tests" style={{ margin: 0 }}>
          {t('toeic.title')}
        </h2>
        <div className="card-meta">{t('toeic.intro')}</div>
        {remote.state === 'loading' ? (
          <Loading />
        ) : remote.state === 'error' ? (
          <div className="card-meta" role="alert">
            {remote.message}
          </div>
        ) : (
          (['full', 'mini'] as const).map((form) => {
            const cards = remote.value.tests.filter((c) => c.level === 'TOEIC' && (c.form === 'full') === (form === 'full'))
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
          })
        )}
      </section>

      <Link to="/tests" className="card elev-sm daily-entry">
        <span className="daily-entry-mark" aria-hidden="true">
          📝
        </span>
        <span className="stack gap-1">
          <strong>{t('toeic.levels')}</strong>
          <span className="card-meta">{t('train.testsBody')}</span>
        </span>
        <Icon name="chevron-right" size={18} />
      </Link>
    </div>
  )
}

/** Today's plan in a line: how much is done, and what is next. */
function PlanEntry() {
  const t = useT()
  const remote = useRemote('plan', () => repository.toeicPlan())
  const tasks = remote.state === 'ready' ? remote.value.tasks : []
  const done = tasks.filter((task) => task.done).length
  const next = tasks.find((task) => !task.done)
  return (
    <Link to="/toeic/plan" className="card elev-sm plan-entry" data-testid="toeic-plan-link">
      <span className="row between gap-3">
        <strong>{t('toeicPlan.title')}</strong>
        {tasks.length > 0 && <strong>{t('toeicPlan.count', done, tasks.length)}</strong>}
      </span>
      {tasks.length > 0 && (
        <span className="writing-bar" aria-hidden="true">
          <span style={{ width: `${(done / tasks.length) * 100}%` }} />
        </span>
      )}
      <span className="card-meta">
        {next ? t('toeicPlan.next', taskName(next, t)) : tasks.length > 0 ? t('toeicPlan.finished') : t('toeicPlan.entry')}
      </span>
    </Link>
  )
}
