import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  apiUpload,
  apiUploadWithStatus,
} from './client'
import type { NoteSizes, PageTrim, Piece, PieceWriteRequest } from './types'
import type { MetronomeSettings } from '../lib/metronome'

/**
 * Backend dedupes on SHA-256 match (CLAUDE.md > File handling): uploading a
 * file identical to one already in the library returns the existing Piece
 * (200) instead of creating a duplicate (201). `alreadyExists` lets the
 * upload flow skip straight to that piece instead of the fill-in-details
 * step meant for a brand new, still-blank piece.
 */
export function uploadPiece(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ piece: Piece; alreadyExists: boolean }> {
  return apiUploadWithStatus<Piece>('/api/pieces', file, onProgress).then(({ data, status }) => ({
    piece: data,
    alreadyExists: status === 200,
  }))
}

export function getPiece(id: number): Promise<Piece> {
  return apiGet<Piece>(`/api/pieces/${id}`)
}

// Piece Details page's dice button. Backend registers this as a literal
// "GET /api/pieces/random" route ahead of "GET /api/pieces/{id}" — see
// handleGetRandomPiece's own comment for why the wildcard route doesn't
// swallow it. 404s (NOT_FOUND) when the library is empty, same as any
// other missing-piece lookup.
export function getRandomPiece(): Promise<Piece> {
  return apiGet<Piece>('/api/pieces/random')
}

export function updatePiece(id: number, req: PieceWriteRequest): Promise<Piece> {
  return apiPatch<Piece>(`/api/pieces/${id}`, req)
}

export function deletePiece(id: number): Promise<{ deleted: boolean; id: number }> {
  return apiDelete(`/api/pieces/${id}`)
}

export function getPieceFileUrl(id: number): string {
  return `/api/pieces/${id}/file`
}

/** `version` (hooks/useThumbnailVersion) lets the browser keep the image
 * indefinitely; without one it checks with the server each time. */
export function getPieceThumbnailUrl(id: number, page: number = 1, version?: string): string {
  const url = `/api/pieces/${id}/pages/${page}/thumbnail`
  return version ? `${url}?v=${version}` : url
}

/**
 * A full-size Sheet Viewer page (300ppi grayscale PNG). `version` is the
 * piece's file hash plus GET /api/config's pagesVersion, so a replaced file
 * or a redraw gets a new address and the browser can keep each one for good.
 */
export function getPiecePageUrl(id: number, page: number, version?: string): string {
  const url = `/api/pieces/${id}/pages/${page}`
  return version ? `${url}?v=${version}` : url
}

/** Starts rendering every page of a piece in the background — sent when the
 * piece opens in the Sheet Viewer, so later pages are ready before they're
 * turned to. */
export function preparePiecePages(id: number): Promise<{ pageCount: number }> {
  return apiPost(`/api/pieces/${id}/pages/prepare`)
}

export function replacePieceFile(
  id: number,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<Piece> {
  return apiUpload<Piece>(`/api/pieces/${id}/replace-file`, file, onProgress)
}

// The caller's own practice status for one piece (null clears it) — needs
// the `practice` permission, not `edit`.
export function setPiecePracticeStatus(id: number, practiceStatus: string | null): Promise<Piece> {
  return apiPatch<Piece>(`/api/pieces/${id}/practice-status`, { practiceStatus })
}

// The caller's own notes on one piece (empty or null clears them), from the
// Sheet Viewer's Info panel — needs `practice`, not `edit`.
export function setPieceUserNotes(id: number, userNotes: string | null): Promise<Piece> {
  return apiPatch<Piece>(`/api/pieces/${id}/user-notes`, { userNotes })
}

// The caller's Sheet Viewer settings for one piece (internal/repo's
// PracticeSettings): the page's look and the notes bar. The clock's
// settings are per account instead (UserSettings).
export interface PracticeSettings {
  /** Percent, 50–150 in steps of 10. */
  brightness: number
  contrast: number
  grayscale: boolean
  invert: boolean
  edgeMargin: boolean
  // Null until the user sets this piece's banner: then it follows User
  // Settings' notesBarDefault.
  notesBarShown: boolean | null
  // The annotation colors hidden on this piece: bit i for color i.
  hiddenColors: number
  // The metronome's tempo, beat levels and clicks per beat; null until
  // changed on this piece, when it starts from the piece's own BPM and beats.
  metronome: MetronomeSettings | null
  // Display's page layout on screens big enough for more than one page:
  // Pages and Turn, null to follow User Settings' defaults; Page 1 alone;
  // and each page kept in one spread with the next (4 keeps 4 and 5
  // together), ascending. The last two only matter when turning by spread.
  pages: 'auto' | 'one' | null
  turn: 'spread' | 'slide' | null
  firstAlone: boolean
  links: number[]
  // Display's Show original pages: the pages untrimmed. On until you do a
  // step of Piece Preparation on the piece yourself.
  showOriginal: boolean
}

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  brightness: 100,
  contrast: 100,
  grayscale: false,
  invert: false,
  edgeMargin: false,
  notesBarShown: null,
  hiddenColors: 0,
  metronome: null,
  pages: null,
  turn: null,
  firstAlone: false,
  links: [],
  showOriginal: true,
}

export function getPracticeSettings(id: number): Promise<PracticeSettings> {
  return apiGet<PracticeSettings>(`/api/pieces/${id}/practice-settings`)
}

// Full replace: every field, every time.
export function savePracticeSettings(
  id: number,
  settings: PracticeSettings,
): Promise<PracticeSettings> {
  return apiPut<PracticeSettings>(`/api/pieces/${id}/practice-settings`, settings)
}

export function setPieceThumbnailPage(id: number, page: number): Promise<Piece> {
  return apiPatch<Piece>(`/api/pieces/${id}/thumbnail-page`, { page })
}

/** Manage Pages: how many pages at the start and end to skip. */
export function setPieceSkippedPages(
  id: number,
  skipStart: number,
  skipEnd: number,
): Promise<Piece> {
  return apiPut<Piece>(`/api/pieces/${id}/skipped-pages`, { skipStart, skipEnd })
}

/** Trim Margins: the trimmed pages' frames, replacing the piece's, and
 * switched on. */
export function setPieceTrims(id: number, trims: PageTrim[]): Promise<Piece> {
  return apiPut<Piece>(`/api/pieces/${id}/page-trims`, { trims })
}

/** Adjust Note Size: the piece's measurements, replacing what was there. */
export function setPieceNoteSizes(id: number, sizes: NoteSizes): Promise<Piece> {
  return apiPut<Piece>(`/api/pieces/${id}/note-sizes`, sizes)
}

/** Piece Preparation's Reset: the trims switched off but kept, so Trim
 * Margins opens on them next time. */
export function resetPieceTrims(id: number): Promise<Piece> {
  return apiDelete<Piece>(`/api/pieces/${id}/page-trims`)
}

export function getCitation(id: number): Promise<{ citation: string }> {
  return apiGet(`/api/pieces/${id}/citation`)
}

export interface SearchPiecesParams {
  query?: string
  /** Comma-separated on the wire — the Filter Drawer's Key/Instrument/
   * SheetType/UserTags sections are real multi-select checkbox lists
   * (OR-matched), not single-choice. Passing an array here is enough:
   * URLSearchParams.set(key, String(array)) already comma-joins it, same
   * mechanism practiceStatus already relied on before these gained
   * multi-select too. Each has an exclude* sibling below — the Filter
   * Drawer's segmented exclude/neutral/include control — the two are
   * independent params, not one signed list, so a value can appear in at
   * most one of the pair (the drawer's own three-state model already
   * guarantees this; the backend doesn't). */
  keyId?: number[]
  excludeKeyId?: number[]
  sheetTypeId?: number[]
  excludeSheetTypeId?: number[]
  instrumentId?: number[]
  excludeInstrumentId?: number[]
  userTagId?: number[]
  excludeUserTagId?: number[]
  favorite?: boolean
  practiceStatus?: string
  excludePracticeStatus?: string
  /** The sidebar's fixed Want to Learn/Currently Practicing/Learned views
   * only — matches practice_statuses.sidebar_slot server-side instead of
   * the live name, so renaming a status in User Settings doesn't break
   * these three (WantToLearnPage.tsx/PracticingPage.tsx/LearnedPage.tsx).
   * Mutually exclusive with practiceStatus in practice: a page uses one or
   * the other, never both. */
  practiceStatusSlot?: 'want_to_learn' | 'practicing' | 'learned'
  /** Pieces with no sourceBookId at all (design doc §3/§5 — a normal,
   * first-class case, e.g. a single downloaded score). Genuinely
   * tri-state — `true` books-none only, `false` book-having only, omitted
   * no constraint, same shape `favorite` already had. */
  bookless?: boolean
  /** Pieces with a non-blank *effective* IMSLP number (own or inherited
   * from their book) — same tri-state shape as `bookless` now. */
  hasImslpNumber?: boolean
  /** Pieces the signed-in account has annotated: marked in the Sheet Viewer,
   * or written notes on (its own only) — tri-state like `bookless`. */
  hasAnnotations?: boolean
  /** The Pages filter: shown pages (skipped ones left out), either end
   * optional (lib/pageRange.ts). */
  minPages?: number
  maxPages?: number
  /** Book Details page: every piece belonging to this book, sorted by
   * start page ascending (server-side tie-break: a same-start-page 1-page
   * piece sorts before a longer one) instead of the default newest-first
   * order — and with no limit/offset cap, since the page renders every
   * piece in the book at once rather than paginating. sort/dir below are
   * ignored server-side whenever this is set — the page-order sort is a
   * structural property of the book, not a user preference. */
  sourceBookId?: number
  /** Person Details' own "works" list — every piece crediting this person
   * as composer or arranger, own or book-inherited (checked independently,
   * same as sheetTypeId/instrumentId's own inheritance-aware filters). */
  personId?: number
  /** Binder Details: only this binder's pieces (its search's matches and
   * individually added pieces, less hidden ones); the list, its count and
   * the facets all narrow within it. */
  binderId?: number
  sort?: 'dateAdded' | 'title' | 'composer' | 'yearWritten'
  dir?: 'asc' | 'desc'
  limit?: number
  offset?: number
}

export function searchPieces(params: SearchPiecesParams = {}): Promise<Piece[]> {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value))
  }
  const qs = search.toString()
  return apiGet<Piece[]>(`/api/pieces${qs ? `?${qs}` : ''}`)
}

/** How many pieces searchPieces' query and filters match, every page
 * together (GET /api/pieces/count: the same clauses and search tiers as the
 * list, so the two always agree). Sort and paging don't apply. */
export function countPieces(
  params: Omit<SearchPiecesParams, 'sort' | 'dir' | 'limit' | 'offset'> = {},
): Promise<number> {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value))
  }
  const qs = search.toString()
  return apiGet<{ total: number }>(`/api/pieces/count${qs ? `?${qs}` : ''}`).then((r) => r.total)
}

/** One filter-drawer facet option (e.g. one Key) paired with how many
 * pieces currently match it. Live/faceted — see internal/handlers/
 * facets.go's own doc comment: a value's own count reflects what checking
 * it would add on top of every OTHER active filter and the current search
 * box text, not a count that self-narrows against its own selection. */
export interface FacetCount {
  id: number
  name: string
  count: number
}

/** getPieceFacets' own params — deliberately the same shape as
 * SearchPiecesParams minus sort/limit/offset/sourceBookId/personId (none
 * of which are Filter Drawer facets), so PieceBrowseView can pass the
 * exact same debounced query/filter state it already builds for
 * searchPieces straight through. */
export interface PieceFacetsParams {
  query?: string
  keyId?: number[]
  excludeKeyId?: number[]
  sheetTypeId?: number[]
  excludeSheetTypeId?: number[]
  instrumentId?: number[]
  excludeInstrumentId?: number[]
  userTagId?: number[]
  excludeUserTagId?: number[]
  favorite?: boolean
  practiceStatus?: string
  excludePracticeStatus?: string
  practiceStatusSlot?: 'want_to_learn' | 'practicing' | 'learned'
  bookless?: boolean
  hasImslpNumber?: boolean
  hasAnnotations?: boolean
  minPages?: number
  maxPages?: number
  /** Counts within one binder (Binder Details' Filter Drawer). */
  binderId?: number
}

/** practiceStatus has no separate lookup table/ID (a CHECK constraint on
 * a plain column, unlike Key/Instrument/SheetType/UserTag) and the
 * practiceStatus filter param already takes the status string directly,
 * so this facet has no id field. */
export interface StatusCount {
  status: string
  count: number
}

export interface PieceFacets {
  keys: FacetCount[]
  instruments: FacetCount[]
  sheetTypes: FacetCount[]
  userTags: FacetCount[]
  practiceStatuses: StatusCount[]
  favorite: number
  bookless: number
  hasImslpNumber: number
  hasAnnotations: number
  /** How many pieces show each number of pages, the last (PAGES_TOP)
   * counting that many or more; only counts that occur. */
  pageCounts: { pages: number; count: number }[]
}

export function getPieceFacets(params: PieceFacetsParams = {}): Promise<PieceFacets> {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value))
  }
  const qs = search.toString()
  return apiGet<PieceFacets>(`/api/pieces/facets${qs ? `?${qs}` : ''}`)
}
