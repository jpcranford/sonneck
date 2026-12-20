import { ANY_PAGES, PAGES_TOP } from './pageRange'
import {
  EMPTY_PIECE_FILTERS,
  pieceFilterApiParams,
  type PieceFilterState,
  type TriState,
} from './pieceFilterState'

// A smart binder's saved search is the Library's own GET /api/pieces query
// string (CLAUDE.md > Binders). These turn the Filter Drawer's state and the
// search text into that string and back, so Save as binder, Edit Binder's
// panel and Binder Details' chips all speak the same shape the server stores.

/** The query string for a search and the drawer's filters (empty parts
 * left out; lists comma-joined, as searchPieces sends them). */
export function savedQueryFrom(query: string, filters: PieceFilterState): string {
  const out = new URLSearchParams()
  if (query.trim()) out.set('query', query.trim())
  for (const [key, value] of Object.entries(pieceFilterApiParams(filters))) {
    if (value !== undefined) out.set(key, String(value))
  }
  return out.toString()
}

function idMap(include: string | null, exclude: string | null): Record<string, TriState> {
  const map: Record<string, TriState> = {}
  for (const id of (include ?? '').split(',').filter(Boolean)) map[id.trim()] = 'include'
  for (const id of (exclude ?? '').split(',').filter(Boolean)) map[id.trim()] = 'exclude'
  return map
}

function tri(v: string | null): TriState {
  return v === 'true' ? 'include' : v === 'false' ? 'exclude' : 'neutral'
}

/** The search text and drawer filters a saved search holds. */
export function parseSavedQuery(raw: string | null): { query: string; filters: PieceFilterState } {
  const q = new URLSearchParams(raw ?? '')
  const min = Number(q.get('minPages')) || ANY_PAGES.min
  const max = Number(q.get('maxPages')) || PAGES_TOP
  return {
    query: q.get('query') ?? '',
    filters: {
      ...EMPTY_PIECE_FILTERS,
      keyId: idMap(q.get('keyId'), q.get('excludeKeyId')),
      instrumentId: idMap(q.get('instrumentId'), q.get('excludeInstrumentId')),
      sheetTypeId: idMap(q.get('sheetTypeId'), q.get('excludeSheetTypeId')),
      userTagId: idMap(q.get('userTagId'), q.get('excludeUserTagId')),
      practiceStatus: idMap(q.get('practiceStatus'), q.get('excludePracticeStatus')),
      favorite: tri(q.get('favorite')),
      bookless: tri(q.get('bookless')),
      hasImslpNumber: tri(q.get('hasImslpNumber')),
      hasAnnotations: tri(q.get('hasAnnotations')),
      pages: { min, max },
    },
  }
}
