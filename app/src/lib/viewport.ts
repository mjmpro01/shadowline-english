import { useEffect, useState } from 'react'

/** The viewport's size, kept current: for art sized in code to the screen. */
export function useViewport(): { width: number; height: number } {
  const read = () =>
    typeof window === 'undefined' ? { width: 1280, height: 900 } : { width: window.innerWidth, height: window.innerHeight }
  const [size, setSize] = useState(read)
  useEffect(() => {
    const onResize = () => setSize(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

/** Below this width the layout is a phone's. */
export const PHONE = 700
