import { useEffect, useRef, useState, type RefObject } from 'react'
import { useShortcutBlocker } from '../lib/shortcuts'

/**
 * Keys and closing for a results panel that a button opens, rather than one
 * that follows what's typed (Edit Person's Wikipedia results): ArrowUp/Down
 * move the lit row, wrapping at both ends, Enter picks it, Escape closes the
 * panel. A press or focus going anywhere outside `within` (the panel and
 * what opened it) closes it too. Returns the lit row's index, back on the
 * first row whenever `results` is a new list.
 *
 * Its keys are taken before anything else sees them (the document's capture
 * phase): the window it sits in would otherwise close on the same Escape,
 * losing what was typed, and its form would save on the same Enter.
 * Shift+Enter is left alone, since that's the edit windows' save.
 */
export function useResultsPanel<T>({
  open,
  results,
  within,
  onPick,
  onClose,
}: {
  open: boolean
  results: T[]
  within: RefObject<HTMLElement | null>[]
  onPick: (result: T) => void
  onClose: () => void
}): number {
  useShortcutBlocker(open)
  const [lit, setLit] = useState({ results, index: 0 })
  const index = lit.results === results ? lit.index : 0
  const latest = useRef({ results, within, onPick, onClose, index })
  useEffect(() => {
    latest.current = { results, within, onPick, onClose, index }
  })
  useEffect(() => {
    if (!open) return
    function onOutside(event: Event) {
      const target = event.target as Node
      if (!latest.current.within.some((r) => r.current?.contains(target))) latest.current.onClose()
    }
    function onKeyDown(event: KeyboardEvent) {
      const { results, onPick, onClose, index } = latest.current
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (event.key === 'Escape') onClose()
      else if (step && results.length > 0)
        setLit({ results, index: (index + step + results.length) % results.length })
      else if (event.key === 'Enter' && !event.shiftKey && results.length > 0)
        onPick(results[index])
      else return
      event.preventDefault()
      event.stopPropagation()
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('focusin', onOutside)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('focusin', onOutside)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])
  return index
}
