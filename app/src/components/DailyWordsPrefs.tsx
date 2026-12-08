import { useState } from 'react'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { explain } from '../lib/errors'
import { DAILY_WORD_COUNTS, WORD_LEVELS, repository, type DailyPrefs, type WordLevel } from '../repository'

/**
 * How many new words a day, and from which level: asked the first time the
 * learner opens "Từ mới hôm nay", and changed later from there or Profile.
 */
export function DailyWordsPrefs({
  initial,
  onSaved,
  submitLabel,
}: {
  initial: Pick<DailyPrefs, 'perDay' | 'level'>
  onSaved: (prefs: DailyPrefs) => void
  submitLabel?: string
}) {
  const t = useT()
  const [perDay, setPerDay] = useState(initial.perDay)
  const [level, setLevel] = useState<WordLevel>(initial.level)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      onSaved(await repository.saveDailyPrefs(perDay, level))
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="stack gap-3 daily-prefs">
      <fieldset className="daily-choice">
        <legend className="card-kicker">{t('daily.perDayQ')}</legend>
        <div className="row gap-2 wrap">
          {DAILY_WORD_COUNTS.map((n) => (
            <label key={n} className="daily-pill" data-checked={perDay === n ? '' : undefined}>
              <input type="radio" name="perDay" checked={perDay === n} onChange={() => setPerDay(n)} />
              {t('daily.perDay', n)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="daily-choice">
        <legend className="card-kicker">{t('daily.levelQ')}</legend>
        <div className="daily-levels">
          {WORD_LEVELS.map((l) => (
            <label key={l} className="daily-level" data-checked={level === l ? '' : undefined}>
              <input type="radio" name="level" checked={level === l} onChange={() => setLevel(l)} />
              <strong>{l}</strong>
              <span className="card-meta">{t(`daily.level.${l}` as MessageKey)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={saving} onClick={() => void save()}>
        {submitLabel ?? t('daily.save')}
      </button>
    </div>
  )
}
