// The binder mockups' fixture binders and their logic, shared by Binder
// Details and the Binders library (/mockup/binder-details,
// /mockup/binders-library). Mockup data only: never imported by a real page.

import { useSyncExternalStore } from 'react'
import type { SortDirection, SortField } from './PieceLibrarySample'
import {
  EMPTY_FILTERS,
  filterChipEntries,
  pieceMatches,
  type FilterState,
} from './mockLibraryFilters'
import { PIECES, type MockPiece } from './mockLibraryPieces'

// A smart binder's saved search: a search and filters. Its sort isn't part of
// it: every binder keeps the sort last used on its page.
export interface SavedQuery {
  search: string
  filters: FilterState
}

export type BinderSort = { field: SortField; direction: SortDirection }

export interface MockBinder {
  key: string
  name: string
  smart: SavedQuery | null
  // The sort last used on its page (a new smart binder starts on the sort the
  // view had when it was saved; a new manual one on the library's default).
  sort: BinderSort
  // Pieces added by hand (a manual binder's whole contents).
  added: number[]
  // Pieces a smart binder's search finds but you've removed.
  hidden: number[]
  // Whole books added by hand: each counts for every piece in it (MOCK_BOOKS'
  // keys), on top of a smart binder's matches.
  books?: string[]
  // Days since you last opened its page (null: never), for the library's
  // "Last opened" sort; and the order binders were made in, for "Date created".
  openedDaysAgo: number | null
  created: number
}

const withTags = (tags: Record<string, 'include' | 'exclude'>): FilterState => ({
  ...EMPTY_FILTERS,
  userTags: tags,
})

// The fixture's books: groups of the library mockup's pieces (its pieces carry
// only a bookless flag), for adding a whole book to a binder.
export interface MockBook {
  key: string
  title: string
  pieceIds: number[]
  // How many pieces it has where that's more than the fixture's pieces (the
  // Book Details and Books library mockups' books).
  pieceCount?: number
}

export const MOCK_BOOKS: MockBook[] = [
  { key: 'romantic', title: 'Romantic Piano Favorites', pieceIds: [1, 3] },
  { key: 'wtc', title: 'The Well-Tempered Clavier, Book 1', pieceIds: [2] },
  { key: 'real', title: 'The Real Book, Vol. 1', pieceIds: [5, 9] },
  { key: 'beethoven', title: 'Beethoven Piano Sonatas, Vol. 1', pieceIds: [6, 10] },
  // The Book Details mockup's book; its namesake piece is the fixture's 1.
  { key: 'album', title: 'Album für die Jugend', pieceIds: [1], pieceCount: 9 },
]

/** "9 pieces": how many pieces a book has. */
export function bookPiecesText(book: MockBook): string {
  const n = book.pieceCount ?? book.pieceIds.length
  return `${n} ${n === 1 ? 'piece' : 'pieces'}`
}

export const bookByKey = (key: string) => MOCK_BOOKS.find((b) => b.key === key)!

/** Every piece in the binder's added books. */
export function bookPieceIds(books: string[] | undefined): number[] {
  return (books ?? []).flatMap((k) => bookByKey(k).pieceIds)
}

export const BINDERS: MockBinder[] = [
  {
    key: 'recital',
    name: 'Recital Rep',
    smart: { search: '', filters: withTags({ Recital: 'include' }) },
    sort: { field: 'Title', direction: 'asc' },
    added: [4, 8],
    hidden: [10],
    books: ['real'],
    openedDaysAgo: 0,
    created: 3,
  },
  {
    key: 'sunday',
    name: 'Sunday Prelude',
    smart: null,
    sort: { field: 'Title', direction: 'asc' },
    added: [2, 7, 8],
    hidden: [],
    books: ['romantic'],
    openedDaysAgo: 2,
    created: 1,
  },
  {
    key: 'jazz',
    name: 'Jazz Standards',
    smart: { search: '', filters: withTags({ Jazz: 'include' }) },
    sort: { field: 'Title', direction: 'asc' },
    added: [],
    hidden: [],
    openedDaysAgo: 21,
    created: 2,
  },
  {
    key: 'wedding',
    name: 'Wedding Ceremony',
    smart: null,
    sort: { field: 'Date Added', direction: 'desc' },
    added: [7, 2, 4, 8],
    hidden: [],
    openedDaysAgo: 1,
    created: 5,
  },
  {
    key: 'jury',
    name: 'Jury Pieces',
    smart: null,
    sort: { field: 'Composer', direction: 'asc' },
    added: [1, 6, 3],
    hidden: [],
    openedDaysAgo: 7,
    created: 4,
  },
  {
    key: 'learn',
    name: 'Next to Learn',
    smart: { search: '', filters: { ...EMPTY_FILTERS, status: { 'Want to Learn': 'include' } } },
    sort: { field: 'Date Added', direction: 'desc' },
    added: [],
    hidden: [],
    openedDaysAgo: 30,
    created: 6,
  },
  {
    key: 'empty',
    name: 'Students, Beginner',
    smart: null,
    sort: { field: 'Date Added', direction: 'desc' },
    added: [],
    hidden: [],
    openedDaysAgo: 60,
    created: 7,
  },
  {
    key: 'nothing',
    name: 'Fake Book Tunes',
    smart: { search: 'fake book', filters: EMPTY_FILTERS },
    sort: { field: 'Title', direction: 'asc' },
    added: [],
    hidden: [],
    openedDaysAgo: null,
    created: 8,
  },
]

// Pinned to the top of the sidebar, in your order.
export const PINNED_DEFAULT = ['recital', 'sunday', 'jazz']

export function smartMatches(q: SavedQuery, p: MockPiece): boolean {
  if (!pieceMatches(p, q.filters)) return false
  if (q.search.trim() && !p.title.toLowerCase().includes(q.search.trim().toLowerCase()))
    return false
  return true
}

// What the binder holds: (its search's matches, pieces added by hand, or the
// pieces of books added by hand), less hidden ones.
export function binderPieces(b: MockBinder): MockPiece[] {
  const fromBooks = bookPieceIds(b.books)
  return PIECES.filter(
    (p) =>
      !b.hidden.includes(p.id) &&
      ((b.smart !== null && smartMatches(b.smart, p)) ||
        b.added.includes(p.id) ||
        fromBooks.includes(p.id)),
  )
}

// The binder's pieces in its own last-used sort (the library card's fanned
// pages are its first three). Title ignores a leading article, as the app's does.
export function binderPiecesSorted(b: MockBinder): MockPiece[] {
  const bare = (t: string) => t.replace(/^(a|an|the)\s+/i, '')
  const key = (p: MockPiece): string | number => {
    switch (b.sort.field) {
      case 'Title':
        return bare(p.title)
      case 'Composer':
        return p.composer
      case 'Year Written':
        return p.yearWritten || '9999'
      default:
        return p.id
    }
  }
  const sorted = [...binderPieces(b)].sort((x, y) => {
    const a = key(x)
    const c = key(y)
    return typeof a === 'number' && typeof c === 'number'
      ? a - c
      : String(a).localeCompare(String(c))
  })
  return b.sort.direction === 'desc' ? sorted.reverse() : sorted
}

// "Smart: Recital, not Learned" (the Binder Details summary line, without Show).
export function summaryText(q: SavedQuery): string {
  const parts = [
    ...(q.search.trim() ? [`“${q.search.trim()}”`] : []),
    ...filterChipEntries(q.filters).map((e) =>
      e.state === 'exclude' ? `not ${e.label}` : e.label,
    ),
  ]
  return `Smart: ${parts.join(', ')}`
}

/** Binder Details' summary line: what's individually added, books counted
 * apart from pieces and never named ("1 book and 3 pieces individually
 * added", "3 individually added", "2 books individually added"); null for
 * nothing. */
export function addedText(books: number, pieces: number): string | null {
  const b = `${books} ${books === 1 ? 'book' : 'books'}`
  const p = `${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`
  if (books === 0) return pieces === 0 ? null : `${pieces} individually added`
  return `${pieces === 0 ? b : `${b} and ${p}`} individually added`
}

export function piecesText(n: number): string {
  return `${n} ${n === 1 ? 'piece' : 'pieces'}`
}

// The sidebar's Binders section: at most 5, either your pins (in your order)
// then the rest by last opened, or only your pins.
export const SIDEBAR_BINDER_CAP = 5
export type BinderListMode = 'pinnedFirst' | 'onlyPinned'

export function sidebarBinders(binders: MockBinder[], pins: string[], mode: BinderListMode) {
  const pinned = pins
    .map((k) => binders.find((b) => b.key === k))
    .filter((b): b is MockBinder => b !== undefined)
  if (mode === 'onlyPinned') return pinned.slice(0, SIDEBAR_BINDER_CAP)
  const rest = binders
    .filter((b) => !pins.includes(b.key))
    .sort(
      (a, b) =>
        (a.openedDaysAgo ?? Number.MAX_SAFE_INTEGER) - (b.openedDaysAgo ?? Number.MAX_SAFE_INTEGER),
    )
  return [...pinned, ...rest].slice(0, SIDEBAR_BINDER_CAP)
}

// Every binder in the sidebar's order, uncapped: your pins, then the rest by
// last opened (Add to Binder lists them this way).
export function bindersInOrder(binders: MockBinder[], pins: string[]): MockBinder[] {
  const pinned = pins
    .map((k) => binders.find((b) => b.key === k))
    .filter((b): b is MockBinder => b !== undefined)
  const rest = binders
    .filter((b) => !pins.includes(b.key))
    .sort(
      (a, b) =>
        (a.openedDaysAgo ?? Number.MAX_SAFE_INTEGER) - (b.openedDaysAgo ?? Number.MAX_SAFE_INTEGER),
    )
  return [...pinned, ...rest]
}

// Where a piece stands in a binder: added by hand, found by a smart binder's
// saved search, in through a book added to it, hidden there, or not in it.
export type BinderStanding = 'added' | 'matched' | 'viaBook' | 'hidden' | 'none'

export function standingIn(b: MockBinder, p: MockPiece): BinderStanding {
  if (b.hidden.includes(p.id)) return 'hidden'
  if (b.added.includes(p.id)) return 'added'
  if (b.smart && smartMatches(b.smart, p)) return 'matched'
  if (bookPieceIds(b.books).includes(p.id)) return 'viaBook'
  return 'none'
}

// Add to Binder's checkbox: unticking a piece the search found hides it
// there; ticking a hidden one shows it again; otherwise it adds or takes back.
// A piece in through its book (4C of
// https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD) shows an empty box: a
// click adds it individually, so it stays if the book goes; unticking that
// puts it back to being in through its book.
export function toggledStanding(
  s: BinderStanding,
  smartMatch: boolean,
  inBook = false,
): BinderStanding {
  const unadded = smartMatch ? 'matched' : inBook ? 'viaBook' : 'none'
  if (s === 'matched') return 'hidden'
  if (s === 'hidden') return unadded
  if (s === 'added') return unadded
  return 'added'
}

// Your pinned binders, shared by every binder mockup for the visit (the
// sidebar, the Binders library, Binder Details), so a pin or a reorder made
// on one shows on the others, as the app's one stored list would.
let pinsNow: string[] = PINNED_DEFAULT
const pinListeners = new Set<() => void>()
function subscribePins(listener: () => void) {
  pinListeners.add(listener)
  return () => pinListeners.delete(listener)
}
export function setPinnedBinders(next: string[] | ((pins: string[]) => string[])) {
  pinsNow = typeof next === 'function' ? next(pinsNow) : next
  pinListeners.forEach((l) => l())
}
export function usePinnedBinders(): [string[], typeof setPinnedBinders] {
  return [useSyncExternalStore(subscribePins, () => pinsNow), setPinnedBinders]
}
