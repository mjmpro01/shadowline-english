import { useSearchParams } from 'react-router-dom'
import { useT } from '../i18n'
import { Loading } from '../components/LoadState'
import { TestCard } from '../components/TestCard'
import { ToeicBack } from '../components/ToeicBack'
import { useRemote } from '../lib/remote'
import '../styles/path.css'
import { repository, type BankLevel } from '../repository'

const LEVELS: BankLevel[] = ['A1', 'A2', 'B1', 'B2']

/**
 * Đề thi: the question bank's full tests, three a level, each in four sections
 * — grammar and vocabulary, reading, listening, speaking — with the learner's
 * best score. `?level=A2` opens on one level, as the path's stages link here.
 * The TOEIC tests are on their own screen, /toeic.
 */
export function TestsScreen() {
  const t = useT()
  const [params] = useSearchParams()
  const remote = useRemote('tests', () => repository.bankTests())
  const focus = params.get('level')

  return (
    <div className="stack gap-6" data-testid="tests">
      <div className="stack" style={{ gap: 4 }}>
        <ToeicBack />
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
