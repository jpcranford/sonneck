import { counted, nounFor } from './localeFormat'
import { inRange, sameRange, type CountRange } from './rangeStops'

// The Books and People libraries' Piece count filter (scale B of a
// side-by-side): single steps down low, where most people are, then wider
// ones for big books. Shared by the libraries and their mockups.

/** The slider's stops; the last means "this many or more". */
export const PIECE_COUNT_STOPS: readonly number[] = [0, 1, 2, 3, 5, 10, 20, 50, 100]

export const ANY_PIECE_COUNT: CountRange = { min: 0, max: null }

/** What People shows before anything is searched or picked, so names with
 * only a piece or two don't crowd the list. */
export const PEOPLE_AT_REST: CountRange = { min: 3, max: null }

/** Where People's slider rests until it's moved: on 3 or more, or on everyone
 * as soon as there's a search or another filter, so no match is hidden. */
export function peopleResting(narrowed: boolean): CountRange {
  return narrowed ? ANY_PIECE_COUNT : PEOPLE_AT_REST
}

/** A moved slider as the filter to keep: null when it was put back where it
 * rests, so it's no filter and follows the resting place again. */
export function pieceCountPick(next: CountRange, resting: CountRange): CountRange | null {
  return sameRange(next, resting) ? null : next
}

/** The range in words, for its chip and the line under the slider: "No
 * pieces", "1 piece", "Up to 5 pieces", "3–10 pieces", "50+ pieces". `any`
 * names the whole slider. */
export function pieceCountText({ min, max }: CountRange, any: string): string {
  if (max === null) return min === 0 ? any : `${min}+ ${nounFor(min + 1, 'piece')}`
  if (max === 0) return 'No pieces'
  if (min === max) return counted(max, 'piece')
  return min === 0 ? `Up to ${counted(max, 'piece')}` : `${min}–${counted(max, 'piece')}`
}

/** The API's params for the Books filter: only the ends that limit. */
export function pieceCountParams(r: CountRange | null): {
  minPieces?: number
  maxPieces?: number
} {
  if (!r) return {}
  return { minPieces: r.min > 0 ? r.min : undefined, maxPieces: r.max ?? undefined }
}

/** How many books a range holds, from the facet's counts by pieces held. */
export function booksInRange(
  counts: readonly { pieces: number; count: number }[],
  r: CountRange,
): number {
  return counts.reduce((n, c) => (inRange(c.pieces, r) ? n + c.count : n), 0)
}
