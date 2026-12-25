import { useLayoutEffect, useRef, useState } from 'react'

/**
 * How many of a toolbar's labels fit, for a bar whose buttons fall back to
 * their icons: the ref goes on the row, whose content must be free to run past
 * it, and the caller drops labels in its own order as the count goes down.
 * Measured rather than set at a fixed width, so it holds for any wording,
 * translated ones included. Every label is tried again whenever `key` changes;
 * name in it whatever changes the row's width or contents. It settles before
 * the browser paints.
 */
export function useLabelsThatFit<T extends HTMLElement>(count: number, key: string) {
  const ref = useRef<T>(null)
  const [fit, setFit] = useState({ key, shown: count })
  if (fit.key !== key) setFit({ key, shown: count })
  useLayoutEffect(() => {
    const row = ref.current
    if (row && fit.shown > 0 && row.scrollWidth > row.clientWidth)
      setFit({ key: fit.key, shown: fit.shown - 1 })
  }, [fit])
  return [ref, fit.shown] as const
}
