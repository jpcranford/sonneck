import { pieceCountParams } from './pieceCount'
import type { CountRange } from './rangeStops'

// Split out of BookFilterDrawer.tsx (react-refresh/only-export-components —
// see lib/navItems.ts for the established precedent, CLAUDE.md > Frontend's
// "React lint gotchas" note).

// Three-way segmented control matching BooksLibrarySample.tsx's mockup —
// see pieceFilterState.ts's own TriState comment for the full reasoning,
// unchanged here. Ids are stored as string keys purely so both dimensions
// can share the same dimensionState/setDimensionState helpers every other
// filter drawer uses; convert back with Number(k) wherever a real numeric
// id is needed.
export type TriState = 'exclude' | 'neutral' | 'include'

export interface BookFilterState {
  sheetTypeId: Record<string, TriState>
  instrumentId: Record<string, TriState>
  /** Your tags on the book. */
  userTagId: Record<string, TriState>
  /** The Piece count slider; null while it covers every count. */
  pieces: CountRange | null
}

/** The filters made of values to include or exclude. */
export type BookFacetField = Exclude<keyof BookFilterState, 'pieces'>

export const EMPTY_BOOK_FILTERS: BookFilterState = {
  sheetTypeId: {},
  instrumentId: {},
  userTagId: {},
  pieces: null,
}

export function dimensionState(map: Record<string, TriState>, value: string): TriState {
  return map[value] ?? 'neutral'
}

export function setDimensionState(
  map: Record<string, TriState>,
  value: string,
  next: TriState,
): Record<string, TriState> {
  if (next === 'neutral') {
    return Object.fromEntries(Object.entries(map).filter(([k]) => k !== value))
  }
  return { ...map, [value]: next }
}

export function activeBookFilterCount(f: BookFilterState): number {
  return (
    Object.keys(f.sheetTypeId).length +
    Object.keys(f.instrumentId).length +
    Object.keys(f.userTagId).length +
    (f.pieces ? 1 : 0)
  )
}

function idDimensionParams(map: Record<string, TriState>): {
  include?: number[]
  exclude?: number[]
} {
  const entries = Object.entries(map)
  const include = entries.filter(([, s]) => s === 'include').map(([k]) => Number(k))
  const exclude = entries.filter(([, s]) => s === 'exclude').map(([k]) => Number(k))
  return {
    include: include.length ? include : undefined,
    exclude: exclude.length ? exclude : undefined,
  }
}

/** Converts a BookFilterState into the query-param shape both listBooks
 * and getBookFacets expect (api/books.ts's own ListBooksParams/
 * BookFacetsParams) — spread this directly into either call's params
 * object, same pattern as pieces.ts's own pieceFilterApiParams. */
export function bookFilterApiParams(f: BookFilterState) {
  const sheetType = idDimensionParams(f.sheetTypeId)
  const instrument = idDimensionParams(f.instrumentId)
  const userTag = idDimensionParams(f.userTagId)
  return {
    userTagId: userTag.include,
    excludeUserTagId: userTag.exclude,
    sheetTypeId: sheetType.include,
    excludeSheetTypeId: sheetType.exclude,
    instrumentId: instrument.include,
    excludeInstrumentId: instrument.exclude,
    ...pieceCountParams(f.pieces),
  }
}
