import { useEffect } from 'react'
import { matchPath, useLocation } from 'react-router-dom'
import { repository } from '../repository'

/**
 * Which part of the app each screen belongs to, so the console can tell a
 * feature nobody finds from one people open and leave. The first pattern that
 * matches wins. The keys are the API's (internal/store/features.go).
 */
const SCREENS: [pattern: string, feature: string][] = [
  ['/dashboard', 'home'],
  ['/path/*', 'path'],
  ['/review', 'review'],
  ['/tests/*', 'tests'],
  ['/library', 'library'],
  ['/library/s/:slug', 'library'],
  ['/library/shelf/:slug', 'library'],
  ['/library/e/:episodeId', 'library'],
  // An address from before dictation had its own, which only sends on.
  ['/library/e/:episodeId/dictation/:clipId', 'dictation'],
  ['/library/:videoId', 'shadowing'],
  ['/library/:videoId/practice', 'shadowing'],
  ['/library/:videoId/dub', 'dub'],
  ['/dictation/*', 'dictation'],
  ['/train', 'train'],
  ['/dialogues/phrasebook', 'phrasebook'],
  ['/dialogues/roleplay/*', 'roleplay'],
  ['/dialogues/*', 'dialogues'],
  ['/toeic', 'toeic'],
  ['/toeic/practice/*', 'toeic_practice'],
  ['/toeic/plan', 'toeic_plan'],
  ['/toeic/progress', 'toeic_progress'],
  ['/mocks/*', 'mocks'],
  ['/writing/*', 'writing'],
  ['/speaking/*', 'speaking'],
  ['/games', 'games'],
  ['/games/detective/*', 'game_detective'],
  ['/games/look/*', 'game_look'],
  ['/games/escape/*', 'game_escape'],
  ['/games/catch', 'game_catch'],
  ['/games/build', 'game_build'],
  ['/games/match', 'game_match'],
  ['/games/hunt', 'game_hunt'],
  ['/games/cafe', 'game_cafe'],
  ['/games/ear', 'game_ear'],
  ['/arena/*', 'arena'],
  ['/vocabulary', 'vocabulary'],
  ['/vocabulary/practice', 'flashcards'],
  ['/vocabulary/today', 'daily_words'],
  ['/vocabulary/today/dictation', 'daily_dictation'],
  ['/vocabulary/toeic/*', 'toeic_words'],
  ['/progress', 'progress'],
  ['/guide', 'guide'],
  ['/blog/*', 'blog'],
  ['/profile', 'profile'],
  ['/achievements', 'achievements'],
]

/** The feature a screen belongs to, or null for an address that is none. */
export function featureOf(pathname: string): string | null {
  return SCREENS.find(([pattern]) => matchPath(pattern, pathname))?.[1] ?? null
}

/**
 * Counts each arrival at a feature. Moving between a feature's own screens is
 * one visit; leaving and coming back is another. Never the learner's problem:
 * a count that does not arrive is lost.
 */
export function useCountOpens(): void {
  const { pathname } = useLocation()
  const feature = featureOf(pathname)
  useEffect(() => {
    if (feature) repository.openedFeature(feature).catch(() => undefined)
  }, [feature])
}
