import { useT } from '../i18n'

/** How well a case was solved: one to three stars. */
export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  const t = useT()
  return (
    <span className="stars" role="img" aria-label={t('cases.stars', n, of)}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} data-on={i < n} aria-hidden="true">
          ★
        </span>
      ))}
    </span>
  )
}
