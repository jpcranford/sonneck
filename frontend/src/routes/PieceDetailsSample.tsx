import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { useMeasuredHeight } from '../hooks/useMeasuredHeight'
import { PIECE_PAGE_MAX_H } from '../lib/layout'
import { useKeepInView } from '../hooks/useKeepInView'
import { Link } from 'react-router-dom'
import {
  IconArrowLeft,
  IconArrowsDiagonal,
  IconBook2,
  IconCalendarPlus,
  IconCalendarCheck,
  IconChevronDown,
  IconCirclePlus,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconDice5,
  IconDotsVertical,
  IconEditFilled,
  IconDownload,
  IconExternalLink,
  IconEyeOff,
  IconFiles,
  IconHeart,
  IconHeartFilled,
  IconImageInPicture,
  IconMusic,
  IconPlayerPlay,
  IconPlaylistAdd,
  IconPlaylistFilled,
  IconRefresh,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import type { CopyrightStatus, PracticeStatus } from '../api/types'
import { copyToClipboard } from '../lib/clipboard'
import { formatDateOnly } from '../lib/dateOnly'
import { COPYRIGHT_BADGE_META, copyrightTooltipText } from '../lib/copyrightBadge'
import { AddToSetlistPicker, PracticeStatusStrip } from './AddToSetlistMockup'
import { InfoTooltip } from '../components/InfoTooltip'
import { ALL_MOCK_SETLISTS, isEffectivelyArchived } from '../lib/setlistsMockupFixture'
import { MarkdownText } from '../components/MarkdownText'
import { PracticeStatusIcon } from '../components/PracticeStatusIcon'
import { hyphenateISBN } from '../lib/isbn'
import { AddToBinderPicker } from './MockAddToBinder'
import { BinderCheckIcon, BinderPlusIcon } from './MockBinderIcons'
import {
  BINDERS,
  bindersInOrder,
  smartMatches,
  standingIn,
  toggledStanding,
  bookPieceIds,
  usePinnedBinders,
  type BinderStanding,
} from './mockBinders'
import { PIECES } from './mockLibraryPieces'
import { useMockupTitle } from '../lib/useMockupTitle'
import { shownRange } from '../lib/sheetViewerSpreads'
import { ManagePagesWindow } from './ManagePagesMockup'
import { EDIT_PIECE_KEYS, useShortcutBlocker, useShortcuts } from '../lib/shortcuts'
import { useDropToUploadBlocker } from '../lib/dropToUploadBlock'
import { PHONE_BUTTON, PHONE_CARET, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'

// ---------------------------------------------------------------------
// REFERENCE SAMPLE — unlinked from nav, not wired to the API. Ported
// straight from PiecePage.tsx (the real Piece Details page, §14) with
// hardcoded data standing in for real query results, so this stays a
// faithful, always-available reference for the complete design without
// needing a real piece seeded in the dev database. Visit
// /mockup/piece-details directly. Keep this in sync by hand whenever
// PiecePage.tsx's rendering
// changes — there's no shared component between them (a deliberate
// call: this file's whole reason to exist is being simple/self-contained,
// not a second data-fetching surface to keep correct).
//
// Interactive where it's safe to be (page cycling, disclosures, download
// dropdown, citation copy, favorite/thumbnail toggle) — but nothing here
// calls a real API. Edit (piece and book) stay inert/disabled: wiring the
// real EditPieceModal to this fake data could fire a real PATCH request
// against whatever ID happens to collide with this page's fake one.
// ---------------------------------------------------------------------

interface Tag {
  id: number
  name: string
}

// bookTitle and workOpusNumber deliberately kept as two separate fields
// (not "Album für die Jugend, Op. 68" baked into one title string) to
// exercise buildCitation's book-opus dedup logic (citation.go) the way
// it's actually meant to be used: the book's own opus number is a
// structured field the citation composes in, not free text a user has to
// remember to type into the title itself.
const sampleBook = {
  // Fake id, purely so the Source Book title can link to /books/1 like
  // the real page does — a harmless dead end if no book with that id
  // exists in whatever dev database this mockup happens to be viewed
  // against (shows the real "Book not found" state, not a bug).
  id: 1,
  bookTitle: 'Album für die Jugend',
  composer: 'Robert Schumann',
  // arranger/publisher are both never actually exercised in this fixture
  // (composer above is always set, and takes priority over both) — present
  // purely to mirror the real Book shape for bookComposerPart's fallback
  // chain and lib/formatBookMeta.ts's effectiveBookComposer.
  arranger: null as string | null,
  publisher: null as string | null,
  workOpusNumber: 'Op. 68',
  yearWritten: '1848',
  // Same value the piece's own (inherited) IMSLP no. row shows below —
  // not programmatically derived from it in this simplified fixture, but
  // narratively the same source. Drives the ISBN-vs-IMSLP substitution
  // right below: IMSLP always wins.
  imslpNumber: 'IMSLP04154' as string | null,
  // Stored digits-only, matching the backend (models.Book.ISBN) — hyphenated
  // for display via lib/isbn.ts's hyphenateISBN, same as the real page.
  // Currently hidden by imslpNumber above being set — see the book card's
  // own comment for why, and how to preview this instead.
  isbn: '9783795345352' as string | null,
}

// Book's own composer/arranger fallback chain for the Source Book card's
// meta line — composer+arranger fused ("Composer • arr. Arranger") when
// both are set, bullet-separated rather than comma to mirror how this same
// page shows a piece's own composer/arranger row above (see the JSX
// below). Arranger alone when composer is blank (composer-or-arranger
// means a Book can have neither/either), falling back further to
// publisher only when the book has neither (effectiveBookComposer's own
// existing pre-arranger fallback, lib/formatBookMeta.ts).
function bookComposerPart(book: typeof sampleBook): string | null {
  if (book.composer && book.arranger) return `${book.composer} • arr. ${book.arranger}`
  if (book.composer) return book.composer
  if (book.arranger) return `arr. ${book.arranger}`
  return book.publisher
}

// The book card's right-hand identifier slot shows either ISBN or IMSLP
// no. — never both. IMSLP always wins when both are set (same "IMSLP wins
// the fallback" rule buildCitation already applies to publisherId/ISBN in
// the citation string): "IMSLP #{number}" takes the ISBN's own slot rather
// than the ISBN just being hidden with nothing replacing it, since this is a
// single-line summary that always wants exactly one identifier shown, not
// a full field list like Book Details (where the row simply doesn't
// render at all — a details list has room to just omit a field, this
// slot doesn't have a second row to fall back to).
function bookIdentifierLabel(book: typeof sampleBook): string | null {
  if (book.imslpNumber) return `IMSLP #${book.imslpNumber.replace(/^\s*imslp[\s:#-]*/i, '')}`
  if (book.isbn) return hyphenateISBN(book.isbn)
  return null
}

// Deliberately mixes inherited and overridden book-inheritable fields —
// composer/sheetType/instruments/publisher/publisherId/yearWritten/
// imslpNumber are inherited (blank on the piece itself); workOpusNumber
// and description are the piece's own explicit values. Two keys, to show
// the multi-key pill rendering, not just the single-key case.
const samplePiece = {
  title: 'No. 9, Volksliedchen (Little Folk Song)',
  composer: { value: 'Robert Schumann', inherited: true },
  // Book-inheritable, matching the real API shape (backend: ResolveEffective).
  arranger: { value: 'Louis Köhler', inherited: false },
  favorite: true,
  workOpusNumber: { value: 'Op. 68, No. 9', inherited: false },
  keys: [
    { id: 1, name: 'A Minor' },
    { id: 2, name: 'C Major' },
  ] as Tag[],
  sheetType: { value: { id: 4, name: 'PVG Score' }, inherited: true },
  publisher: { value: 'G. Schirmer', inherited: true },
  publisherId: { value: 'HL50252950', inherited: true },
  yearWritten: { value: '1848', inherited: true },
  description: {
    value:
      "A short, wistful A-minor miniature from the Album — one of the more melancholy entries among the collection's otherwise sunny character pieces.\n\nOpens :mf:, then settles into a quieter dynamic through the middle section before returning to the opening theme.",
    inherited: false,
  },
  userNotes: 'Left hand voicing in m.9 keeps tripping me up — slow it down to 60bpm next time.',
  userTags: [{ id: 1, name: 'recital candidate' }] as Tag[],
  // Your tags on its book, carried read-only (PiecePage.tsx's bookUserTags).
  bookUserTags: [{ id: 2, name: 'romantic era' }] as Tag[],
  practiceStatus: 'Learning' as PracticeStatus | null,
  imslpNumber: { value: 'IMSLP04154', inherited: true },
  instruments: { values: [{ id: 1, name: 'Piano' }] as Tag[], inherited: true },
  sourceBookId: 1,
  sourcePageStart: 22,
  sourcePageEnd: 26,
  duration: 95,
  bpm: 88,
  measureCount: 35,
  beatsPerMeasure: 3,
  fileHash: 'e71c2f9b8a4d5e6f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f',
  // A title page before the music and a publisher's catalogue after it,
  // to try Manage Pages on.
  pageCount: 5,
  // Public Domain Badge feature — copyrightYear set (unlike before) so
  // the citation's copyright clause has a real year to show once the
  // preview toggle below lands on a clause-showing state. copyrightHolder
  // deliberately left blank — demonstrates the "falls back to effective
  // Publisher" citation rule every time the clause renders, rather than
  // needing a second fixture. copyrightSlug deliberately has no trailing
  // period, demonstrating the citation's own auto-appended one.
  copyrightYear: 1877 as number | null,
  copyrightHolder: null as string | null,
  copyrightSlug: 'First published in the 1877 Schirmer edition' as string | null,
  createdAt: '2026-06-02T14:12:03Z',
  updatedAt: '2026-08-16T09:41:17Z',
}

// Public Domain Badge feature — the badge's effective status has no real
// calculation engine to drive it here (this mockup has no
// Person.deathYear/region-table data model at all), so a small preview
// toggle (below, next to the "Reference sample" banner) stands in for it
// instead: pick any of the four states and both the badge AND the
// citation respond, live. Bare icon (no circle chip) + Grass green.
// CopyrightStatus itself is the real api/types.ts one (imported above),
// not a locally-duplicated copy.

// COPYRIGHT_BADGE_META/copyrightTooltipText now live in the shared
// lib/copyrightBadge.ts, imported above — real, non-markup, non-visual
// logic shared with PiecePage.tsx (the same "shared, not duplicated"
// treatment lib/formatPieceMeta.ts/lib/textCase.ts already get), not the
// usual mockup-vs-real duplication convention. MOCK_EXPIRY_YEAR stands in
// for what a real computeLikelyPublicDomain result would be for this
// piece's own fixture data (Schumann died 1856; EU life+70 → 1926, long
// since expired) — the shared metadata itself carries no expiryYear
// (that's real per-piece data in the real app, not a property of the
// status), so this mockup supplies its own single fixed value for the two
// PD-ish preview states.
const MOCK_EXPIRY_YEAR = 1926

// copyrightSlug gets an auto-appended period if it doesn't already end in
// one — same rule the copyright clause's own holder segment follows.
// Falls back to the literal "Public domain." when unset: a Public
// Domain/Likely Public Domain piece's citation still ends with its own
// copyright-details note (just never the
// "Copyright © {year} {holder}" part, which has nothing to assert once
// there's no copyright to attribute) rather than ending bare.
function publicDomainNote(slug: string | null): string {
  if (!slug) return 'Public domain.'
  return slug.endsWith('.') ? slug : `${slug}.`
}

// Matches buildCitation's current logic exactly (internal/handlers/
// citation.go), including: the arranger inline right after the title
// (", arr. Louis Köhler"), with the trailing year then being the
// arrangement year; the book's own "Op. 68"
// dropped from the book-title segment because it's already contained
// (spaces ignored) in the piece's own "Op. 68, No. 9"; and imslpNumber
// rendered as "IMSLP #04154" — note samplePiece.imslpNumber below
// deliberately keeps the old-style "IMSLP04154" raw value (prefix still
// baked in, as older stored data would have it) specifically to
// demonstrate that buildCitation strips it at render time regardless of
// what's actually stored. Also demonstrates: samplePiece.publisher
// ("G. Schirmer") is deliberately set but does NOT appear in the flat
// citation's own main segment below — imslpNumber being present
// suppresses publisher (and publisherId) from that segment entirely; it
// resurfaces only as the copyright clause's own holder-fallback (see
// COPYRIGHT_CLAUSE below), an independent rule. The trailing year (1848)
// stands in for effectiveArrangementYearWritten
// — this fixture's piece has no raw yearWritten of its own (only the
// already-inherited eff.yearWritten.value below), so it resolves via that
// same "1848" the book itself carries, same value the old (pre-
// restructuring) fused format already showed.
const FLAT_CITATION =
  'Robert Schumann, Album für die Jugend, "No. 9, Volksliedchen (Little Folk Song)" (Op. 68, No. 9), arr. Louis Köhler, IMSLP #04154, 1848.'
// Copyright Holder falls back to effective Publisher when unset (or to the
// arranger(s)/composer(s) when that publisher is "self-published") —
// samplePiece.copyrightHolder is null above, so this reads "G. Schirmer"
// (the piece's own effective publisher), not a blank.
// The trailing period on "edition" is auto-appended by the citation logic
// (copyrightSlug itself has none, per the fixture's own comment above).
const COPYRIGHT_CLAUSE =
  'Copyright ©\u00A01877 G. Schirmer. First published in the 1877 Schirmer edition.'
// The two-sentence "written / published" split — used only when a book
// is present AND the status shows a copyright
// clause (In Copyright, Copyleft). Public Domain/Likely Public Domain
// never use this structure (see sampleCitationFor below) — they keep the
// flat format, just with a different trailing note.
const TWO_SENTENCE_CITATION = `Robert Schumann, "No. 9, Volksliedchen (Little Folk Song)" (Op. 68, No. 9), arr. Louis Köhler, 1848. Published in Album für die Jugend, IMSLP #04154, 1848. ${COPYRIGHT_CLAUSE}`

function sampleCitationFor(status: CopyrightStatus): string {
  if (status === 'inCopyright' || status === 'copyleft') return TWO_SENTENCE_CITATION
  return `${FLAT_CITATION} ${publicDomainNote(samplePiece.copyrightSlug)}`
}

// The sample's first page is a title page and its last a publisher's
// catalogue; the pages between are music.
function SheetPagePlaceholder({ page, className }: { page: number; className?: string }) {
  const frame = <rect x="0.5" y="0.5" width="199" height="259" fill="#fffdf9" stroke="#e4e0d8" />
  const svg = (children: ReactNode) => (
    <svg
      viewBox="0 0 200 260"
      width={850}
      height={1105}
      className={className ?? `block h-auto w-auto max-w-full ${PIECE_PAGE_MAX_H}`}
      role="img"
      aria-label={`Page ${page} preview`}
    >
      {frame}
      {children}
    </svg>
  )
  if (page === 1)
    return svg(
      <g fontFamily="Georgia, serif" textAnchor="middle" fill="#3d362f">
        <text x="100" y="70" fontSize="15" letterSpacing="1.5">
          ALBUM
        </text>
        <text x="100" y="86" fontSize="8" fontStyle="italic">
          für die
        </text>
        <text x="100" y="104" fontSize="15" letterSpacing="1.5">
          JUGEND
        </text>
        <text x="100" y="124" fontSize="7">
          Op. 68
        </text>
        <line x1="80" x2="120" y1="138" y2="138" stroke="#8f857a" strokeWidth="0.6" />
        <text x="100" y="156" fontSize="9">
          Robert Schumann
        </text>
        <text x="100" y="232" fontSize="7" letterSpacing="1">
          G. SCHIRMER • NEW YORK
        </text>
      </g>,
    )
  if (page === samplePiece.pageCount)
    return svg(
      <g fontFamily="Georgia, serif" fill="#5c5349">
        <text x="100" y="30" fontSize="8" textAnchor="middle" letterSpacing="1">
          SCHIRMER&apos;S LIBRARY
        </text>
        {Array.from({ length: 20 }, (_, i) => (
          <g key={i}>
            <rect x="24" y={46 + i * 10} width={60 + ((i * 37) % 50)} height="3" fill="#c9c2b6" />
            <rect x="160" y={46 + i * 10} width="16" height="3" fill="#c9c2b6" />
          </g>
        ))}
      </g>,
    )
  return svg(
    <>
      <text
        x="100"
        y="26"
        textAnchor="middle"
        fontFamily="Georgia, serif"
        fontSize="9"
        fill="#5c5349"
      >
        Volksliedchen
      </text>
      {[55, 88, 121, 154, 187, 220].map((y) => (
        <g key={y} stroke="#c9c2b6" strokeWidth="0.5">
          {[0, 3.5, 7, 10.5, 14].map((offset) => (
            <line key={offset} x1="18" x2="182" y1={y + offset} y2={y + offset} />
          ))}
        </g>
      ))}
      <text
        x="184"
        y="248"
        textAnchor="end"
        fontFamily="Georgia, serif"
        fontSize="7"
        fill="#8f857a"
      >
        {page}
      </text>
    </>,
  )
}

// Marks a page Manage Pages skips (the Sheet Viewer leaves it out); the
// page itself stays at full strength here.
function SkippedBadge({ className = '' }: { className?: string }) {
  return (
    <span
      title="Skipped in the Sheet Viewer"
      className={`pointer-events-none flex items-center gap-1 rounded-full bg-scrim/80 px-2 py-1 text-xs text-white/90 shadow-md backdrop-blur-sm ${className}`}
    >
      <IconEyeOff size={13} />
      Skipped
    </span>
  )
}

// Lightbox for the page preview thumbnail — picked over an inline-expand
// variant and a slide-in side panel; this full-screen overlay won for
// matching the requested spec directly and for reusing the app's existing
// backdrop/close conventions almost as-is. Deliberately its own small
// component rather than reusing Modal.tsx: Modal is a bounded-width
// dialog with padded header/body/footer slots, not a full-bleed image
// viewer — forcing this into Modal would mean fighting that padding on
// every side rather than reusing it. Kept close to Modal's own backdrop
// treatment (bg-ink/NN + backdrop-blur-sm, click-target-is-currentTarget
// to close, Escape closes) so it still feels like the same app, just
// without Modal's mount/unmount fade choreography — not load-bearing for
// a design-approval mockup, and worth porting over from Modal.tsx
// verbatim (not reimplementing) once this is built for real.
function PageLightbox({
  page,
  pageCount,
  skipped,
  onClose,
  onPrev,
  onNext,
}: {
  page: number
  pageCount: number
  skipped: boolean
  onClose: () => void
  onPrev: () => void
  onNext: () => void
}) {
  // Drop-to-upload pauses while it's open, as in the real one.
  useDropToUploadBlocker(true)
  // Page shortcuts pause while the viewer is open, as in the real one.
  useShortcutBlocker(true)
  // 'fit' shows the whole page within the screen; 'actual' shows it
  // larger, in a scrollable box — this mockup's placeholder is a vector
  // SVG with no real pixel size to be "1:1" against, so 'actual' stands
  // in for what would be the real page image's true native size in the
  // real build. Resets to 'fit' on every page change, same as an image
  // viewer resetting zoom when you flip photos — done by remounting this
  // whole component on `key={page}` from the caller (React's own
  // recommended pattern for "reset state when a prop changes") rather
  // than an effect calling setState, which would just cause an extra
  // render for the same result.
  const [zoom, setZoom] = useState<'fit' | 'actual'>('fit')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft') onPrev()
      if (event.key === 'ArrowRight') onNext()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, onPrev, onNext])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/80 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {/* Upper-left of the popup itself, not the viewport corner — direct
          instruction. Same chip treatment (bg-scrim/80 + blur, white icon)
          as the page-cycle capsule below, so the whole feature reads as
          one piece. */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute top-6 left-6 flex size-10 items-center justify-center rounded-full bg-scrim/80 text-white shadow-md backdrop-blur-sm hover:bg-white/15 focus-visible:outline-accent-on-dark"
      >
        <IconX size={20} />
      </button>

      {/* Persistent, not hover-revealed (device-aware convention: this
          page's affordances are tap-triggered, never hover-dependent) —
          without this, "click the image to zoom" has no way to announce
          itself on a touch device that has no hover state at all. */}
      <div className="pointer-events-none absolute top-6 right-6 rounded-full bg-scrim/80 px-3 py-1.5 text-xs text-white/90 shadow-md backdrop-blur-sm">
        Click image to {zoom === 'fit' ? 'zoom in' : 'fit to screen'}
      </div>
      {skipped && <SkippedBadge className="absolute top-7 left-1/2 -translate-x-1/2" />}

      <button
        type="button"
        onClick={() => setZoom((z) => (z === 'fit' ? 'actual' : 'fit'))}
        aria-label={zoom === 'fit' ? 'Zoom in to actual size' : 'Zoom out to fit screen'}
        className={
          zoom === 'fit'
            ? 'flex max-h-[85dvh] max-w-[90vw] cursor-zoom-in items-center justify-center'
            : 'max-h-[85dvh] max-w-[90vw] cursor-zoom-out overflow-auto rounded-md'
        }
      >
        <div
          className={
            zoom === 'fit'
              ? 'w-[70vw] max-w-[440px] overflow-hidden rounded-md bg-paper-raised shadow-2xl sm:w-[420px]'
              : 'w-[820px] overflow-hidden rounded-md bg-paper-raised shadow-2xl'
          }
        >
          <SheetPagePlaceholder page={page} />
        </div>
      </button>

      {/* Same page-cycle capsule as the inline preview, carried into the
          overlay so you don't have to close the lightbox just to look at
          an adjacent page. */}
      {pageCount > 1 && (
        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-scrim/80 px-2 py-1 shadow-md backdrop-blur-sm">
          <button
            type="button"
            onClick={onPrev}
            disabled={page === 1}
            aria-label="Previous page"
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-accent-on-dark disabled:opacity-35"
          >
            <IconChevronLeft size={16} />
          </button>
          <span className="text-xs tabular-nums text-white/90">
            {page} / {pageCount}
          </span>
          <button
            type="button"
            onClick={onNext}
            disabled={page === pageCount}
            aria-label="Next page"
            className="flex size-7 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-accent-on-dark disabled:opacity-35"
          >
            <IconChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null) return null
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

// Kept in sync with PiecePage.tsx's real version — see that file's comment
// for the reasoning (built from the field's displayed value verbatim, not
// a re-derivation of the citation's own stripImslpPrefix logic).
function imslpReverseLookupUrl(imslpNumber: string): string {
  return `https://imslp.org/index.php?title=Special:ReverseLookup&action=submit&indexsearch=${encodeURIComponent(imslpNumber)}`
}

function InheritedNote({ compact }: { compact?: boolean }) {
  return (
    <InfoTooltip
      message="Inherited from book"
      ariaLabel="Why this value is shown"
      showPointerCursor={false}
      triggerClassName={
        compact
          ? 'text-[0.65rem] text-ink-soft/75'
          : 'rounded-full border border-border px-1.5 py-px text-[0.65rem] font-medium text-ink-soft/75'
      }
    >
      {compact ? '• inherited' : 'inherited'}
    </InfoTooltip>
  )
}

function EffectiveValue({ value, inherited }: { value: ReactNode; inherited: boolean }) {
  if (!value) return <span className="text-ink-soft/50">—</span>
  return (
    <span className="inline-flex items-center gap-1.5">
      {value}
      {inherited && <InheritedNote />}
    </span>
  )
}

function DetailRow({
  label,
  children,
  small,
  tight,
}: {
  label: ReactNode
  children: ReactNode
  small?: boolean
  tight?: boolean
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 ${tight ? 'py-0.5' : 'py-1.5'} ${small ? 'text-xs' : 'text-sm'}`}
    >
      <span className="shrink-0 text-ink-soft">{label}</span>
      <span className="text-right text-ink">{children}</span>
    </div>
  )
}

function ActionButton({
  icon,
  label,
  onClick,
  disabled,
  className = '',
}: {
  icon: ReactNode
  label: string
  onClick?: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`relative flex cursor-pointer items-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent disabled:opacity-50 disabled:hover:border-border ${className} ${PHONE_BUTTON}`}
    >
      <span data-hit aria-hidden="true" className="hit-area" />
      {icon}
      {label}
    </button>
  )
}

// The last day this fixture piece was marked practiced (Sheet Viewer).
const LAST_PRACTICED = '2026-10-12'

export function PieceDetailsSample() {
  useMockupTitle('Piece Details')

  const piece = samplePiece
  // The practice status, set from the header's pill (its strip popover).
  const [practiceStatus, setPracticeStatus] = useState<string | null>(piece.practiceStatus)
  const [statusOpen, setStatusOpen] = useState(false)
  const statusRef = useRef<HTMLDivElement>(null)
  const statusMenuRef = useRef<HTMLDivElement>(null)
  useDismiss(statusOpen, statusRef, () => setStatusOpen(false))
  useKeepInView(statusMenuRef, statusOpen)
  const book = sampleBook

  const [thumbnailPage, setThumbnailPage] = useState(2)
  // Manage Pages: pages the Sheet Viewer skips at the start and the end.
  const [skip, setSkip] = useState({ start: 1, end: 1 })
  // The preview opens on the thumbnail's page, or the first shown page when
  // that one is skipped. It still steps through every page of the file.
  const [page, setPage] = useState(() => {
    const { first, last } = shownRange(piece.pageCount, skip.start, skip.end)
    return thumbnailPage >= first && thumbnailPage <= last ? thumbnailPage : first
  })
  const [managePagesOpen, setManagePagesOpen] = useState(false)
  const shown = shownRange(piece.pageCount, skip.start, skip.end)
  const pageSkipped = (p: number) => p < shown.first || p > shown.last
  const [lightboxOpen, setLightboxOpen] = useState(false)
  // The two menus under the page (Download's caret and ⋯):
  // one open at a time, so opening one closes whichever else was open.
  const [openMenu, setOpenMenu] = useState<'download' | 'more' | null>(null)
  const toggleMenu = (menu: 'download' | 'more') =>
    setOpenMenu((open) => (open === menu ? null : menu))
  const downloadOpen = openMenu === 'download'
  const moreActionsOpen = openMenu === 'more'
  // A press outside the row, or Escape, closes whichever is open.
  const menuRowRef = useRef<HTMLDivElement>(null)
  useDismiss(openMenu !== null, menuRowRef, () => setOpenMenu(null))
  // The button row's height (one line, or two once it wraps on a phone)
  // sets how tall the page above it may be.
  const [measureRow, rowHeight] = useMeasuredHeight<HTMLDivElement>()
  const rowRef = useCallback(
    (el: HTMLDivElement | null) => {
      menuRowRef.current = el
      return measureRow(el)
    },
    [measureRow],
  )
  // On a phone the buttons wrap, so an open menu is slid back on screen.
  const openMenuRef = useRef<HTMLDivElement>(null)
  useKeepInView(openMenuRef, openMenu)
  const [favorite, setFavorite] = useState(piece.favorite)
  const [onPracticeList, setOnPracticeList] = useState(false)
  const [addToSetlistOpen, setAddToSetlistOpen] = useState(false)
  // Add to Binder (1A of https://claude.ai/artifact/RFV1bwvJwPRWLJfPbBYt1x):
  // this piece is the binder fixture's piece 1 (Album für die Jugend).
  const [addToBinderOpen, setAddToBinderOpen] = useState(false)
  const [pins] = usePinnedBinders()
  const [binderStandings, setBinderStandings] = useState<Record<string, BinderStanding>>(() => {
    const shared = PIECES.find((x) => x.id === 1)!
    return Object.fromEntries(BINDERS.map((b) => [b.key, standingIn(b, shared)]))
  })
  const inABinder = Object.values(binderStandings).some(
    (v) => v === 'added' || v === 'matched' || v === 'viaBook',
  )
  function toggleBinder(key: string) {
    const b = BINDERS.find((x) => x.key === key)!
    const shared = PIECES.find((x) => x.id === 1)!
    const smartMatch = b.smart !== null && smartMatches(b.smart, shared)
    const inBook = bookPieceIds(b.books).includes(shared.id)
    setBinderStandings((all) => ({
      ...all,
      [key]: toggledStanding(all[key], smartMatch, inBook),
    }))
  }
  // Starts already in one setlist, fixture-only — demonstrates the "this
  // piece is already in a setlist" indicator next to the favorite heart
  // without needing an extra click first.
  // Starts in two setlists (not just one) so the InfoTooltip below
  // demonstrates the real "In X, Y" multi-setlist joined message, not just
  // the single-name case.
  const [pieceSetlistIds, setPieceSetlistIds] = useState<string[]>(['1', '2'])
  // In a set that isn't archived (undated sets count).
  const inUpcomingSet = pieceSetlistIds.some((id) => {
    const set = ALL_MOCK_SETLISTS.find((s) => s.id === id)
    return set && !isEffectivelyArchived(set)
  })
  const [replaceConfirming, setReplaceConfirming] = useState(false)
  // Simulated version of PiecePage.tsx's replaceMutation.isPending state —
  // there's no real upload here, but the progress-bar UI itself is part of
  // the design this file exists to keep a faithful reference for, so
  // "Choose File…" below fakes a short progress ramp instead of just
  // closing the confirm box outright.
  const [replacePending, setReplacePending] = useState(false)
  const [replaceProgress, setReplaceProgress] = useState(0)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [tempoOpen, setTempoOpen] = useState(false)
  const [copyToast, setCopyToast] = useState<{ x: number; y: number } | null>(null)
  // Public Domain Badge feature — mockup-only preview control (see
  // COPYRIGHT_BADGE_META's own comment above); drives both the badge and
  // the citation string below. Starts on Likely Public Domain, the state
  // this piece's own (fake) 1877 copyright year + Schumann's 1856 death
  // would actually compute to under the EU life+70 rule.
  const [copyrightPreview, setCopyrightPreview] = useState<CopyrightStatus>('likelyPublicDomain')
  const replaceFileInputRef = useRef<HTMLInputElement>(null)

  function handleCopy(text: string, event: MouseEvent) {
    const { clientX: x, clientY: y } = event
    void copyToClipboard(text).then((copied) => {
      if (!copied) return
      setCopyToast({ x, y })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }

  function handleCopyCitation(event: MouseEvent) {
    handleCopy(sampleCitationFor(copyrightPreview), event)
  }

  // Same keyboard shortcuts as the real PiecePage.tsx (lib/shortcuts.ts).
  // Edit Piece is disabled in this mockup and Download PDF does nothing,
  // so E and D match them.
  const citationButtonRef = useRef<HTMLButtonElement>(null)
  useShortcuts(
    [
      { key: 'e', label: 'Edit piece', enabled: false, run: () => {} },
      {
        key: 'l',
        label: 'Toggle favorite',
        run: () => setFavorite((f) => !f),
      },
      { key: 'p', label: 'Open the page viewer', run: () => setLightboxOpen(true) },
      { key: 'd', label: 'Download PDF', run: () => {} },
      { key: 'a', label: 'Download PDF + Annotations', run: () => {} },
      { key: 's', label: 'Add to setlist', run: () => setAddToSetlistOpen(true) },
      {
        key: 'c',
        label: 'Copy citation',
        run: () => {
          const rect = citationButtonRef.current?.getBoundingClientRect()
          if (!rect) return
          void copyToClipboard(sampleCitationFor(copyrightPreview)).then((copied) => {
            if (!copied) return
            setCopyToast({ x: rect.left + rect.width / 2, y: rect.top })
            window.setTimeout(() => setCopyToast(null), 1200)
          })
        },
      },
    ],
    { title: 'Piece Details', reference: { title: 'In Edit Piece', rows: EDIT_PIECE_KEYS } },
  )

  function simulateReplace() {
    setReplaceConfirming(false)
    setReplacePending(true)
    setReplaceProgress(0)
    const interval = window.setInterval(() => {
      setReplaceProgress((p) => {
        const next = p + 20
        if (next >= 100) {
          window.clearInterval(interval)
          window.setTimeout(() => setReplacePending(false), 400)
          // A new file shows every page again.
          setSkip({ start: 0, end: 0 })
          return 100
        }
        return next
      })
    }, 120)
  }

  return (
    // py- (not pt-only), kept in sync with PiecePage.tsx's real fix — see
    // that file's comment: this page had no bottom padding at all, so a
    // long citation string ran flush into the app footer.
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-6 md:px-8">
      {/* Edit Piece promoted from an icon-only button next to the title
          (still visible there in PiecePage.tsx as of this writing — port
          the same move over once approved) to a proper labeled button in
          this top toolbar row, matching the Title Case + icon+label
          treatment every other action button on this page already uses
          (Download PDF, Replace File, Use Page as Thumbnail) rather than
          being the one icon-only, unlabeled control on the whole page. */}
      {/* flex-wrap: at phone widths, "Back to Library" and the button group
          no longer fit on one row even with nothing wrapping internally
          (measured: 125px + 227px + 16px gap > the 311px content area
          available once the sidebar's collapsed rail is accounted for) —
          without this, items-center's default nowrap instead lets "Back to
          Library" break mid-phrase and lets "Edit Piece" wrap inside its
          own button, growing it much taller than its icon-only siblings.
          The row itself wraps instead: the back link gets its own line,
          the button group (whitespace-nowrap below, fits its line on its
          own) drops to a second line, left-aligned. */}
      <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        {/* Label reads "Back to Library" (matching PiecePage.tsx's real
            copy, the whole point of this page being a visual reference)
            but actually routes to /mockup, not "/" — every mockup's Back
            control returns to the mockup index rather than wherever the
            label implies, so browsing mockups never leaks into real app
            routes/state. */}
        <Link
          to="/mockup"
          className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
        >
          <span data-hit aria-hidden="true" className="hit-area" />
          <IconArrowLeft size={24} />
          Back to Library
        </Link>
        <div className="ml-auto flex items-center gap-2 touch:gap-3">
          {/* Delete Piece, icon-only, leftmost in the group, divider after
              it separating it from Random Piece/Edit Piece. The same
              destructive action already reachable via right-click on a
              library card (PieceContextMenu's "Delete Piece"), also given a
              direct entry point from the page itself. Permanently red
              (text-danger, matching ContextMenu's own destructive-item
              color exactly — that color is always-on there too, not a
              hover-only reveal), not red-on-hover. Disabled here like
              Random Piece/Edit Piece below: this fixture has nothing real
              to delete. */}
          <button
            type="button"
            disabled
            aria-label="Delete Piece"
            title="Delete Piece"
            className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger disabled:opacity-50 disabled:hover:border-border ${PHONE_SQUARE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconTrash size={18} />
          </button>
          <span aria-hidden="true" className="h-6 w-px bg-border" />
          {/* Icon-only, no label — a "roll again" action, kept visually
              distinct from Edit Piece rather than styled as another labeled
              action of the same kind. No real library to pick from in this
              fixture-data mockup, so disabled here the same as Edit Piece
              is on this page — real build (PiecePage.tsx) wires it live. */}
          <button
            type="button"
            disabled
            aria-label="Random Piece"
            title="Random Piece"
            className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent disabled:opacity-50 ${PHONE_SQUARE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconDice5 size={18} />
          </button>
          {/* Add to Setlist (decision 2) — one of this feature's three
              add-to-setlist entry points (the others: the Library
              grid/list card's own context menu, and the Setlist page's
              own bulk "Add pieces" picker). A direct correction, same
              round: moved here — the top toolbar, not the lower
              Play/Download button row — since this action is about the
              piece as a whole, the same category as Delete/Edit right next
              to it, not a file/playback action. Positioned immediately to
              the left of Edit Piece (a second direct correction) — both
              are "editing/organizing the piece" actions, grouped together
              with no divider between them. Its popover is the exact same
              AddToSetlistPicker the Library grid/list cards use (imported,
              not hand-copied a second time — a direct instruction this
              round overriding this feature's own earlier "share only the
              data, not the component" plan), anchored under this specific
              button via the wrapping relative div rather than spanning
              the whole toolbar's width. */}
          {/* Add to Binder: right before Add to Setlist, both "organize this
              piece" actions. Green while the piece is in any binder (added,
              or found by a smart binder's search), as the setlist button is
              for an upcoming set. */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setAddToBinderOpen((o) => !o)}
              aria-label={inABinder ? 'In a binder. Add to Binder' : 'Add to Binder'}
              title={inABinder ? 'In a binder • Add to Binder' : 'Add to Binder'}
              className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised hover:border-accent ${inABinder ? 'text-accent' : 'text-ink'} ${PHONE_SQUARE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              {inABinder ? <BinderCheckIcon size={18} /> : <BinderPlusIcon size={18} />}
            </button>
            {addToBinderOpen && (
              <AddToBinderPicker
                binders={bindersInOrder(BINDERS, pins)}
                standings={binderStandings}
                onToggle={toggleBinder}
                onClose={() => setAddToBinderOpen(false)}
                pieceId={1}
              />
            )}
          </div>
          <div className="relative">
            {/* It also shows whether the piece is in an upcoming set (one
                that isn't archived; undated sets count): its calendar-plus
                turns into a green calendar-check, as the Practice List and
                heart icons turn green when on (option A of a side-by-side,
                https://claude.ai/artifact/LHvR41GDAtnmKMsvSRXmNs). It
                replaced a separate calendar indicator in the title row. */}
            <button
              type="button"
              onClick={() => setAddToSetlistOpen((o) => !o)}
              aria-label={inUpcomingSet ? 'In an upcoming set. Add to Setlist' : 'Add to Setlist'}
              title={inUpcomingSet ? 'In an upcoming set • Add to Setlist' : 'Add to Setlist'}
              className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised hover:border-accent ${inUpcomingSet ? 'text-accent' : 'text-ink'} ${PHONE_SQUARE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              {inUpcomingSet ? <IconCalendarCheck size={18} /> : <IconCalendarPlus size={18} />}
            </button>
            {addToSetlistOpen && (
              <AddToSetlistPicker
                allSetlists={ALL_MOCK_SETLISTS}
                setlistIds={pieceSetlistIds}
                onToggle={(id) =>
                  setPieceSetlistIds((ids) =>
                    ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
                  )
                }
                onClose={() => setAddToSetlistOpen(false)}
              />
            )}
          </div>
          <ActionButton icon={<IconEditFilled size={16} />} label="Edit Piece" disabled />
        </div>
      </div>

      <div className="rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
        Reference sample — <span className="font-medium text-ink">Piece Details</span> (design doc
        §14). Not wired to real data; Edit is inert here on purpose.
      </div>

      {/* Public Domain Badge feature — mockup-only preview control, no
          equivalent in the real page (there, the badge is driven by
          ResolveEffective's live computation, not a click). Picking a
          state here updates both the badge below (in
          the Year written row) and the citation at the bottom of the
          page. */}
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border px-4 py-2 text-xs">
        <span className="font-medium text-ink-soft">Public domain badge preview:</span>
        {(Object.keys(COPYRIGHT_BADGE_META) as CopyrightStatus[]).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setCopyrightPreview(status)}
            className={`cursor-pointer rounded-full border px-2.5 py-1 ${
              copyrightPreview === status
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border text-ink-soft hover:text-ink'
            }`}
          >
            {COPYRIGHT_BADGE_META[status].label}
          </button>
        ))}
      </div>

      {/* Two columns from lg: (the page and its buttons on the left, the
          header and details on the right); one column below that, read
          header, then page and buttons, then details. Three grid items
          placed by order below lg: and by row and column from it; the
          preview spans both of the right column's rows. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-8">
        {/* ---- Preview column (§7/§14: dominates ~half the view) ---- */}
        <div
          style={{ '--row-h': rowHeight ? `${rowHeight}px` : undefined } as CSSProperties}
          className="order-2 flex flex-col gap-3 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1"
        >
          {/* Same always-full-width fix as PiecePage.tsx — kept in sync
              structurally even though this sample's SVG placeholder is
              always portrait-shaped by construction. */}
          {/* The frame hugs the page: at most 448px wide, and no taller
              than leaves the button row on screen too (PIECE_PAGE_MAX_H). */}
          <div className="relative mx-auto flex w-fit max-w-[min(28rem,100%)] items-center justify-center overflow-hidden rounded-lg border border-border bg-paper-raised shadow-sm">
            {/* Lightbox trigger — see PageLightbox's own comment for the
                alternatives this was chosen over. The whole thumbnail is
                clickable, not just a corner badge — the badge below is a
                discoverability hint, not the only hit target. */}
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label={`View page ${page} larger`}
              className="block cursor-zoom-in"
            >
              <SheetPagePlaceholder page={page} />
            </button>
            {pageSkipped(page) && <SkippedBadge className="absolute top-2.5 left-2.5" />}

            {/* Always-visible "view larger" hint, not a hover reveal —
                same device-aware reasoning as the lightbox's own zoom
                hint: this has to be discoverable by tap alone. Top-right
                since the page-cycle capsule already owns the bottom
                edge. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 right-2.5 flex items-center justify-center rounded-full bg-scrim/80 p-1.5 text-white shadow-md backdrop-blur-sm"
            >
              <IconArrowsDiagonal size={14} />
            </div>

            {/* Page cycle control, floating over the bottom edge of the
                preview itself rather than as a separate row underneath —
                kept in sync with PiecePage.tsx's real version. */}
            {piece.pageCount > 1 && (
              <div className="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-scrim/80 px-2 py-1 shadow-md backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  aria-label="Previous page"
                  className="flex size-6 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-accent-on-dark disabled:opacity-35"
                >
                  <IconChevronLeft size={14} />
                </button>
                <span className="text-xs tabular-nums text-white/90">
                  {page} / {piece.pageCount}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(piece.pageCount, p + 1))}
                  disabled={page === piece.pageCount}
                  aria-label="Next page"
                  className="flex size-6 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15 focus-visible:outline-accent-on-dark disabled:opacity-35"
                >
                  <IconChevronRight size={14} />
                </button>
              </div>
            )}
          </div>

          {lightboxOpen && (
            <PageLightbox
              key={page}
              page={page}
              pageCount={piece.pageCount}
              skipped={pageSkipped(page)}
              onClose={() => setLightboxOpen(false)}
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => Math.min(piece.pageCount, p + 1))}
            />
          )}

          <div
            ref={rowRef}
            className="flex flex-wrap items-center justify-center gap-2 touch:gap-3"
          >
            {/* Play (Sheet Viewer Phase 6): solid accent as the page's
                primary action; opens the Sheet Viewer mockup. Adding the
                piece to the Practice List is the list icon in the
                title row. Hidden without the
                practice permission in the real page. */}
            <Link
              to="/mockup/sheet-viewer"
              className={`relative flex cursor-pointer items-center gap-2 rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-sm text-white hover:bg-accent-fill/90 ${PHONE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              <IconPlayerPlay size={16} />
              Play
            </Link>

            {/* Download PDF — still matches the other buttons' bordered/
                paper-raised palette (not the accent-solid treatment Play
                now owns alone), but back to being a split button: the
                "Download PDF + Annotations" placeholder moved out of the
                overflow menu and back to its own dropdown here, per direct
                feedback — it reads more naturally as a *download variant*
                right next to the download action itself than buried among
                unrelated file actions. Hover feedback: a direct
                correction, twice — first an outer-wrapper
                `hover:border-accent` (highlighted the whole pill
                regardless of which segment was hovered, silently skipping
                the divider between them), now per-segment instead. Both
                buttons own a full border; the caret pulls `-ml-px` to
                overlap the label's own right border into one 1px seam at
                rest, and `hover:z-10` lifts whichever segment is hovered
                above its neighbor at that shared line before
                `hover:border-accent` recolors it — so the seam genuinely
                recolors from whichever side is actually hovered. Same fix
                ported to the real `PiecePage.tsx` and
                `SetlistDetailsMockup.tsx`'s own Download Set PDF copy.
                touch:mr-3: the caret's tap area reaches rightward past it. */}
            <div className="relative touch:mr-3">
              <div className="flex">
                <button
                  type="button"
                  className={`relative flex cursor-pointer items-center gap-2 rounded-l-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_BUTTON}`}
                >
                  <span data-hit aria-hidden="true" className="hit-area" />
                  <IconDownload size={16} />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => toggleMenu('download')}
                  aria-label="More download options"
                  className={`relative -ml-px flex cursor-pointer items-center justify-center rounded-r-md border border-border bg-paper-raised px-2 text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_CARET}`}
                >
                  <span data-hit aria-hidden="true" className="hit-area hit-area-start" />
                  <IconChevronDown size={16} />
                </button>
              </div>
              {downloadOpen && (
                <div
                  ref={openMenuRef}
                  className="absolute top-full left-0 z-10 mt-1 w-64 rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg"
                >
                  {/* The real page's item (PiecePage.tsx): the piece's PDF
                      with your Sheet Viewer marks as real annotations,
                      hidden colors left out. With nothing to export it
                      fades, its reason in the same note under it. Inert here. */}
                  <button
                    type="button"
                    className="block w-full cursor-pointer px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                  >
                    Download PDF + Annotations
                    <span className="block text-xs text-ink-muted italic">
                      Hidden colors are left out
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Consolidates the two remaining, less-frequent file actions
                behind one icon-only overflow button — same "kebab menu"
                convention as ContextMenu.tsx's own "More actions" trigger
                elsewhere in this app, rather than a fourth/fifth labeled
                button competing for space in this row. */}
            <div className="relative">
              <button
                type="button"
                onClick={() => toggleMenu('more')}
                aria-label="More actions"
                className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
              >
                <span data-hit aria-hidden="true" className="hit-area" />
                <IconDotsVertical size={18} />
              </button>
              {moreActionsOpen && (
                <div
                  ref={openMenuRef}
                  className="absolute top-full right-0 z-10 mt-1 w-64 overflow-hidden rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceConfirming(true)
                      setOpenMenu(null)
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                  >
                    <IconRefresh size={16} />
                    Replace File
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setThumbnailPage(page)
                      setOpenMenu(null)
                    }}
                    disabled={page === thumbnailPage}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover disabled:text-ink-soft/50 disabled:hover:bg-transparent"
                  >
                    <IconImageInPicture size={16} />
                    Use Page as Thumbnail
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManagePagesOpen(true)
                      setOpenMenu(null)
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                  >
                    <IconFiles size={16} />
                    Manage Pages…
                  </button>
                </div>
              )}
              <ManagePagesWindow
                open={managePagesOpen}
                onClose={() => setManagePagesOpen(false)}
                title={piece.title}
                credit={
                  piece.arranger.value
                    ? `${piece.composer.value}, arr. ${piece.arranger.value}`
                    : piece.composer.value
                }
                pageCount={piece.pageCount}
                skipStart={skip.start}
                skipEnd={skip.end}
                onSave={(start, end) => {
                  setSkip({ start, end })
                  // A thumbnail on a page now skipped moves to the first shown page.
                  const next = shownRange(piece.pageCount, start, end)
                  if (thumbnailPage < next.first || thumbnailPage > next.last)
                    setThumbnailPage(next.first)
                }}
                renderPage={(n) => (
                  <SheetPagePlaceholder page={n} className="block h-full w-full" />
                )}
              />
            </div>
            <input
              ref={replaceFileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
            />
          </div>

          {replaceConfirming && !replacePending && (
            <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-accent-soft/40 px-4 py-2.5 text-center text-sm">
              <span className="text-ink">
                Replace this piece's file? The old file is deleted permanently.
              </span>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => setReplaceConfirming(false)}
                  className="rounded-md border border-border bg-paper-raised px-3 py-1 text-ink hover:border-accent"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={simulateReplace}
                  className="rounded-md bg-accent-fill px-3 py-1 text-white hover:bg-accent-fill/90"
                >
                  Choose File…
                </button>
              </div>
            </div>
          )}
          {replacePending && (
            <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-accent-soft/40 px-4 py-2.5">
              <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-accent-fill transition-[width]"
                  style={{ width: `${Math.round(replaceProgress)}%` }}
                />
              </div>
              <span className="text-sm text-ink-soft">
                Replacing… {Math.round(replaceProgress)}%
              </span>
            </div>
          )}

          {piece.userNotes && (
            <div className="flex flex-col gap-1">
              <span className="text-sm text-ink-soft">Your notes</span>
              <div className="rounded-md bg-accent-soft/40 px-3 py-2 text-sm text-ink">
                <MarkdownText>{piece.userNotes}</MarkdownText>
              </div>
            </div>
          )}
        </div>

        {/* ---- Info column: the header (title, credits, pills) ---- */}
        <div className="order-1 flex flex-col gap-2 lg:order-none lg:col-start-2 lg:row-start-1">
          <div className="flex items-start justify-between gap-4">
            <h1 className="font-display text-3xl font-medium text-ink">{piece.title}</h1>
            <div className="mt-1 flex shrink-0 items-center gap-3">
              {/* The Practice List, first in this row, before the setlist
                    indicator and the heart (placement C of a
                    side-by-side, https://claude.ai/artifact/So7jd1j9CrFsetgXYGRwv6):
                    a one-tap toggle that shows whether the piece is on it,
                    filled like the heart when it is (the sidebar's Practice
                    List icon). Hidden without `practice` in the real page. */}
              <button
                type="button"
                onClick={() => setOnPracticeList(!onPracticeList)}
                aria-pressed={onPracticeList}
                aria-label={onPracticeList ? 'Remove from Practice List' : 'Add to Practice List'}
                title={onPracticeList ? 'On your Practice List' : 'Add to Practice List'}
                className="cursor-pointer text-ink-soft hover:text-accent"
              >
                {onPracticeList ? (
                  <IconPlaylistFilled size={24} className="text-accent" />
                ) : (
                  <IconPlaylistAdd size={24} />
                )}
              </button>
              {/* Edit moved to the top toolbar (a proper labeled button,
                    not an icon-only one) — see this file's top-of-page
                    comment. Favorite stays here; it's a one-tap toggle, not
                    an editing action, so it doesn't belong in that toolbar. */}
              <button
                type="button"
                onClick={() => setFavorite((f) => !f)}
                aria-pressed={favorite}
                aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                className="cursor-pointer text-ink-soft hover:text-accent"
              >
                {favorite ? (
                  <IconHeartFilled size={24} className="text-accent" />
                ) : (
                  <IconHeart size={24} />
                )}
              </button>
            </div>
          </div>

          {/* Dot separator only renders when composer is actually
                present — composer-or-arranger means a piece can have an
                arranger with no composer at all, and the dot must not
                render with nothing on its left to separate. */}
          <p className="flex flex-wrap items-center gap-1.5 text-ink-soft">
            {piece.composer.value ? (
              <>
                <EffectiveValue value={piece.composer.value} inherited={piece.composer.inherited} />
                {piece.arranger.value && <span>• arr. {piece.arranger.value}</span>}
              </>
            ) : piece.arranger.value ? (
              <span className="inline-flex items-center gap-1.5">
                arr. {piece.arranger.value}
                {piece.arranger.inherited && <InheritedNote />}
              </span>
            ) : (
              <span className="text-ink-soft/50">—</span>
            )}
          </p>

          <div className="mt-1 flex flex-wrap items-center gap-2">
            {/* The practice status pill opens the piece menu's status strip
                (option B of a side-by-side,
                https://claude.ai/artifact/3JqvB76wr5EoxjBevAcPiT): one tap
                picks a status, tapping the current one clears it (1A of
                https://claude.ai/artifact/7vuZLEwTwgDzPYrSWwTozN, the strip
                saying so while you point at it). With no status, a dashed
                "Set practice status" pill stands in (2A). */}
            <div ref={statusRef} className="relative">
              <button
                type="button"
                onClick={() => setStatusOpen((o) => !o)}
                aria-expanded={statusOpen}
                aria-haspopup="dialog"
                className={
                  practiceStatus
                    ? 'flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/20'
                    : 'flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-accent hover:text-ink'
                }
              >
                {practiceStatus ? (
                  <PracticeStatusIcon status={practiceStatus} size={13} />
                ) : (
                  <IconCirclePlus size={13} />
                )}
                {practiceStatus ?? 'Set practice status'}
                <IconChevronDown size={12} />
              </button>
              {statusOpen && (
                <div
                  ref={statusMenuRef}
                  className="absolute top-full left-0 z-10 mt-1 w-max rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg"
                >
                  <PracticeStatusStrip
                    status={practiceStatus}
                    onChange={setPracticeStatus}
                    close={() => setStatusOpen(false)}
                  />
                  {/* The pill's old job: the Library filtered to this
                      status. Inert here. */}
                  {practiceStatus && (
                    <button
                      type="button"
                      onClick={() => setStatusOpen(false)}
                      className="block w-full cursor-pointer px-3 pb-1.5 text-left text-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                    >
                      Show all {practiceStatus} pieces
                    </button>
                  )}
                </div>
              )}
            </div>
            {piece.userTags.map((tag) => (
              <span
                key={tag.id}
                className="rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
              >
                {tag.name}
              </span>
            ))}
            {/* Your tags on its book, marked inherited like the sheet
                type (PiecePage.tsx's real version). */}
            {piece.bookUserTags.map((tag) => (
              <span
                key={`book-${tag.id}`}
                className="flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
              >
                {tag.name}
                <InheritedNote compact />
              </span>
            ))}
            {/* One merged pill for the whole key sequence, kept in sync
                  with PiecePage.tsx's real version — see that file's
                  comment for the design rationale. */}
            {piece.keys.length > 0 && (
              <span className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-ink-soft">
                <IconMusic size={12} className="shrink-0" />
                <span className="flex items-center gap-1">
                  {piece.keys.map((key, i) => (
                    // Composite key (id + position), not just key.id — a
                    // modulating piece can use the same key twice in its
                    // sequence (migration 00012).
                    <span key={`${key.id}-${i}`} className="flex items-center gap-1">
                      {i > 0 && (
                        <span className="font-normal opacity-[0.55]" aria-hidden="true">
                          ›
                        </span>
                      )}
                      <span className="text-center">{key.name}</span>
                    </span>
                  ))}
                </span>
              </span>
            )}
            {piece.sheetType.value && (
              <span className="flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-ink-soft">
                {piece.sheetType.value.name}
                {piece.sheetType.inherited && <InheritedNote compact />}
              </span>
            )}
          </div>
        </div>

        {/* ---- Info column: the details, under the header ---- */}
        <div className="order-3 flex flex-col gap-6 lg:order-none lg:col-start-2 lg:row-start-2">
          <div className="divide-y divide-border border-t border-border">
            {/* Reordered 2026-09-12, mockup-only for now, per direct
                instruction: Opus -> Year written -> Instruments -> IMSLP
                -> Publisher -> Source pages (fallback) -> Duration. */}
            {piece.workOpusNumber.value && (
              <DetailRow label="Opus / catalog no.">
                <EffectiveValue
                  value={piece.workOpusNumber.value}
                  inherited={piece.workOpusNumber.inherited}
                />
              </DetailRow>
            )}
            {piece.yearWritten.value && (
              <DetailRow label="Year written">
                <span className="inline-flex items-center gap-2">
                  <EffectiveValue
                    value={piece.yearWritten.value}
                    inherited={piece.yearWritten.inherited}
                  />
                  {/* Public domain badge — bare icon (no circle chip) +
                      Grass green. Driven by the mockup-only preview
                      toggle above, not a real calculation — see
                      COPYRIGHT_BADGE_META's own comment.
                      showPointerCursor={false} — this reads as status
                      display, not a control; still tap-to-open on touch
                      (InfoTooltip's own default behavior), just no
                      clickable-looking cursor on desktop. */}
                  <InfoTooltip
                    message={copyrightTooltipText(
                      copyrightPreview,
                      copyrightPreview === 'publicDomain' ||
                        copyrightPreview === 'likelyPublicDomain'
                        ? MOCK_EXPIRY_YEAR
                        : null,
                    )}
                    ariaLabel="Public domain status info"
                    triggerClassName="flex size-5 shrink-0 items-center justify-center"
                    showPointerCursor={false}
                  >
                    {(() => {
                      const Icon = COPYRIGHT_BADGE_META[copyrightPreview].icon
                      return (
                        <Icon
                          size={15}
                          className={COPYRIGHT_BADGE_META[copyrightPreview].colorClass}
                        />
                      )
                    })()}
                  </InfoTooltip>
                </span>
              </DetailRow>
            )}
            {piece.instruments.values.length > 0 && (
              <DetailRow label="Instruments">
                <span className="inline-flex items-center gap-1.5">
                  {piece.instruments.values.map((tag) => tag.name).join(', ')}
                  {piece.instruments.inherited && <InheritedNote />}
                </span>
              </DetailRow>
            )}
            {piece.imslpNumber.value && (
              <DetailRow label="IMSLP no.">
                <span className="inline-flex items-center gap-1.5">
                  <EffectiveValue
                    value={<span className="font-mono">{piece.imslpNumber.value}</span>}
                    inherited={piece.imslpNumber.inherited}
                  />
                  {/* Comes after the "inherited" pill (inside
                      EffectiveValue), same as PiecePage.tsx's real version
                      — see that file's comment for the reasoning. */}
                  <a
                    href={imslpReverseLookupUrl(piece.imslpNumber.value)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="View on IMSLP"
                    // Solid pre-blend, not opacity — overlapping icon strokes would re-blend unevenly under real translucency.
                    className="text-ink-faint hover:text-ink-soft"
                  >
                    <IconExternalLink size={13} />
                  </a>
                </span>
              </DetailRow>
            )}
            {(piece.publisher.value || piece.publisherId.value) && (
              <DetailRow label="Publisher">
                <span>
                  <EffectiveValue
                    value={piece.publisher.value}
                    inherited={piece.publisher.inherited}
                  />
                  {piece.publisherId.value && (
                    <span className="ml-1.5 text-xs whitespace-nowrap text-ink-soft">
                      • {piece.publisherId.value}
                    </span>
                  )}
                </span>
              </DetailRow>
            )}
            {/* Design comparison round (2026-09-12, Option 1 of 4 —
                "folded into the meta line"): now shown *inside* the Source
                Book card itself (below, folded into its composer/year
                line) whenever that card renders, since that's a strictly
                more specific, better-placed home for the exact same fact.
                Only falls back to this bare DetailRow when there's no book
                to attach it to — a piece can carry sourcePageStart/End as
                historical provenance after its sourceBookId was cleared
                (see CLAUDE.md > File handling's "File replacement" note),
                and that case still needs *somewhere* to show the range. */}
            {piece.sourcePageStart != null && !piece.sourceBookId && (
              <DetailRow label="Source pages">
                {/* Ported from PiecePage.tsx's own null-safety fix: falls
                    back to sourcePageStart rather than comparing the raw
                    fields, so a piece with sourcePageEnd unset renders
                    "p. N" instead of "pp. N–null". Not reachable with this
                    file's own fixed fixture (always has both set), kept in
                    sync anyway per this file's own standing convention. */}
                {(piece.sourcePageEnd ?? piece.sourcePageStart) === piece.sourcePageStart
                  ? `p.\u00A0${piece.sourcePageStart}`
                  : `pp.\u00A0${piece.sourcePageStart}–${piece.sourcePageEnd}`}
              </DetailRow>
            )}
            {formatDuration(piece.duration) && (
              <DetailRow label="Duration">{formatDuration(piece.duration)}</DetailRow>
            )}

            {(piece.bpm != null || piece.measureCount != null || piece.beatsPerMeasure != null) && (
              <div className="py-1.5">
                <button
                  type="button"
                  onClick={() => setTempoOpen((o) => !o)}
                  // Solid pre-blend (icon + label share one color).
                  className="flex cursor-pointer items-center gap-1 text-xs text-ink-muted hover:text-ink-soft"
                >
                  <IconChevronRight
                    size={12}
                    className={`transition-transform ${tempoOpen ? 'rotate-90' : ''}`}
                  />
                  Tempo details
                </button>
                {tempoOpen && (
                  <div className="mt-1 flex flex-col pl-5">
                    <DetailRow tight label="BPM">
                      {piece.bpm ?? '—'}
                    </DetailRow>
                    <DetailRow tight label="Measures">
                      {piece.measureCount ?? '—'}
                    </DetailRow>
                    <DetailRow tight label="Beats / measure">
                      {piece.beatsPerMeasure ?? '—'}
                    </DetailRow>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Description (book-inheritable). Markdown, rendered as block
              content — can't reuse EffectiveValue's inline <span> layout
              here since a <p>/<ul> from MarkdownText can't nest inside
              one, so the inherited badge sits next to the label instead
              of after the value. Kept in sync with PiecePage.tsx's own
              version of this block. */}
          {piece.description.value && (
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 text-sm text-ink-soft">
                Description
                {piece.description.inherited && <InheritedNote />}
              </span>
              <div className="text-sm text-ink">
                <MarkdownText>{piece.description.value}</MarkdownText>
              </div>
            </div>
          )}

          {piece.sourceBookId && (
            <div className="flex flex-col gap-2 rounded-lg border border-border bg-paper-raised px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                  <IconBook2 size={16} />
                  Source Book
                </span>
                <button
                  type="button"
                  disabled
                  aria-label="Edit book details (coming soon)"
                  // Solid pre-blend, not opacity — overlapping icon strokes would re-blend unevenly under real translucency.
                  className="cursor-not-allowed text-[#bebab6]"
                >
                  <IconEditFilled size={16} />
                </button>
              </div>
              <Link
                to={`/books/${book.id}`}
                className="font-display font-medium text-ink italic hover:text-accent hover:underline"
              >
                {book.bookTitle}
              </Link>
              {/* ISBN: right-aligned opposite composer/year on the same
                  line, quiet and
                  catalog-number-styled rather than competing with composer
                  for reading order. Book-only — no per-piece override or
                  inheritance, so it's read straight off the book. Shows
                  "IMSLP #{number}" in this exact slot instead whenever
                  IMSLP is set — see bookIdentifierLabel's own comment.
                  With this fixture's current imslpNumber set, that's the
                  state actually visible by default; blank sampleBook's
                  imslpNumber locally to preview the raw-ISBN state
                  instead. */}
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm text-ink-soft">
                  {/* Design comparison round (2026-09-12) — Option 1 of 4,
                      "folded into the meta line": this piece's own
                      extraction range joins composer/year as one more
                      bullet-joined segment on the book's own facts line,
                      rather than getting a dedicated row or a header badge.
                      Same p./pp. + null-safety convention as the standalone
                      DetailRow this supersedes whenever this card renders. */}
                  {[
                    bookComposerPart(book),
                    book.yearWritten,
                    piece.sourcePageStart != null &&
                      ((piece.sourcePageEnd ?? piece.sourcePageStart) === piece.sourcePageStart
                        ? `p.\u00A0${piece.sourcePageStart}`
                        : `pp.\u00A0${piece.sourcePageStart}–${piece.sourcePageEnd}`),
                  ]
                    .filter(Boolean)
                    .join(' • ') || (
                    <span className="text-ink-soft/60 italic">
                      No composer or publisher on file
                    </span>
                  )}
                </p>
                {bookIdentifierLabel(book) && (
                  <span className="shrink-0 font-mono text-xs whitespace-nowrap text-ink-soft/75 tabular-nums">
                    {bookIdentifierLabel(book)}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 text-xs text-ink-soft">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              // Solid pre-blend (icon + label share one color).
              className="flex w-fit cursor-pointer items-center gap-1 text-ink-muted hover:text-ink-soft"
            >
              <IconChevronRight
                size={13}
                className={`transition-transform ${advancedOpen ? 'rotate-90' : ''}`}
              />
              More info
            </button>
            {advancedOpen && (
              <div className="flex flex-col rounded-md border border-dashed border-border px-3 py-2">
                <DetailRow small tight label="File hash">
                  <span className="inline-flex items-center gap-1">
                    <span className="font-mono">{piece.fileHash.slice(0, 16)}…</span>
                    <button
                      type="button"
                      onClick={(event) => handleCopy(piece.fileHash, event)}
                      aria-label="Copy full file hash"
                      // Solid pre-blend, not opacity — overlapping icon strokes would re-blend unevenly under real translucency.
                      className="cursor-pointer text-ink-faint hover:text-ink-soft"
                    >
                      <IconCopy size={12} />
                    </button>
                  </span>
                </DetailRow>
                <DetailRow small tight label="Page count">
                  {piece.pageCount}
                  {skip.start + skip.end > 0 && (
                    <span className="text-ink-muted"> ({skip.start + skip.end} skipped)</span>
                  )}
                </DetailRow>
                <DetailRow small tight label="Created">
                  {formatDate(piece.createdAt)}
                </DetailRow>
                <DetailRow small tight label="Last updated">
                  {formatDate(piece.updatedAt)}
                </DetailRow>
                {/* Sheet Viewer plan, Phase 6: the last day this piece was
                    marked practiced in the Sheet Viewer — a calendar day
                    in the viewer's own time zone, so formatted as a
                    date-only value. Left out entirely while practice
                    tracking is off in User Settings. */}
                <DetailRow small tight label="Last practiced">
                  {formatDateOnly(LAST_PRACTICED, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}
                </DetailRow>
                <DetailRow small tight label="Copyright year">
                  {piece.copyrightYear ?? '—'}
                </DetailRow>
                {/* Public Domain Badge feature — three more fields in this
                    same "always render, dash or not" box. Copyright status
                    reads the mockup's own preview toggle (there's no
                    separate "raw stored value" to show here, unlike the
                    Edit modal's dropdown — this panel is read-only display,
                    same as every other row in it). */}
                <DetailRow small tight label="Copyright status">
                  {COPYRIGHT_BADGE_META[copyrightPreview].label}
                </DetailRow>
                <DetailRow small tight label="Copyright holder">
                  {piece.copyrightHolder ?? '—'}
                </DetailRow>
                <DetailRow small tight label="Copyright details">
                  {piece.copyrightSlug ?? '—'}
                </DetailRow>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1 border-t border-border pt-4">
            <span className="text-[0.65rem] tracking-wide text-ink-soft/40 uppercase">
              Citation
            </span>
            <button
              ref={citationButtonRef}
              type="button"
              onClick={handleCopyCitation}
              className="w-fit cursor-pointer text-left font-display text-sm text-ink-soft/75 italic hover:text-ink-soft"
            >
              {sampleCitationFor(copyrightPreview)}
            </button>
          </div>
        </div>
      </div>

      {copyToast && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[140%] rounded-md bg-scrim px-2 py-1 text-xs text-white shadow-md"
          style={{ left: copyToast.x, top: copyToast.y }}
        >
          Copied!
        </div>
      )}
    </div>
  )
}
