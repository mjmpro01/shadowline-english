import { useState } from 'react'
import { useT } from '../i18n'
import { useRemote } from '../lib/remote'
import { repository } from '../repository'
import { DailyWordsPrefs } from './DailyWordsPrefs'

/** Profile's "Từ mới mỗi ngày": how many new words a day, from which level. */
export function DailyWordsCard() {
  const t = useT()
  const remote = useRemote('', () => repository.dailyWords())
  const [saved, setSaved] = useState(false)
  if (remote.state !== 'ready') return null
  return (
    <div className="card elev-sm stack gap-2" style={{ width: '100%', textAlign: 'left' }} data-testid="daily-prefs-card">
      <div className="card-kicker">{t('daily.profileTitle')}</div>
      <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>{t('daily.profileBody')}</span>
      <DailyWordsPrefs initial={remote.value} onSaved={() => setSaved(true)} />
      {saved && (
        <span className="card-meta" role="status">
          {t('daily.savedTomorrow')}
        </span>
      )}
    </div>
  )
}
