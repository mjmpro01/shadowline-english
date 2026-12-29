import { useEffect, useRef } from 'react'

/** Calls back every frame with the time since the last, while `on`. A page put
 *  away gets no frames, and its time away is not counted. */
export function useFrame(on: boolean, step: (dt: number) => void) {
  const latest = useRef(step)
  useEffect(() => {
    latest.current = step
  })
  useEffect(() => {
    if (!on) return
    let last = performance.now()
    let id = requestAnimationFrame(function frame(now) {
      const dt = Math.min(250, Math.max(0, now - last))
      last = now
      id = requestAnimationFrame(frame)
      latest.current(dt)
    })
    return () => cancelAnimationFrame(id)
  }, [on])
}
