import { expect, it } from 'vitest'
import { featureState } from '../src/lib/features'

it('tells a feature people pass over from one nobody has been to', () => {
  expect(featureState({ users: 1, opened: 3 })).toBe('used')
  expect(featureState({ users: 0, opened: 3 })).toBe('opened')
  expect(featureState({ users: 0, opened: 0 })).toBe('none')
  // Done from other screens: nothing says who saw it.
  expect(featureState({ users: 0, opened: null })).toBe('none')
  expect(featureState({ users: 2, opened: null })).toBe('used')
})
