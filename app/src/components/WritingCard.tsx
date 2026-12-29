import { useT } from '../i18n'
import { toeicPhoto } from '../lib/toeic'
import type { WritingTask } from '../repository'

/** What a writing task of a test gives: a photo and two words, an email, a
 *  question. */
export function WritingCard({ task }: { task: WritingTask }) {
  const t = useT()
  return (
    <section className="card elev-sm stack gap-3" aria-label={t('writing.task')}>
      {task.image && <img className="speaking-photo" src={toeicPhoto(task.image)} alt={task.scene ?? ''} lang="vi" width={640} height={480} />}
      {task.use && (
        <strong className="mock-words" lang="en" data-testid="mock-words">
          {task.use.join(' / ')}
        </strong>
      )}
      {task.email && (
        <div className="writing-email" lang="en">
          {task.email}
        </div>
      )}
      <p style={{ margin: 0 }} lang="en">
        {task.prompt}
      </p>
    </section>
  )
}
