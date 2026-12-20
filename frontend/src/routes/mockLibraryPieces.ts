// The Piece Library mockup's fixture pieces, shared with the Binder Details
// mockup (which shows a binder's share of them). Mockup data only: never
// imported by a real page.

export interface MockPiece {
  id: number
  title: string
  composer: string
  key: string
  instrument: string
  sheetType: string
  userTags: string[]
  favorite: boolean
  // sourceBookId is optional on a real Piece (design doc §3/§5 — a piece
  // with no book at all is a normal, first-class case, not an edge case
  // to special-case around, e.g. a single downloaded score). true here
  // stands in for that "no sourceBookId" case, mirroring the real field's
  // absence rather than naming a book.
  bookless: boolean
  hasImslpNumber: boolean
  // Annotated by this account: marked in the Sheet Viewer, or notes written
  // on it (the real filter counts each account's own).
  hasAnnotations: boolean
  practiceStatus: 'Want to Learn' | 'Learning' | 'Stalled' | 'Learned'
  // Drives PageCycleControl in the list view — that control renders
  // nothing at all for a pageCount of 1 (the common single-page-upload
  // case), so most fixture pieces stay at 1 and a couple get a real
  // multi-page count instead, to actually demonstrate the control rather
  // than have it silently never appear anywhere in this mockup.
  pageCount: number
  // Real composition years for the real pieces this fixture names — one
  // piece (Autumn Leaves) deliberately left blank to demonstrate the "Year
  // Written" sort's own blanks-always-trail rule, mirroring the real
  // backend's pieceSortColumns (internal/handlers/search.go).
  yearWritten: string
}

// Deliberately mixed, same "stress the edges" habit as this app's other
// mockup fixtures: spans every facet type, includes a couple of pieces
// sharing values (so filter counts are meaningfully > 1 somewhere) and a
// couple of loners (so a filter can meaningfully narrow to 1).
//
// Key spelling matches this app's real convention exactly, not just the
// symbol: Unicode ♯/♭ (never a hyphenated word or ASCII '#'/'b'), and the
// simpler-accidental-count enharmonic spelling for the five black-key
// pitches — see migration 00010_key_naming_and_order.sql. That's why the
// Moonlight Sonata (piece 6) shows as "D♭ Minor," not the far more
// familiar "C♯ minor": the migration renamed C♯ Minor into D♭ Minor
// project-wide (fewer accidentals), with no separate C♯ Minor row left to
// pick instead — this fixture reflects what the real key list actually
// contains, not the spelling every musician would reach for by habit.
export const PIECES: MockPiece[] = [
  {
    id: 1,
    title: 'Album für die Jugend',
    composer: 'Schumann',
    key: 'A Minor',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: [],
    favorite: true,
    bookless: false,
    hasImslpNumber: true,
    hasAnnotations: true,
    practiceStatus: 'Learning',
    pageCount: 3,
    yearWritten: '1848',
  },
  {
    id: 2,
    title: 'Prelude in C',
    composer: 'Bach, J.S.',
    key: 'C Major',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: [],
    favorite: true,
    bookless: false,
    hasImslpNumber: true,
    hasAnnotations: false,
    practiceStatus: 'Learned',
    pageCount: 1,
    yearWritten: '1722',
  },
  {
    id: 3,
    title: 'Nocturne in E♭',
    composer: 'Chopin',
    key: 'D Major',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: ['Recital'],
    favorite: false,
    bookless: false,
    hasImslpNumber: true,
    hasAnnotations: true,
    practiceStatus: 'Learning',
    pageCount: 4,
    yearWritten: '1831',
  },
  {
    id: 4,
    title: 'Clair de lune',
    composer: 'Debussy',
    key: 'D Major',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: [],
    favorite: false,
    bookless: true,
    hasImslpNumber: false,
    hasAnnotations: false,
    practiceStatus: 'Want to Learn',
    pageCount: 5,
    yearWritten: '1905',
  },
  {
    id: 5,
    title: 'Waltz for Debby',
    composer: 'Evans',
    key: 'C Major',
    instrument: 'Piano',
    sheetType: 'Lead Sheet',
    userTags: ['Jazz'],
    favorite: false,
    bookless: false,
    hasImslpNumber: false,
    hasAnnotations: false,
    practiceStatus: 'Learned',
    pageCount: 1,
    yearWritten: '1956',
  },
  {
    id: 6,
    title: 'Moonlight, I.',
    composer: 'Beethoven',
    key: 'D♭ Minor',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: ['Recital'],
    favorite: false,
    bookless: false,
    hasImslpNumber: true,
    hasAnnotations: true,
    practiceStatus: 'Learning',
    pageCount: 2,
    yearWritten: '1801',
  },
  {
    id: 7,
    title: 'Air on the G String',
    composer: 'Bach, J.S.',
    key: 'D Major',
    instrument: 'Violin',
    sheetType: 'Duet',
    userTags: [],
    favorite: false,
    bookless: true,
    hasImslpNumber: false,
    hasAnnotations: false,
    practiceStatus: 'Want to Learn',
    pageCount: 1,
    yearWritten: '1731',
  },
  {
    id: 8,
    title: 'Gymnopédie No. 1',
    composer: 'Satie',
    key: 'A Minor',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: [],
    favorite: true,
    bookless: true,
    hasImslpNumber: false,
    hasAnnotations: false,
    practiceStatus: 'Learned',
    pageCount: 1,
    yearWritten: '1888',
  },
  {
    id: 9,
    title: 'Autumn Leaves',
    composer: 'Kosma',
    key: 'G Minor',
    instrument: 'Piano',
    sheetType: 'Lead Sheet',
    userTags: ['Jazz'],
    favorite: false,
    bookless: false,
    hasImslpNumber: false,
    hasAnnotations: false,
    practiceStatus: 'Want to Learn',
    pageCount: 1,
    yearWritten: '',
  },
  {
    id: 10,
    title: 'Sonata No. 8 "Pathétique," II.',
    composer: 'Beethoven',
    key: 'A♭ Major',
    instrument: 'Piano',
    sheetType: 'Solo Piece',
    userTags: ['Recital'],
    favorite: true,
    bookless: false,
    hasImslpNumber: true,
    hasAnnotations: false,
    practiceStatus: 'Stalled',
    pageCount: 3,
    yearWritten: '1798',
  },
]
