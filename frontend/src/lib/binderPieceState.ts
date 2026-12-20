import type { QueryClient } from '@tanstack/react-query'
import type { BinderPieceState, BinderStanding } from '../api/binders'

// A piece's place in a binder (Add to Binder's checkboxes, Remove from
// <binder> and its Undo): what a tick or untick writes, and what to
// refresh after.

/** The state a tick or untick writes, from where the piece stands now:
 * a found piece is hidden, a hidden one shown again, an added one taken
 * back (to found, or out), anything else added. */
export function toggledPieceState(s: BinderStanding): BinderPieceState {
  if (s.standing === 'added') return 'none'
  if (s.standing === 'matched') return 'hidden'
  if (s.standing === 'hidden') return 'none'
  // In through its book, or not in: a click adds it individually, so it
  // stays if the book is taken out.
  return 'added'
}

/** Binder Details' summary line: what's individually added, books counted
 * apart from pieces and never named ("1 book and 3 pieces individually
 * added", "3 individually added", "2 books individually added"); null for
 * nothing. Shared with the mockups. */
export function addedText(books: number, pieces: number): string | null {
  const b = `${books} ${books === 1 ? 'book' : 'books'}`
  const p = `${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`
  if (books === 0) return pieces === 0 ? null : `${pieces} individually added`
  return `${pieces === 0 ? b : `${b} and ${p}`} individually added`
}

/** Everything a change to a piece's place in a binder can move on screen. */
export function refreshAfterBinderChange(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: ['binder-standings'] })
  queryClient.invalidateQueries({ queryKey: ['book-binder-standings'] })
  queryClient.invalidateQueries({ queryKey: ['binders'] })
  queryClient.invalidateQueries({ queryKey: ['binder'] })
  queryClient.invalidateQueries({ queryKey: ['pieces'] })
  queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
}
