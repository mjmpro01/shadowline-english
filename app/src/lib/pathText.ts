import { useI18n } from '../i18n'
import type { PathText } from '../repository'

/** A path text in the app's language, the other one when it is missing. */
export function useText() {
  const { locale } = useI18n()
  return (text: PathText) => (locale === 'vi' ? text.vi : text.en) || text.en || text.vi
}
