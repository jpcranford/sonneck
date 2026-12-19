// The Piece Library mockup's filters: their state, matching, live counts,
// option lists and chips. Shared with the Binder Details mockup, whose smart
// binders save the same filters. Mockup logic only: never imported by a real page.
import { type FilterChipTone } from '../lib/filterChips'
import { ANY_PAGES, inPageRange, isAnyPages, pageRangeText, type PageRange } from '../lib/pageRange'
import { PIECES, type MockPiece } from './mockLibraryPieces'

// lib/filterChips.ts's pieceFilterTone, for this mockup's own filter names.
export function mockFilterTone(field: string): FilterChipTone {
  return ['status', 'userTags', 'favorite', 'hasAnnotations'].includes(field) ? 'own' : 'catalog'
}

// Distinct option lists, derived from PIECES rather than hand-listed a
// second time — the real backend's own filter option lists (Key/
// Instrument/SheetType/UserTags) come from the lookup tables, but this
// fixture has no separate lookup table to read from, so deriving from the
// fixture itself is the closest equivalent without inventing a second
// source of truth that could drift from the first.
export function distinct<K extends keyof MockPiece>(field: K): string[] {
  const values = new Set<string>()
  PIECES.forEach((p) => {
    const v = p[field]
    if (Array.isArray(v)) v.forEach((x) => values.add(x))
    else values.add(String(v))
  })
  return [...values].sort()
}

export const KEY_OPTIONS = distinct('key')
export const INSTRUMENT_OPTIONS = distinct('instrument')
export const SHEET_TYPE_OPTIONS = distinct('sheetType')
export const USER_TAG_OPTIONS = distinct('userTags')
export const STATUS_OPTIONS: MockPiece['practiceStatus'][] = [
  'Want to Learn',
  'Learning',
  'Stalled',
  'Learned',
]

// Live/faceted, matching the real backend's own switch —
// internal/handlers/facets.go: a facet's own displayed count
// reflects every OTHER currently active filter plus the search box, but
// never self-narrows against its own selection — the standard multi-
// select faceted-search rule. `exclude` names the FilterState key this
// particular facet's own count must skip when checking f, mirroring
// combineClauses's `exclude` param on the real backend exactly.
// matchesDimension/matchesTagDimension: 'include' entries OR together
// exactly like the old array did (any one included value is enough);
// 'exclude' entries are checked first and unconditionally reject a match
// regardless of the include list — a value can't be both, since
// setDimensionState only ever stores one state per key.
export function matchesDimension(map: Record<string, TriState>, pieceValue: string): boolean {
  const entries = Object.entries(map)
  if (entries.some(([v, s]) => s === 'exclude' && v === pieceValue)) return false
  const included = entries.filter(([, s]) => s === 'include').map(([v]) => v)
  return included.length === 0 || included.includes(pieceValue)
}

export function matchesTagDimension(map: Record<string, TriState>, pieceTags: string[]): boolean {
  const entries = Object.entries(map)
  if (entries.some(([v, s]) => s === 'exclude' && pieceTags.includes(v))) return false
  const included = entries.filter(([, s]) => s === 'include').map(([v]) => v)
  return included.length === 0 || included.some((t) => pieceTags.includes(t))
}

export function matchesBoolean(state: TriState, pieceValue: boolean): boolean {
  if (state === 'include') return pieceValue
  if (state === 'exclude') return !pieceValue
  return true
}

export function matchesFiltersExcept(
  p: MockPiece,
  f: FilterState,
  exclude: keyof FilterState | null,
  query: string,
): boolean {
  if (exclude !== 'key' && !matchesDimension(f.key, p.key)) return false
  if (exclude !== 'instrument' && !matchesDimension(f.instrument, p.instrument)) return false
  if (exclude !== 'sheetType' && !matchesDimension(f.sheetType, p.sheetType)) return false
  if (exclude !== 'userTags' && !matchesTagDimension(f.userTags, p.userTags)) return false
  if (exclude !== 'status' && !matchesDimension(f.status, p.practiceStatus)) return false
  if (exclude !== 'favorite' && !matchesBoolean(f.favorite, p.favorite)) return false
  if (exclude !== 'bookless' && !matchesBoolean(f.bookless, p.bookless)) return false
  if (exclude !== 'hasImslpNumber' && !matchesBoolean(f.hasImslpNumber, p.hasImslpNumber))
    return false
  if (exclude !== 'hasAnnotations' && !matchesBoolean(f.hasAnnotations, p.hasAnnotations))
    return false
  // Pages counts the pages the Sheet Viewer shows; no fixture piece skips
  // any, so that's its page count here.
  if (exclude !== 'pages' && !inPageRange(p.pageCount, f.pages)) return false
  if (query.trim() && !p.title.toLowerCase().includes(query.trim().toLowerCase())) return false
  return true
}

export function countMatching(
  universe: MockPiece[],
  field: 'key' | 'instrument' | 'sheetType',
  value: string,
  f: FilterState,
  query: string,
): number {
  return universe.filter((p) => p[field] === value && matchesFiltersExcept(p, f, field, query))
    .length
}
export function countTag(
  universe: MockPiece[],
  tag: string,
  f: FilterState,
  query: string,
): number {
  return universe.filter(
    (p) => p.userTags.includes(tag) && matchesFiltersExcept(p, f, 'userTags', query),
  ).length
}
export function countStatus(
  universe: MockPiece[],
  status: string,
  f: FilterState,
  query: string,
): number {
  return universe.filter(
    (p) => p.practiceStatus === status && matchesFiltersExcept(p, f, 'status', query),
  ).length
}
export function countFavorite(universe: MockPiece[], f: FilterState, query: string): number {
  return universe.filter((p) => p.favorite && matchesFiltersExcept(p, f, 'favorite', query)).length
}
export function countBookless(universe: MockPiece[], f: FilterState, query: string): number {
  return universe.filter((p) => p.bookless && matchesFiltersExcept(p, f, 'bookless', query)).length
}
export function countHasAnnotations(universe: MockPiece[], f: FilterState, query: string): number {
  return universe.filter(
    (p) => p.hasAnnotations && matchesFiltersExcept(p, f, 'hasAnnotations', query),
  ).length
}
export function countHasImslp(universe: MockPiece[], f: FilterState, query: string): number {
  return universe.filter(
    (p) => p.hasImslpNumber && matchesFiltersExcept(p, f, 'hasImslpNumber', query),
  ).length
}

// Three-way segmented control — replaces the
// old plain checkbox (include-or-not) on every facet row with a real
// exclude/neutral/include choice, so "any key but D Major" or "must not be
// a Favorite" is expressible, not just "must be." 'neutral' is the
// no-constraint default (the old unchecked state); 'include'/'exclude' are
// new. A dimension's own map (see FilterState below) only ever stores its
// non-neutral entries — 'neutral' is represented by the key's *absence*,
// not a stored 'neutral' value, so activeFilterCount/pillEntries below can
// stay a plain Object.keys().length / Object.entries() read, same shape
// the old plain string[] arrays already had.
export type TriState = 'exclude' | 'neutral' | 'include'

export function dimensionState(map: Record<string, TriState>, value: string): TriState {
  return map[value] ?? 'neutral'
}

// Returns a new map with `value` set to `next` — or removed entirely when
// `next` is 'neutral', keeping the map's own invariant (only non-neutral
// entries stored) intact rather than accumulating dead 'neutral' keys.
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

export interface FilterState {
  key: Record<string, TriState>
  instrument: Record<string, TriState>
  sheetType: Record<string, TriState>
  userTags: Record<string, TriState>
  status: Record<string, TriState>
  favorite: TriState
  bookless: TriState
  hasImslpNumber: TriState
  hasAnnotations: TriState
  // Shown pages, 1 to "12+" (lib/pageRange.ts).
  pages: PageRange
}

export const EMPTY_FILTERS: FilterState = {
  key: {},
  instrument: {},
  sheetType: {},
  userTags: {},
  status: {},
  favorite: 'neutral',
  bookless: 'neutral',
  hasImslpNumber: 'neutral',
  hasAnnotations: 'neutral',
  pages: ANY_PAGES,
}

export function activeFilterCount(f: FilterState): number {
  return (
    Object.keys(f.key).length +
    Object.keys(f.instrument).length +
    Object.keys(f.sheetType).length +
    Object.keys(f.userTags).length +
    Object.keys(f.status).length +
    (f.favorite !== 'neutral' ? 1 : 0) +
    (f.bookless !== 'neutral' ? 1 : 0) +
    (f.hasImslpNumber !== 'neutral' ? 1 : 0) +
    (f.hasAnnotations !== 'neutral' ? 1 : 0) +
    (isAnyPages(f.pages) ? 0 : 1)
  )
}

export function pieceMatches(p: MockPiece, f: FilterState): boolean {
  return matchesFiltersExcept(p, f, null, '')
}

// The active filters as chips, in the library's order, and removing one: shared
// by the library view's chip row and Edit Binder's Smart Binder Search.
export interface FilterChipEntry {
  field: keyof FilterState
  value?: string
  label: string
  state: TriState
}

export function filterChipEntries(f: FilterState): FilterChipEntry[] {
  const booleans: [keyof FilterState, string][] = [
    ['favorite', 'Favorites'],
    ['bookless', 'Bookless pieces'],
    ['hasImslpNumber', 'Has IMSLP number'],
    ['hasAnnotations', 'Has annotations'],
  ]
  const dims: (keyof FilterState)[] = ['key', 'instrument', 'sheetType', 'userTags', 'status']
  return [
    ...booleans
      .filter(([field]) => f[field] !== 'neutral')
      .map(([field, label]) => ({ field, label, state: f[field] as TriState })),
    ...(isAnyPages(f.pages)
      ? []
      : [{ field: 'pages' as const, label: pageRangeText(f.pages), state: 'include' as TriState }]),
    ...dims.flatMap((field) =>
      Object.entries(f[field] as Record<string, TriState>).map(([value, state]) => ({
        field,
        value,
        label: value,
        state,
      })),
    ),
  ]
}

export function clearFilter(f: FilterState, field: keyof FilterState, value?: string): FilterState {
  if (
    field === 'favorite' ||
    field === 'bookless' ||
    field === 'hasImslpNumber' ||
    field === 'hasAnnotations'
  ) {
    return { ...f, [field]: 'neutral' }
  }
  if (field === 'pages') return { ...f, pages: ANY_PAGES }
  return {
    ...f,
    [field]: setDimensionState(f[field] as Record<string, TriState>, value!, 'neutral'),
  }
}
