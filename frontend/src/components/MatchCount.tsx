import type { ReactNode } from 'react'
import { nounFor, type Noun } from '../lib/localeFormat'

/** "37 pieces" at the start of a library's filter row (Pieces, Books,
 * People): how many results match the current filters and search. */
export function MatchCount({
  count,
  noun,
  children,
}: {
  count: number
  noun: Noun
  /** Anything to add after the count (People's "• 12 hidden"). */
  children?: ReactNode
}) {
  return (
    <span className="mr-1 text-xs font-medium tabular-nums text-ink-soft">
      {count.toLocaleString()} {nounFor(count, noun)}
      {children}
    </span>
  )
}
