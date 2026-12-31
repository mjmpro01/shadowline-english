import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { featureOf } from '../src/lib/features'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** The API's features: key → kind. */
const FEATURES = new Map(
  [...read('../../server/internal/store/features.go').matchAll(/\{"(\w+)", "\w+", Feature(\w+)\}/g)].map((m) => [m[1], m[2]]),
)

/** Every address inside the shell, with its parameters filled in. */
const PATHS = [...read('../src/router.tsx').split('<AppShell />')[1].matchAll(/path: '([^'*]+)'/g)]
  .map((m) => '/' + m[1])
  .flatMap((path) =>
    path === '/games/:game'
      ? ['catch', 'build', 'match', 'hunt', 'cafe', 'ear'].map((game) => `/games/${game}`)
      : [path.replace(/:\w+/g, 'x1')],
  )

describe('which feature a screen belongs to', () => {
  it('has the API list and the routes to check against', () => {
    expect(FEATURES.size).toBeGreaterThan(40)
    expect(PATHS.length).toBeGreaterThan(60)
  })

  it.each(PATHS)('%s is a feature the API counts', (path) => {
    const feature = featureOf(path)
    expect(feature).not.toBeNull()
    expect(FEATURES.get(feature!)).toMatch(/^(Do|View)$/)
  })

  it('reaches every feature that has a screen', () => {
    const reached = new Set(PATHS.map(featureOf))
    const screens = [...FEATURES].filter(([, kind]) => kind !== 'Inline').map(([key]) => key)
    expect(screens.filter((key) => !reached.has(key))).toEqual([])
  })

  it('is named in both of the console’s languages', () => {
    for (const lang of ['en', 'vi']) {
      const words = read(`../../app-admin/src/i18n/${lang}.ts`)
      expect([...FEATURES.keys()].filter((key) => !words.includes(`'feature.${key}':`))).toEqual([])
    }
  })

  it('tells neighbours apart', () => {
    expect(featureOf('/library/abc')).toBe('shadowing')
    expect(featureOf('/library/e/abc')).toBe('library')
    expect(featureOf('/dialogues/phrasebook')).toBe('phrasebook')
    expect(featureOf('/dialogues/abc')).toBe('dialogues')
    expect(featureOf('/vocabulary/toeic/office')).toBe('toeic_words')
    expect(featureOf('/nowhere')).toBeNull()
  })
})
