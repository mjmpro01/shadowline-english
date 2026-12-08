import type { Translate } from '../i18n'
import type { Mark } from '../lib/dictation'

/** One word of a checked dictation: right, heard wrong, missed, or never
 *  said. Shared by the episode dictation and the word bank's sentences. */
export function DictationWord({ mark, t }: { mark: Mark; t: Translate }) {
  switch (mark.kind) {
    case 'right':
      return <span className="dict-w" data-kind="right">{mark.expected.raw} </span>
    case 'wrong':
      return (
        <span className="dict-w" data-kind="wrong">
          <del>{mark.typed.raw}</del> <ins>{mark.expected.raw}</ins>{' '}
        </span>
      )
    case 'missing':
      return (
        <span className="dict-w" data-kind="missing" title={t('dictation.missed')}>
          {mark.expected.raw}{' '}
        </span>
      )
    case 'extra':
      return (
        <span className="dict-w" data-kind="extra" title={t('dictation.notSaid')}>
          <del>{mark.typed.raw}</del>{' '}
        </span>
      )
  }
}
