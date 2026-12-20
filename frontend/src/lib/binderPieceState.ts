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
  return 'added'
}

/** Everything a change to a piece's place in a binder can move on screen. */
export function refreshAfterBinderChange(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: ['binder-standings'] })
  queryClient.invalidateQueries({ queryKey: ['binders'] })
  queryClient.invalidateQueries({ queryKey: ['binder'] })
  queryClient.invalidateQueries({ queryKey: ['pieces'] })
  queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
}
