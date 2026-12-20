import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './client'

// Binders (CLAUDE.md > Binders): your own collections of pieces. A smart
// binder's savedQuery is the Library's own GET /api/pieces query string
// (lib/savedQuery.ts turns it into the Filter Drawer's state and back);
// null is a manual binder.

export type BinderSortField = 'dateAdded' | 'title' | 'composer' | 'yearWritten'
export type BinderSortDir = 'asc' | 'desc'

export interface Binder {
  id: number
  name: string
  savedQuery: string | null
  sortField: BinderSortField
  sortDir: BinderSortDir
  /** Its place among the sidebar's pins (0 first), or null. */
  pinPosition: number | null
  lastOpenedAt: string | null
  createdAt: string
  updatedAt: string
  pieceCount: number
  /** Pieces added individually, and pieces its search (or a book) finds but hidden. */
  added: number[]
  hidden: number[]
  /** Books added whole: each counts for every piece in it, now and later. */
  books: number[]
  /** Three of its pieces for the library card's fan — picked at random when
   * listed with a cover seed, else its first three in its own sort — with
   * each one's thumbnail page and file hash (the thumbnail's cache version). */
  covers: { id: number; thumbnailPage: number; fileHash: string }[]
  /** A single binder only (not the list): its added and hidden pieces'
   * titles and first composers, for Edit Binder's rows. */
  pieces?: BinderPieceSummary[]
  /** A single binder only: its added books, for Edit Binder's rows. */
  bookList?: BinderBookSummary[]
}

export interface BinderBookSummary {
  id: number
  title: string
  pieceCount: number
  /** What its cover's URL is versioned by ('' for no cover). */
  coverHash: string
}

export interface BinderPieceSummary {
  id: number
  title: string
  composer: string
}

export interface BinderWrite {
  name: string
  savedQuery: string | null
  added: number[]
  hidden: number[]
  /** Books added whole; left out, a save keeps the binder's books. */
  books?: number[]
  /** Create only: where its page's sort starts. */
  sortField?: BinderSortField
  sortDir?: BinderSortDir
}

/** Every binder. With a cover seed (the Binders library, one per visit),
 * each binder's covers are three of its pieces picked at random by it;
 * without, its first three in its own sort. */
export function listBinders(coverSeed?: number): Promise<Binder[]> {
  return apiGet<Binder[]>(
    coverSeed === undefined ? '/api/binders' : `/api/binders?coverSeed=${coverSeed}`,
  )
}

export function getBinder(id: number): Promise<Binder> {
  return apiGet<Binder>(`/api/binders/${id}`)
}

export function createBinder(body: BinderWrite): Promise<Binder> {
  return apiPost<Binder>('/api/binders', body)
}

/** Edit Binder's whole save: name, saved search, added and hidden. */
export function updateBinder(id: number, body: BinderWrite): Promise<Binder> {
  return apiPatch<Binder>(`/api/binders/${id}`, body)
}

export function deleteBinder(id: number): Promise<unknown> {
  return apiDelete(`/api/binders/${id}`)
}

export function setBinderSort(
  id: number,
  sortField: BinderSortField,
  sortDir: BinderSortDir,
): Promise<unknown> {
  return apiPut(`/api/binders/${id}/sort`, { sortField, sortDir })
}

export function markBinderOpened(id: number): Promise<unknown> {
  return apiPost(`/api/binders/${id}/opened`)
}

/** How many binders the sidebar can pin (the server's MaxPinnedBinders). */
export const MAX_PINNED_BINDERS = 5

/** The pinned binders' ids, in their order. */
export function pinOrder(binders: Binder[]): number[] {
  return binders
    .filter((b) => b.pinPosition !== null)
    .sort((a, b) => a.pinPosition! - b.pinPosition!)
    .map((b) => b.id)
}

/** The pinned binders, in order, whole (at most 5). */
export function setBinderPins(binderIds: number[]): Promise<unknown> {
  return apiPut('/api/binders/pins', { binderIds })
}

/** One piece's own row in a binder: added individually, hidden from its
 * search, or neither (Add to Binder; Remove from <binder> and its Undo). */
export type BinderPieceState = 'added' | 'hidden' | 'none'

export function setBinderPieceState(
  binderId: number,
  pieceId: number,
  state: BinderPieceState,
): Promise<Binder> {
  return apiPut<Binder>(`/api/binders/${binderId}/pieces/${pieceId}`, { state })
}

/** How a piece stands in a binder: added individually, found by its search,
 * in through a book added whole, hidden there, or not in it; `matches` is
 * whether its search finds the piece at all, `viaBook` whether a book it
 * holds brings the piece in. */
export interface BinderStanding {
  binderId: number
  standing: 'added' | 'matched' | 'viaBook' | 'hidden' | 'none'
  matches: boolean
  viaBook: boolean
}

export function getBinderStandings(pieceId: number): Promise<BinderStanding[]> {
  return apiGet<BinderStanding[]>(`/api/binders/standings?pieceId=${pieceId}`)
}

/** How many pieces a binder would hold with this search, added and hidden
 * pieces, before it's saved, and which pieces the search finds. */
export function previewBinder(body: {
  savedQuery: string | null
  added: number[]
  hidden: number[]
  books: number[]
}): Promise<{ pieceCount: number; matched: number[]; viaBook: number[] }> {
  return apiPost('/api/binders/preview', body)
}

/** A book added to a binder whole, or taken out (Add to Binder on a book). */
export function setBinderBook(binderId: number, bookId: number, added: boolean): Promise<Binder> {
  return apiPut<Binder>(`/api/binders/${binderId}/books/${bookId}`, { added })
}

/** How a book stands in a binder: added whole, or not, and then how many
 * of its pieces the binder holds another way. */
export interface BookBinderStanding {
  binderId: number
  added: boolean
  piecesIn: number
}

export function getBookBinderStandings(bookId: number): Promise<BookBinderStanding[]> {
  return apiGet<BookBinderStanding[]>(`/api/binders/book-standings?bookId=${bookId}`)
}

/** Binders in the sidebar's order: your pins in your order, then the rest
 * by last opened (newest first, never opened last), then by name. */
export function bindersInSidebarOrder(binders: Binder[]): Binder[] {
  const pinned = binders
    .filter((b) => b.pinPosition !== null)
    .sort((a, b) => a.pinPosition! - b.pinPosition!)
  const rest = binders
    .filter((b) => b.pinPosition === null)
    .sort(
      (a, b) =>
        (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '') || a.name.localeCompare(b.name),
    )
  return [...pinned, ...rest]
}
