// Mirrors the backend's JSON wire types (internal/api/dto.go,
// internal/models). Keeping these in sync by hand is the main defense
// against frontend/backend drift called out in CLAUDE.md > Frontend —
// when a backend response shape changes, this file changes with it.

export interface Tag {
  id: number
  name: string
}

/** GET /api/practice-statuses' own shape — like Tag, plus iconKey
 * (migration 00026): null for anything but the five seeded defaults, which
 * User Settings' own PRACTICE_STATUS_ICON_COMPONENTS map keys by. Durable
 * and rename-proof by construction (renaming a status only ever changes
 * `name` server-side, never `icon_key`). */
export interface PracticeStatusItem extends Tag {
  iconKey: 'want_to_learn' | 'learning' | 'learned' | 'stalled' | 'dropped' | null
}

/** A book-inheritable string field, resolved to its effective value. */
export interface EffectiveField {
  value: string
  inherited: boolean
}

/** Same fallback, for a single-value tag reference (sheetType). */
export interface EffectiveTagRef {
  value: Tag | null
  inherited: boolean
}

/** Same fallback, for a many-to-many tag reference (instruments). */
export interface EffectiveTagRefs {
  values: Tag[]
  inherited: boolean
}

/** Same fallback as EffectiveField, for an integer field (Public Domain
 * Badge feature's copyrightYear). */
export interface EffectiveIntField {
  value: number | null
  inherited: boolean
}

/** Same fallback as EffectiveField, for a boolean field (US renewal
 * follow-up's copyrightRenewed) — value is a plain boolean, not
 * nullable: "neither the piece nor its book has one set" resolves to
 * false (not renewed), not a third null state, by direct product
 * decision. */
export interface EffectiveBoolField {
  value: boolean
  inherited: boolean
}

/** The real badge states (Public Domain Badge feature) — fixed, law-derived
 * categories, never user-extensible. `possiblyPublicDomain` (US renewal
 * follow-up) is a lower-confidence sibling of `likelyPublicDomain`,
 * computed-only (never an explicit pick): en-US, a Copyright Year in
 * 1923-1963 (the window where a work's term actually depended on a renewal
 * filing), and no confirmed renewal — meaning the PD conclusion rests on an
 * *assumed* non-renewal default rather than a confirmed fact. */
export type CopyrightStatus =
  'publicDomain' | 'copyleft' | 'likelyPublicDomain' | 'possiblyPublicDomain' | 'inCopyright'

/**
 * Piece.copyrightStatus's wire shape — can't reuse plain EffectiveField
 * like copyrightHolder/copyrightSlug do, because the badge's displayed
 * status is never just "the piece's own pick, else the book's": it's that
 * pick corrected forward by a live calculation (backend:
 * repo.ResolveCopyrightStatus). value/inherited are the raw explicit pick
 * (same shape/meaning as every other EffectiveField — what the Edit Piece
 * dropdown should show as "currently selected" before considering the
 * calculation, "" when nothing's picked anywhere); effective is the final
 * status the badge and citation actually use, always one of the four real
 * values, never blank; expiryYear is the algorithm's own computed
 * term-expiry year (for the "as of {year}" tooltip), null when not
 * computable.
 */
export interface CopyrightStatusField {
  value: CopyrightStatus | ''
  inherited: boolean
  effective: CopyrightStatus
  expiryYear: number | null
}

// Was a closed 5-value union; Practice Status became a real, per-user
// renameable/creatable table back in migration 00025 (repo.PracticeStatus),
// so a piece's own practiceStatus is genuinely just whatever that status is
// currently named — no longer a fixed enum. A plain string alias, kept
// (rather than dropped entirely) so every existing `PracticeStatus | null`
// annotation stays meaningful without a mechanical find/replace across the
// app. Found via a real crash: PracticeStatusIcon.tsx's old
// Record<PracticeStatus, …> lookup threw outright on a renamed status,
// since TypeScript trusted this type's stale closed-set promise.
export type PracticeStatus = string

/**
 * A Person credit (composer/arranger overhaul, migration 00020) — see
 * PersonResponse (internal/api/dto.go). "Should be very minimal" per the
 * original brief: Name/Bio/BirthYear/DeathYear plus an optional custom
 * portrait (mirrors Book's own hasCustomCover/coverImageHash pair) and a
 * pieceCount for the People Library's own listing/default filter.
 */
export interface Person {
  id: number
  name: string
  bio: string | null
  birthYear: number | null
  deathYear: number | null
  hasCustomPortrait: boolean
  portraitImageHash: string | null
  pieceCount: number
  // Of those pieces, how many credit them as composer / as arranger
  // (a piece crediting both counts in each), and books crediting them.
  composerCount: number
  arrangerCount: number
  bookCount: number
  createdAt: string
}

export interface PersonCreateRequest {
  name: string
  birthYear?: number | null
  deathYear?: number | null
}

export interface PersonWriteRequest {
  name: string
  bio?: string | null
  birthYear?: number | null
  deathYear?: number | null
}

export interface PersonSplitRequest {
  replacementNames: string[]
}

export interface Piece {
  id: number
  title: string
  // Composer/Arranger (composer/arranger overhaul, migration 00020) are
  // ordered many-to-many now — same EffectiveTagRefs wire shape
  // Instruments already used, not a plain EffectiveField string. Each
  // Tag here is a Person's {id, name} — full Person detail (bio/years/
  // portrait) isn't included, since display sites only ever need the name.
  composer: EffectiveTagRefs
  /** Book-inheritable (backend: ResolveEffective). */
  arranger: EffectiveTagRefs
  favorite: boolean
  workOpusNumber: EffectiveField
  /** Many-to-many, not book-inheritable — a piece can genuinely be written
   * in more than one key (e.g. a piece that modulates, or a medley). */
  keys: Tag[]
  sheetType: EffectiveTagRef
  publisher: EffectiveField
  publisherId: EffectiveField
  yearWritten: EffectiveField
  description: EffectiveField
  userNotes: string | null
  userTags: Tag[]
  /** Your tags on the piece's book, which the piece carries too — read-only
   * here, set on the book (one the piece has of its own isn't repeated). */
  bookUserTags: Tag[]
  practiceStatus: PracticeStatus | null
  imslpNumber: EffectiveField
  instruments: EffectiveTagRefs
  sourceBookId: number | null
  sourceBookTitle?: string
  sourcePageStart: number | null
  sourcePageEnd: number | null
  duration: number | null
  bpm: number | null
  measureCount: number | null
  beatsPerMeasure: number | null
  fileHash: string
  pageCount: number
  /** Which rendered page is used as this piece's Library card thumbnail
   * (design doc §14 addition) — user-selectable from the Piece Details page,
   * defaults to 1. */
  thumbnailPage: number
  /** Manage Pages: pages at the start and end the Sheet Viewer and the Set
   * PDF skip (lib/sheetViewerSpreads.ts' shownRange gives the rest). */
  skipStart: number
  skipEnd: number
  /** Trim Margins: each trimmed page's frame, as shares of the page
   * (lib/sheetViewerTrim.ts), by page. Shared by everyone. */
  pageTrims: PageTrim[]
  /** Piece Preparation's Reset switched the trims off: the pages show
   * untrimmed, and Trim Margins starts from these frames. */
  pageTrimsOff: boolean
  /** Even Out Pages (lib/sheetViewerEvenOut.ts): how far each crooked page
   * is rotated, in degrees, clockwise when positive; and the space between
   * staff lines as a share of the page's height, for all pages and any page
   * measured on its own. Shared by everyone. */
  pageRotations: Record<number, number>
  noteSizes: NoteSizes
  // Public Domain Badge feature (migration 00022) — copyrightYear/Holder/
  // Slug are book-inheritable (same EffectiveField family as every other
  // such field); copyrightStatus additionally carries the *effective*
  // (computed/overridden) badge status — see CopyrightStatusField's own
  // doc comment for why it can't share the plain EffectiveField shape.
  copyrightYear: EffectiveIntField
  copyrightHolder: EffectiveField
  copyrightSlug: EffectiveField
  copyrightStatus: CopyrightStatusField
  /** US renewal follow-up — book-inheritable. Only ever shown/edited when
   * COPYRIGHT_REGION is en-US (see api/config.ts) and copyrightYear falls
   * in 1923-1963 (lib/usRenewalWindow.ts), but always present on the
   * wire like every other book-inheritable field. */
  copyrightRenewed: EffectiveBoolField
  createdAt: string
  updatedAt: string
}

export interface Book {
  id: number
  bookTitle: string
  // Composer/Arranger (composer/arranger overhaul, migration 00020):
  // ordered, plain Tag[] — no Effective* wrapper, since Book is the top of
  // the inheritance chain (nothing to fall back to), matching how
  // Instruments below already works for Book.
  composer: Tag[]
  /** Book-inheritable-source field — a Piece's own arranger falls back to
   * this. */
  arranger: Tag[]
  /** Renamed from yearWritten (Public Domain Badge feature, migration
   * 00022) — when this edition was published, not when the piece was
   * composed. Still book-inheritable to a Piece's own yearWritten,
   * unchanged. */
  yearPublished: string | null
  workOpusNumber: string | null
  sheetType: Tag | null
  publisher: string | null
  publisherId: string | null
  description: string | null
  imslpNumber: string | null
  /** Plain digits, no hyphens (backend: models.Book.ISBN) — hyphenated for
   * display via lib/isbn.ts's hyphenateISBN. */
  isbn: string | null
  instruments: Tag[]
  /** Your own tags on the book, which its pieces carry too. */
  userTags: Tag[]
  // Nullable (backend migration 00014) — a manually created book (Books
  // library view's "New Book" button) has no underlying file.
  originalFilename: string | null
  fileHash: string | null
  // True when a manually uploaded cover image (backend migration 00018)
  // overrides the derived first-page-of-PDF thumbnail — independent of
  // fileHash. Render an <img src={getBookCoverUrl(id, ...)}> when this OR
  // fileHash is set, the "No-File Cover" placeholder otherwise; the
  // backend resolves which source to actually serve.
  hasCustomCover: boolean
  // Exposed so getBookCoverUrl can be cache-busted — see that function's
  // own comment for why the URL needs a version key at all.
  coverImageHash: string | null
  importedAt: string
  pieceCount: number
  // Public Domain Badge feature (migration 00022) — plain fields, no
  // Effective* wrapper (Book is the inheritance root) and no computed/
  // "effective" variant (a Book has no live-computed default to fall back
  // to — needs an effective copyright year *and* composer death years,
  // both only reachable by resolving *through* Piece→Book inheritance,
  // which doesn't exist in the other direction).
  copyrightYear: number | null
  copyrightHolder: string | null
  copyrightSlug: string | null
  copyrightStatus: CopyrightStatus | null
  /** US renewal follow-up — plain nullable, same "no Effective* wrapper"
   * treatment as the four fields above. null means "not explicitly set
   * here," not "confirmed not renewed." */
  copyrightRenewed: boolean | null
}

/**
 * Books library view's "New Book" button submission shape — creates a
 * Book with no underlying file, distinct from the upload/import wizard
 * (which always requires a real PDF). Deliberately narrower than
 * BookWriteRequest: only the fields a book can meaningfully have before
 * any pieces exist to classify it by. Only bookTitle is required.
 */
export interface BookCreateRequest {
  bookTitle: string
  // Composers/Arrangers (composer/arranger overhaul, migration 00020):
  // ordered names, same full-replace-by-name convention as Instruments
  // elsewhere — resolved server-side via repo.FindOrCreatePerson. Arrangers
  // is included alongside Composers (unlike publisher/yearWritten below)
  // since ValidateBook requires one of composer/arranger — leaving it out
  // here would make that requirement satisfiable only via composer at
  // creation time.
  composers: string[]
  arrangers: string[]
  publisher?: string | null
  yearPublished?: string | null
  // Public Domain Badge feature: deliberately NOT included here — matches
  // this form's own existing "only what a book can meaningfully have
  // before any pieces exist" scope (already excludes sheet type/ISBN/
  // description/etc.). Set copyright fields afterward via the full Edit
  // Book form (BookWriteRequest) instead.
}

/**
 * Full-form submission shape for both the wizard's per-piece fill step and
 * the standalone piece edit menu (design doc §5, §15) — matches
 * api.PieceWriteRequest on the backend exactly. This is a wholesale
 * replace, not a sparse patch: omitting a field clears it, it does not
 * leave the existing value alone. Tag fields are names, not IDs
 * (Calibre-style pick-existing-or-type-new).
 */
export interface PieceWriteRequest {
  title: string
  // Composers/Arrangers (composer/arranger overhaul, migration 00020):
  // ordered names, same full-replace-by-name convention as Keys/
  // Instruments/UserTags below — resolved server-side via
  // repo.FindOrCreatePerson, preserving submission order as credit order.
  composers: string[]
  arrangers: string[]
  favorite: boolean
  workOpusNumber?: string | null
  keys: string[]
  sheetTypeName?: string | null
  publisher?: string | null
  publisherId?: string | null
  yearWritten?: string | null
  description?: string | null
  userNotes?: string | null
  instruments: string[]
  userTags: string[]
  practiceStatus?: PracticeStatus | null
  imslpNumber?: string | null
  /** Re-matches this piece to a different existing Book, or clears the
   * association (null) — same full-replace rule as every other field here.
   * Backend rejects a non-null id that doesn't reference a real Book
   * (VALIDATION_ERROR naming this field), rather than surfacing it as an
   * opaque 500 later. */
  sourceBookId?: number | null
  sourcePageStart?: number | null
  sourcePageEnd?: number | null
  /** Directly user-entered (mm:ss in the UI, seconds on the wire) — not
   * recomputed server-side from bpm/measureCount/beatsPerMeasure, a
   * deliberate deviation from design doc §3 (see CLAUDE.md > Frontend >
   * Computed fields). Omitting this on a write clears it, same full-replace
   * rule as every other field — every write-request builder must resend it
   * to preserve the current value, not just the ones that mean to change it. */
  duration?: number | null
  bpm?: number | null
  measureCount?: number | null
  beatsPerMeasure?: number | null
  // Public Domain Badge feature (migration 00022) — full-replace like
  // every other field here, book-inheritable.
  copyrightYear?: number | null
  copyrightHolder?: string | null
  copyrightSlug?: string | null
  copyrightStatus?: CopyrightStatus | null
  /** US renewal follow-up — full-replace like every other field here. */
  copyrightRenewed?: boolean | null
}

export interface BookWriteRequest {
  bookTitle: string
  composers: string[]
  arrangers: string[]
  yearPublished?: string | null
  workOpusNumber?: string | null
  sheetTypeName?: string | null
  publisher?: string | null
  publisherId?: string | null
  description?: string | null
  imslpNumber?: string | null
  /** Normalized server-side on save (handleUpdateBook's normalizeISBN) —
   * whatever punctuation/label is typed here, only digits (+ a possible
   * trailing check-digit X) are actually stored. */
  isbn?: string | null
  instruments: string[]
  /** Your own tags on the book, by name. Unlike every other field, leaving
   * it out keeps them as they are (the upload wizard doesn't edit tags). */
  userTags?: string[]
  // Public Domain Badge feature (migration 00022) — full-replace like
  // every other field here.
  copyrightYear?: number | null
  copyrightHolder?: string | null
  copyrightSlug?: string | null
  copyrightStatus?: CopyrightStatus | null
  /** US renewal follow-up — full-replace like every other field here. */
  copyrightRenewed?: boolean | null
}

export interface UploadBookResult {
  book: Book
  pageCount: number
  /** The file was uploaded before and its book is finished (it has pieces):
   * open it, never start the wizard over it. */
  imported: boolean
}

export interface ConfirmImportRequest {
  ranges: { start: number; end: number }[]
  pieces: PieceWriteRequest[]
  pageOffset: number
}

export interface ConfirmImportResult {
  pieces: Piece[]
}

/** GET /api/setlists' own per-row shape (internal/api/setlist.go's
 * SetlistSummaryResponse) — every total is computed server-side at read
 * time, never stored (design doc §13). effectiveArchived is the one to
 * actually branch UI on (worked out on every read, never written back, like
 * the Public Domain Badge's own copyrightStatus.effective) —
 * archived is the raw explicit flag alone. */
export interface Setlist {
  id: number
  name: string
  gigDate: string | null
  archived: boolean
  effectiveArchived: boolean
  entryCount: number
  /** The running time, a typical length assumed for any untimed entry
   * (internal/setlistduration); null only for an empty program. */
  totalDurationSeconds: number | null
  /** True when that total assumed any entry's length — shown as "~23:30". */
  durationEstimated: boolean
  totalPages: number
  /** The Setlists library card's running order: the first seven entries in
   * program order (internal/api/setlist.go's SetlistCardPage). */
  pages: SetlistCardPage[]
  createdAt: string
  updatedAt: string
}

/** One page of a Setlists library card's running order: a piece by its
 * thumbnail page and file hash, a custom entry by its name. */
export interface SetlistCardPage {
  kind: 'piece' | 'custom'
  pieceId?: number
  thumbnailPage?: number
  fileHash?: string
  name?: string
}

/** GET /api/setlists/{id}'s own piece-entry shape (SetlistPieceSummary) —
 * deliberately narrower than the full Piece type (no copyright/publisher/
 * IMSLP/etc, none of which a setlist row shows). */
export interface SetlistPieceSummary {
  id: number
  title: string
  /** Effective (book-inheritable) opus; '' when none. */
  workOpusNumber: string
  composer: Tag[]
  arranger: Tag[]
  keys: Tag[]
  duration: number | null
  pageCount: number
  /** The pages the Set PDF splices in (skipped pages left out). */
  firstPage: number
  lastPage: number
}

/** One row of a Setlist's own ordered "entries" (SetlistEntryResponse) —
 * either a real piece reference (kind: 'piece', piece set) or a freeform
 * custom row (kind: 'custom', customName set). displayNumber is computed
 * fresh on every read — null for a non-counting entry (the
 * common custom-entry case), never a stored/editable field. */
export interface SetlistEntry {
  id: number
  kind: 'piece' | 'custom'
  piece?: SetlistPieceSummary
  customName?: string
  customDurationSeconds?: number
  /** Shown under the entry (a piece's too); Markdown. */
  description?: string
  customCountsAsMusic: boolean
  role: string | null
  displayNumber: number | null
  /** A piece entry's practice status (yours: a setlist is its owner's);
   * absent when it has none, and on a custom entry. */
  practiceStatus?: string
}

/** GET /api/setlists/{id}'s full detail (SetlistResponse) — the summary
 * shape plus description and the ordered entries themselves. */
export interface SetlistDetail extends Setlist {
  description: string | null
  entries: SetlistEntry[]
}

export interface SetlistCreateRequest {
  name: string
  gigDate?: string | null
  description?: string | null
}

export interface SetlistUpdateRequest {
  name: string
  gigDate?: string | null
  description?: string | null
  archived: boolean
}

export interface SetlistEntryInput {
  pieceId?: number
  customName?: string
  customDurationSeconds?: number | null
  description?: string | null
  customCountsAsMusic?: boolean
  role?: string | null
}

/** GET /api/setlists/memberships — one row per (piece, setlist) pairing
 * across every setlist the calling user owns (repo.PieceSetlistMembership).
 * The one bulk fetch the "already in a setlist" indicator (grid/list cards,
 * Piece Details) and the Add to Setlist picker's own checked-state/remove
 * flow both need — entryId is what DELETE /api/setlists/{id}/entries/{entryId}
 * needs to address a removal, since a piece can legitimately repeat within
 * one setlist and there's no other way to name "this piece's
 * row in this setlist." */
export interface PieceSetlistMembership {
  pieceId: number
  setlistId: number
  setlistName: string
  entryId: number
  /** The setlist's effectiveArchived: the "in an upcoming set" indicator
   * counts only sets that aren't. */
  setlistArchived: boolean
}

/** Even Out Pages' settings (lib/sheetViewerEvenOut.ts): how far each
 * crooked page is rotated, and how large its notes are. */
export interface EvenOut {
  rotations: Record<number, number>
  sizes: NoteSizes
}

/** How large a piece's notes are printed: the space between two staff lines
 * as a share of the page's height, for all pages and any page measured on
 * its own. */
export interface NoteSizes {
  all: number | null
  pages: Record<number, number>
}

/** One page's Trim Margins frame: its edges as shares of the page, 0–1. */
export interface PageTrim {
  page: number
  left: number
  top: number
  right: number
  bottom: number
}
