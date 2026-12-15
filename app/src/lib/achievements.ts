/** Each track's ladder, as the server's catalog has it (store/achievements.go). */
export const TIERS: Record<string, number[]> = {
  takes: [1, 50, 200, 1000],
  score: [1, 25, 100],
  streak: [3, 7, 30, 100],
  goal: [1, 7, 30],
  dictation: [1, 20, 100],
  perfect: [1, 10],
  words: [10, 50, 200],
  dialogue: [10, 100],
  tutor: [1, 50],
  medal: [1, 5],
}

/** Which rung a target is on its track, from 1; 0 when it is not one of them. */
export function tierOf(track: string, target: number): number {
  return (TIERS[track]?.indexOf(target) ?? -1) + 1
}

/** How many rungs of a track a count has reached. */
export function tiersReached(track: string, count: number): number {
  return (TIERS[track] ?? []).filter((target) => target <= count).length
}

/** The next target on a ladder the learner has not reached, or null at the top. */
export function nextTarget(count: number, targets: number[]): number | null {
  return targets.find((target) => target > count) ?? null
}
