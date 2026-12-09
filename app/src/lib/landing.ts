/**
 * The Arena as the first screen of the day.
 *
 * The server says when an open of the app is the learner's first on a Vietnam
 * day (`/auth/me` → `firstToday`). That open goes to the Arena instead of the
 * Dashboard, once: later opens the same day land on the Dashboard as before.
 *
 * `localStorage["shadowline.arenaLanding"] = "off"` turns it off in this
 * browser; the end-to-end tests that are not about it set that.
 */

const OFF_KEY = 'shadowline.arenaLanding'

let pending = false

/** Notes what `/auth/me` said. A first open stays noted until it is taken. */
export function noteFirstToday(first: boolean | undefined) {
  if (first) pending = true
}

function switchedOff(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === 'off'
  } catch {
    return false
  }
}

/** True once per load of the app, when this open was the first of the day. */
export function takeArenaLanding(): boolean {
  if (!pending) return false
  pending = false
  return !switchedOff()
}

/** Whether an open of the app at this address is one the Arena may take
 *  over: the Dashboard it lands on by default, not a link to somewhere else or
 *  a reminder's (`?from=push`). */
export function landsOnArena(pathname: string, search: string): boolean {
  return pathname === '/dashboard' && !new URLSearchParams(search).has('from')
}

/** For tests. */
export function resetLanding() {
  pending = false
}
