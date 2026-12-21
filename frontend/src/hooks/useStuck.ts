import { useEffect, useRef, useState } from 'react'

/** Whether a `sticky top-0` bar has stuck: put the returned ref on an empty
 * element right before the bar. It's stuck once that marker has scrolled
 * above the top of the app's scroll area (#app-scroll-container, else the
 * window). */
export function useStuck<T extends HTMLElement>() {
  const markerRef = useRef<T>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const marker = markerRef.current
    if (!marker) return
    const root = document.getElementById('app-scroll-container')
    const observer = new IntersectionObserver(
      ([entry]) => {
        const top = entry.rootBounds?.top ?? 0
        setStuck(!entry.isIntersecting && entry.boundingClientRect.top < top)
      },
      { root, threshold: 0 },
    )
    observer.observe(marker)
    return () => observer.disconnect()
  }, [])
  return [markerRef, stuck] as const
}
