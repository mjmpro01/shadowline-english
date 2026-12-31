import type { FeatureUse } from '../repository'

/** used: somebody did something in it. opened: they came and did nothing.
 *  none: nobody has been, or nobody has used it and nothing says they saw it. */
export type FeatureState = 'used' | 'opened' | 'none'

export function featureState(use: Pick<FeatureUse, 'users' | 'opened'>): FeatureState {
  if (use.users > 0) return 'used'
  return (use.opened ?? 0) > 0 ? 'opened' : 'none'
}
