import { useEffect, useSyncExternalStore } from 'react'
import { repository } from '../repository'

/**
 * How many of the Arena's daily rewards are waiting, for the dot on its menu
 * entry. Asked once a load; the Arena's own card says when it changes.
 */

let current = 0
let asked = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setArenaWaiting(n: number) {
  current = n
  for (const listener of listeners) listener()
}

export function useArenaWaiting(): number {
  const value = useSyncExternalStore(subscribe, () => current)
  useEffect(() => {
    if (asked) return
    asked = true
    repository
      .arenaDaily()
      .then((day) => setArenaWaiting(day.unclaimed))
      .catch(() => undefined)
  }, [])
  return value
}
