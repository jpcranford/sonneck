import { useEffect, useState } from 'react'

/**
 * An element's content-box width (inside its padding), kept current as it
 * resizes — the same width a CSS container query on it sees, so a layout can
 * switch in JavaScript at exactly the point its `@container` classes do. The
 * element comes from the returned callback ref, so it can mount late. Until
 * it's measured, `initial`.
 */
export function useContentWidth<T extends HTMLElement>(initial: number) {
  const [el, setEl] = useState<T | null>(null)
  const [width, setWidth] = useState(initial)
  useEffect(() => {
    if (!el) return
    // ResizeObserver reports once on observe, after layout and before the
    // frame paints, then on every change.
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return [setEl, width] as const
}
