import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { landsOnArena, takeArenaLanding } from '../lib/landing'

/**
 * Sends the day's first open of the app to the Arena. Only an open that lands
 * on the Dashboard by default: a link to somewhere else, or a reminder's
 * (`?from=push`), goes where it says.
 */
export function ArenaLanding() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    if (landsOnArena(pathname, search) && takeArenaLanding()) navigate('/arena', { replace: true })
    // Only where the app opened: moving about afterwards never lands anywhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
