import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'
import { HitArea } from '../components/HitArea'
import { AddBookToBinderPicker } from '../components/AddBookToBinderPicker'
import { BinderCheckIcon, BinderPlusIcon } from '../components/BinderIcons'
import { getBookBinderStandings } from '../api/binders'
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArrowLeft,
  IconCameraFilled,
  IconEditFilled,
  IconExternalLink,
  IconFileTypePdf,
  IconFileX,
  IconHeartFilled,
  IconPhoto,
  IconPhotoX,
  IconTrash,
} from '@tabler/icons-react'
import {
  deleteBook,
  getBook,
  getBookCoverUrl,
  getBookFileUrl,
  removeBookCover,
  uploadBookCover,
} from '../api/books'
import { getPieceThumbnailUrl, searchPieces } from '../api/pieces'
import { ApiError } from '../api/client'
import type { Piece } from '../api/types'
import { hyphenateISBN, isbnSearchUrl } from '../lib/isbn'
import { joinNames, personCreditPart } from '../lib/joinNames'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { CONTENT_MAX_W } from '../lib/layout'
import { usePageTitle } from '../lib/usePageTitle'
import { useViewPreference } from '../lib/useViewPreference'
import { ClickableCard } from '../components/ClickableCard'
import { ContextMenu } from '../components/ContextMenu'
import { EditBookModal } from '../components/EditBookModal'
import { MarkdownText } from '../components/MarkdownText'
import { PersonNameLinks } from '../components/PersonNameLinks'
import { PieceContextMenu } from '../components/PieceContextMenu'
import { TagPills } from '../components/TagPills'
import { confirmAction, showAlert } from '../lib/dialogs'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { EmptyState } from '../components/EmptyState'
import { EDIT_WINDOW_KEYS, useShortcuts } from '../lib/shortcuts'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { useMeasuredWidth } from '../hooks/useMeasuredWidth'
import { PHONE_BUTTON, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'

// Book Details page — no design-doc spec (new ground, same as the Books
// library view before it). Built from the "Book Details — Consolidated
// Design" artifact via the locked mockup, /mockup/book-details
// (BookDetailsSample.tsx) — kept in sync by hand per that file's own
// convention. Header is its own card; the pieces grid/list below it is
// deliberately NOT a card (no border/radius/shadow, just spacing) —
// verified against the artifact directly, see BookDetailsSample.tsx's own
// file comment for the two regressions that got this wrong along the way.

function imslpReverseLookupUrl(imslpNumber: string): string {
  return `https://imslp.org/index.php?title=Special:ReverseLookup&action=submit&indexsearch=${encodeURIComponent(imslpNumber)}`
}

// "pp. 22–24" / "p. 22" from the piece's own historical provenance fields
// (design doc §14: purely cosmetic, not necessarily in sync with the
// current file's actual pageCount after a replace) — not derived from
// pageCount, which is the current file's real page count and can
// legitimately diverge from this range. Academic "p."/"pp." convention:
// singular "p." for one page, "pp." for a range — matches PiecePage.tsx's
// own "Source pages" row.
function pageRangeLabel(piece: Piece): string {
  if (piece.sourcePageStart == null) return '—'
  const end = piece.sourcePageEnd ?? piece.sourcePageStart
  return end > piece.sourcePageStart
    ? `pp. ${piece.sourcePageStart}–${end}`
    : `p. ${piece.sourcePageStart}`
}

function pagesLabel(piece: Piece): string {
  return `${piece.pageCount} ${piece.pageCount === 1 ? 'page' : 'pages'}`
}

// piece.composer is already an EffectiveTagRefs (composer/arranger
// overhaul, migration 00020) — the backend has already resolved the book
// fallback (both which names apply and their credit order), so no
// client-side fallback logic is needed here the way the mockup's
// hardcoded data required.
//
// Arranger rides on the composer segment itself (", arr. Arranger"), via
// the shared personCreditPart (lib/joinNames.ts) — the same helper
// formatPieceMeta.ts/PieceGridCard.tsx/PiecePage.tsx's own header row use.
// This function still isn't just a call to formatPieceMeta.ts wholesale,
// though: this row carries its own different surrounding fields (pages,
// not opus/sourceBook/year), so only the composer/arranger fusion itself
// is shared, not the whole meta-line assembly.
//
// Three-way fallback (composer-or-arranger): falls back to
// "arr. Arranger" when only an arranger is set — this is a case that comes
// up specifically here, since a book with only an arranger set is common
// (composer-or-arranger is required at the book level too) and every piece
// without its own override inherits exactly that arranger-only value. The
// old two-way ternary rendered a blank composer line (pages only) for
// every such piece — an exception to "don't show inherited data" (unlike
// the TagPills gating below): the composer/arranger line is this row's one
// piece of identifying information, not decorative clutter, so it must
// show the inherited value rather than hide it.
function pieceMetaLine(piece: Piece): string {
  const composerPart = personCreditPart(
    piece.composer.values.map((p) => p.name),
    piece.arranger.values.map((p) => p.name),
  )
  return [composerPart, pagesLabel(piece)].filter((part): part is string => !!part).join(' • ')
}

// Right-click/long-press menu: shares
// PieceContextMenu with the Piece Library's own cards (PieceGridCard/
// PieceListCard) rather than a separate copy — same favorite/edit/delete
// items, same hideTriggerButton convention (no visible "⋯" trigger; touch
// users get ContextMenu's built-in long-press instead, same as the
// library's own cards).
function PieceGrid({ pieces }: { pieces: Piece[] }) {
  const thumbVersion = useThumbnailVersion()
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-3">
      {pieces.map((piece) => (
        <PieceContextMenu key={piece.id} piece={piece} hideTriggerButton siblingPieces={pieces}>
          <ClickableCard
            to={`/pieces/${piece.id}`}
            state={{ backLabel: 'Book' }}
            className="flex flex-col overflow-hidden rounded-lg border border-border bg-paper-raised text-left transition-colors hover:border-accent"
          >
            {/* No page-range badge overlaying the thumbnail — its content
                moved down to the bottom line in its place (below), and the
                composer/arranger row is gone entirely. Too little room in a
                112px-wide card for three lines of text plus a badge; the
                page range is the one fact worth keeping over the piece
                count pagesLabel used to show. */}
            {/* border-b hairline between thumbnail and info text — same
                treatment as the Piece Library's own grid card
                (PieceGridCard.tsx). */}
            <div className="relative aspect-[180/132] border-b border-border bg-border">
              <img
                src={getPieceThumbnailUrl(
                  piece.id,
                  piece.thumbnailPage,
                  thumbVersion(piece.fileHash),
                )}
                alt=""
                loading="lazy"
                ref={cancelImageOnUnmount}
                className="score-page h-full w-full object-cover object-top"
              />
            </div>
            <div className="flex flex-col gap-0.5 px-2 py-1.5">
              {/* flex + truncate-inner-span + shrink-0 icon: same pattern as
                  the Piece Library's own grid card (PieceGridCard.tsx) — a
                  plain truncating <p> can't also hold a non-truncating icon
                  sibling without this, and a fixed-size heart (13px,
                  matching every other favorite heart app-wide regardless of
                  the title's own font size) needs to never get clipped by
                  the truncation itself. */}
              <p className="flex min-w-0 items-center gap-1 font-display text-xs font-medium text-ink">
                <span className="truncate">{piece.title}</span>
                {piece.favorite && (
                  <span className="shrink-0 text-accent" title="Favorite">
                    <IconHeartFilled size={13} />
                  </span>
                )}
              </p>
              <p className="text-[0.65rem] text-ink-soft/80">{pageRangeLabel(piece)}</p>
            </div>
          </ClickableCard>
        </PieceContextMenu>
      ))}
    </div>
  )
}

// Tailwind v4 compiles an arbitrary max-width variant to the modern range
// syntax (`@media (width < 500px)`) — exclusive of the boundary itself,
// not the traditional inclusive `max-width: 500px`. `max-[501px]:*`
// (verified against the served CSS) is what actually makes the drop
// happen *at* 500px and below.
const THUMB_HIDE_CLASS = 'max-[501px]:hidden'
// A little room past the widest page range, so it doesn't sit hard
// against the title column.
const PAGE_COL_EXTRA_PX = 4
const ROW_COLLAPSE_CLASS = 'max-[501px]:grid-cols-[var(--page-col)_1fr]'

// A real CSS gotcha worth remembering here: a `first:border-t-0` on these
// rows does NOT do what it looks like — the "PAGE / TITLE" header row
// above the mapped pieces is also a child of the same flex-col container,
// so it, not the first piece, holds the `:first-child` slot. Each row is
// also separately wrapped in PieceContextMenu's own div for right-click/
// long-press, so `:first-child` there matches every row's own sole-child
// wrapper — deleting every divider, not just the first. Every row's divider is a
// wrapper's own top border with no `first:` exception, which is what
// actually produces a line under the header too, not just between pieces.
//
// Title includes each piece's own effective opus number in parentheses,
// matching the header card's own `{book.bookTitle} ({book.workOpusNumber})`
// convention above, applied per-piece here since a piece's own opus can
// override the book's — same treatment as the People Library's own Person
// Details page. PieceGrid deliberately keeps its own title-only treatment
// (list view only) — no room for it in that card's much narrower 112px
// width.
function PieceList({ pieces }: { pieces: Piece[] }) {
  const thumbVersion = useThumbnailVersion()
  const [measureRef, pageColWidth] = useMeasuredWidth<HTMLDivElement>()
  return (
    // The page column fits its widest entry: each row is its own grid (its
    // own right-click/long-press wrapper sits around it), so the widest
    // range — and the PAGE heading — is measured once from an invisible,
    // out-of-flow list of them all, and every row's first column takes
    // that width (--page-col). Cabin's digits aren't tabular, so the
    // longest label by characters isn't always the widest. Capped and
    // centered like the libraries' list columns (768px), so a short title
    // isn't stranded across the page from its thumbnail.
    <div
      className="relative mx-auto flex w-full max-w-3xl flex-col"
      style={
        {
          '--page-col': pageColWidth ? `${pageColWidth + PAGE_COL_EXTRA_PX}px` : 'max-content',
        } as CSSProperties
      }
    >
      <div
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 flex flex-col items-start"
      >
        <span className="text-xs font-medium tracking-wide uppercase">Page</span>
        {pieces.map((piece) => (
          <span key={piece.id} className="text-sm font-medium tabular-nums">
            {pageRangeLabel(piece)}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-[var(--page-col)_1fr_56px] gap-3 px-1.5 pb-2.5 text-xs font-medium tracking-wide text-ink-soft uppercase">
        <div>Page</div>
        <div>Title</div>
        <div className={THUMB_HIDE_CLASS} />
      </div>
      <div>
        {pieces.map((piece) => (
          <div key={piece.id} className="border-t border-border">
            {/* The line is the wrapper's; the row reaches past it, so its hover fill covers the lines and keeps its corners. */}
            <PieceContextMenu piece={piece} hideTriggerButton siblingPieces={pieces}>
              <ClickableCard
                to={`/pieces/${piece.id}`}
                state={{ backLabel: 'Book' }}
                className={`grid grid-cols-[var(--page-col)_1fr_56px] items-center gap-3 relative -mx-1.5 -my-px px-3 py-2.75 rounded-md text-left hover:bg-paper-hover ${ROW_COLLAPSE_CLASS}`}
              >
                <div className="text-sm font-medium tabular-nums text-ink">
                  {pageRangeLabel(piece)}
                </div>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 font-display text-sm font-medium text-ink">
                    {piece.title}
                    {piece.workOpusNumber.value ? ` (${piece.workOpusNumber.value})` : ''}
                    {piece.favorite && (
                      <span className="text-accent" title="Favorite">
                        <IconHeartFilled size={13} />
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-soft">{pieceMetaLine(piece)}</p>
                  {/* sheetType/instruments only shown when they're this piece's
                    own override, not the resolved/effective (book-inherited)
                    value — showing pills from inherited information would
                    just clutter the view: every piece in a book sharing the
                    same inherited
                    sheet type/instruments would otherwise repeat the
                    identical pill on every single row, adding nothing the
                    book header above the piece list hasn't already shown
                    once. Keys were never book-inheritable, and userTags is
                    the piece's own (the book's tags show in the header, not
                    as each piece's bookUserTags), so both pass through. */}
                  <TagPills
                    practiceStatus={piece.practiceStatus}
                    keys={piece.keys}
                    sheetType={piece.sheetType.inherited ? null : piece.sheetType.value}
                    instruments={piece.instruments.inherited ? [] : piece.instruments.values}
                    userTags={piece.userTags}
                    className="mt-1.5"
                  />
                </div>
                <div
                  className={`relative h-[42px] w-14 overflow-hidden rounded-md border border-border ${THUMB_HIDE_CLASS}`}
                >
                  <img
                    src={getPieceThumbnailUrl(
                      piece.id,
                      piece.thumbnailPage,
                      thumbVersion(piece.fileHash),
                    )}
                    alt=""
                    loading="lazy"
                    ref={cancelImageOnUnmount}
                    className="score-page h-full w-full object-cover object-top"
                  />
                </div>
              </ClickableCard>
            </PieceContextMenu>
          </div>
        ))}
      </div>
    </div>
  )
}

// Original filename value — collapsed state is always exactly one line,
// real CSS ellipsis (Tailwind's `truncate`: overflow:hidden + text-overflow:
// ellipsis + white-space:nowrap), never a wrapped second line or a
// hand-rolled character-count `.slice()` — CSS truncates at whatever
// width the card actually rendered at, so there's no length to
// precompute or hardcode at all.
// Tap/click expands to the full value, which *can* wrap across multiple
// lines (that "never two lines" rule is specifically about the collapsed
// state) — break-words there for the same long-unbroken-run reason as
// before. Always rendered as a button regardless of whether this
// particular filename is actually long enough to be truncated right now —
// toggling is a harmless no-op when it isn't, and that's simpler than
// re-deriving "is this currently truncated" from rendered layout.
function TruncatableFilename({
  filename,
  expanded,
  onToggle,
}: {
  filename: string
  expanded: boolean
  onToggle: () => void
}) {
  return (
    // block w-full pr-2, not just pr-2 on its own: this button has no
    // other display/width overrides, so it's a plain inline-block whose
    // own width is computed via shrink-to-fit — adding padding to *that*
    // grows its own intrinsic size (and, cascading up, its unconstrained
    // flex-item ancestor) rather than shrinking the room left for text,
    // confirmed live: the button's own box ended up rendering past the
    // card's edge, worse than before. block+w-full pins the box to a real,
    // already-correctly-constrained 100% of its parent first, so pr-2 then
    // does what it's supposed to: eat into the text's own available room,
    // not the box's outer size — needed for both the collapsed state's
    // ellipsis (so it doesn't sit flush against the card edge) and the
    // expanded state's wrap (break-words only wraps exactly at the point
    // it would otherwise overflow, with no inherent margin of its own).
    <button
      type="button"
      onClick={onToggle}
      className={`block w-full cursor-pointer pr-2 text-left hover:text-ink-soft ${expanded ? 'break-words' : 'truncate'}`}
      aria-expanded={expanded}
      aria-label={expanded ? 'Show less of the original filename' : 'Show full original filename'}
    >
      {filename}
    </button>
  )
}

export function BookDetailsPage() {
  const thumbVersion = useThumbnailVersion()
  const { id } = useParams<{ id: string }>()
  const bookId = Number(id)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const me = useAuth()
  const canDownload = hasPermission(me, 'download')
  const canEdit = hasPermission(me, 'edit')
  const canDelete = hasPermission(me, 'delete')
  // Adding the book to a binder is binder-building: hidden without create.
  const canCreate = hasPermission(me, 'create')

  const [viewMode, setViewMode] = useViewPreference('book-details-pieces')
  const [bookEditOpen, setBookEditOpen] = useState(false)
  const [addToBinderOpen, setAddToBinderOpen] = useState(false)
  const addToBinderButtonRef = useRef<HTMLButtonElement>(null)
  // Whether the book itself is in any binder, shown on the Add to Binder
  // button; the picker shares the query.
  const { data: bookBinderStandings = [] } = useQuery({
    queryKey: ['book-binder-standings', bookId],
    queryFn: () => getBookBinderStandings(bookId),
    enabled: canCreate && Number.isFinite(bookId),
  })
  const bookInABinder = bookBinderStandings.some((s) => s.added)
  const coverFileInputRef = useRef<HTMLInputElement>(null)
  // Original filename can genuinely run long (an IMSLP-sourced scan's own
  // filename convention easily clears 50+ characters) — truncated to a
  // fixed length with a trailing "…", tap/click to reveal the rest, rather
  // than always showing the raw value (which just re-triggers the
  // min-w-0/break-words fix's own many-line wrap on a long enough name,
  // still readable but not exactly tidy).
  const [filenameExpanded, setFilenameExpanded] = useState(false)

  const {
    data: book,
    isLoading: bookLoading,
    isError: bookIsError,
    error: bookError,
  } = useQuery({
    queryKey: ['book', bookId],
    queryFn: () => getBook(bookId),
  })

  const { data: pieces, isLoading: piecesLoading } = useQuery({
    queryKey: ['pieces', { sourceBookId: bookId }],
    queryFn: () => searchPieces({ sourceBookId: bookId }),
    enabled: !!book,
  })

  usePageTitle(book?.bookTitle)

  // aspect-[2/3] on the cover box below is a *loading-state placeholder
  // only*, not the real image's shape — same fix already applied to Piece
  // Details and the Book Upload Wizard's About step (see those files' own
  // comments). A permanently forced aspect + object-cover crops whatever
  // part of the real image doesn't fit 2:3 — most books have no custom
  // cover uploaded, so this is usually a raw rendered PDF page, not an
  // actual poster-shaped cover. Keyed on the cover's own source identifier
  // (not bookId) so switching between a custom cover and the PDF-page
  // fallback also resets it, not just navigating to a different book.
  const coverSource = book ? (book.coverImageHash ?? book.fileHash) : null
  const [coverLoaded, setCoverLoaded] = useState(false)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: resets when a prop changes from outside (a new cover), the same legitimate sync Modal.tsx's open effect documents.
    setCoverLoaded(false)
  }, [coverSource])

  // Custom cover upload — both the header toolbar button and right-click/
  // long-press the cover call openCoverFilePicker, same shared trigger.
  // Applies regardless of whether the book already has a real file.
  // Invalidates ['books'] too, not just this one ['book', bookId] —
  // the Books library grid reads the same cover via getBookCoverUrl.
  const uploadCoverMutation = useMutation({
    mutationFn: (file: File) => uploadBookCover(bookId, file),
    onSuccess: (updated) => {
      queryClient.setQueryData(['book', bookId], updated)
      queryClient.invalidateQueries({ queryKey: ['books'] })
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not upload this cover image.')
    },
  })

  const removeCoverMutation = useMutation({
    mutationFn: () => removeBookCover(bookId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['book', bookId], updated)
      queryClient.invalidateQueries({ queryKey: ['books'] })
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not remove this cover image.')
    },
  })

  // Same cascade-delete mutation as BookContextMenu's own "Delete Book"
  // (library right-click menu) — this toolbar button is a second entry
  // point to the identical action, not a different one, so it reuses the
  // exact confirmation wording (confirmMessage below, copied from
  // BookContextMenu.tsx). Unlike the context menu (which deletes a card out
  // of a list the user stays on), deleting from this page removes the very
  // book being viewed (and every piece in it), so success navigates back to
  // the Books library instead of just invalidating queries in place.
  const deleteMutation = useMutation({
    mutationFn: () => deleteBook(bookId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['books'] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      navigate('/books')
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not delete this book.')
    },
  })

  function confirmDeleteMessage(): string {
    if (!book || book.pieceCount === 0) return "This can't be undone."
    const pieceWord = book.pieceCount === 1 ? 'the 1 piece' : `all ${book.pieceCount} pieces`
    return `This also permanently deletes ${pieceWord} in this book. This can't be undone.`
  }

  async function handleDelete() {
    if (!book) return
    const confirmed = await confirmAction({
      title: `Delete "${book.bookTitle}"?`,
      message: confirmDeleteMessage(),
      confirmLabel: 'Delete book',
    })
    if (confirmed) deleteMutation.mutate()
  }

  function openCoverFilePicker() {
    coverFileInputRef.current?.click()
  }

  function handleCoverFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) uploadCoverMutation.mutate(file)
    event.target.value = ''
  }

  // Both need `edit` — without it the menu is empty, and ContextMenu stays
  // out of the way.
  const coverContextMenuItems = !canEdit
    ? []
    : [
        { label: 'Change cover image…', icon: IconPhoto, onSelect: openCoverFilePicker },
        ...(book?.hasCustomCover
          ? [
              {
                label: 'Remove cover image',
                icon: IconPhotoX,
                onSelect: () => removeCoverMutation.mutate(),
                destructive: true,
              },
            ]
          : []),
      ]

  // Keyboard shortcuts (lib/shortcuts.ts — ignored while typing or with a
  // window open), each mirroring a toolbar button.
  const openPdfLinkRef = useRef<HTMLAnchorElement>(null)
  useShortcuts(
    book
      ? [
          { key: 'e', label: 'Edit book', enabled: canEdit, run: () => setBookEditOpen(true) },
          {
            key: 'o',
            label: "Open the book's PDF",
            enabled: !!book.fileHash && canDownload,
            run: () => openPdfLinkRef.current?.click(),
          },
          {
            key: 'v',
            label: 'Toggle grid / list view',
            run: () => setViewMode(viewMode === 'grid' ? 'list' : 'grid'),
          },
        ]
      : [],
    {
      title: 'Book Details',
      reference: canEdit ? { title: 'In Edit Book', rows: EDIT_WINDOW_KEYS } : undefined,
    },
  )

  const notFound = bookError instanceof ApiError && bookError.code === 'NOT_FOUND'

  const fields: { label: string; value: React.ReactNode }[] = []
  if (book) {
    if (book.publisher || book.publisherId) {
      fields.push({
        label: 'Publisher',
        value: [book.publisher, book.publisherId ? `#${book.publisherId}` : null]
          .filter(Boolean)
          .join(' '),
      })
    }
    if (book.imslpNumber) {
      fields.push({
        label: 'IMSLP no.',
        // Matches Piece Details' own IMSLP row (PiecePage.tsx) — the
        // number itself is plain font-mono text, not a link; only the
        // external-link icon is the clickable `<a>`, styled with the
        // same muted pre-blended gray as there (never accent — that's
        // reserved for user-specific data, not a catalog identifier).
        value: (
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono">{book.imslpNumber}</span>
            <a
              href={imslpReverseLookupUrl(book.imslpNumber)}
              target="_blank"
              rel="noreferrer"
              aria-label="View on IMSLP"
              // Solid pre-blend, not opacity — overlapping icon strokes would re-blend unevenly under real translucency.
              className="text-ink-faint hover:text-ink-soft"
            >
              <IconExternalLink size={12} />
            </a>
          </span>
        ),
      })
    }
    // ISBN sits between IMSLP no. and Original filename, but only when
    // imslpNumber is blank. IMSLP
    // always wins the fallback over ISBN, same rule buildCitation applies
    // to ISBN in the citation string: showing both identifiers on a
    // details page that already has a dedicated IMSLP row would be
    // redundant, not additive. Unlike Piece Details page's book card (which
    // substitutes "IMSLP #{number}" in ISBN's place when hidden), this is
    // a full field-per-row details list that already has its own IMSLP
    // no. row above — nothing to substitute, the row simply doesn't
    // render.
    if (!book.imslpNumber && book.isbn) {
      fields.push({
        label: 'ISBN',
        // Matches the IMSLP no. row just above — the hyphenated number
        // itself is plain font-mono text, not a link; only the
        // external-link icon is the clickable `<a>`, same muted
        // pre-blended gray. isbnSearchUrl takes the raw digits-only value
        // (book.isbn), not the hyphenated display string.
        value: (
          <span className="inline-flex items-center gap-1.5">
            <span className="font-mono">{hyphenateISBN(book.isbn)}</span>
            <a
              href={isbnSearchUrl(book.isbn)}
              target="_blank"
              rel="noreferrer"
              aria-label="View on isbnsearch.org"
              className="text-ink-faint hover:text-ink-soft"
            >
              <IconExternalLink size={12} />
            </a>
          </span>
        ),
      })
    }
    if (book.originalFilename) {
      fields.push({
        label: 'Original filename',
        value: (
          <TruncatableFilename
            filename={book.originalFilename}
            expanded={filenameExpanded}
            onToggle={() => setFilenameExpanded((v) => !v)}
          />
        ),
      })
    }
  }

  return (
    <div className={`${CONTENT_MAX_W} flex flex-1 flex-col gap-6 p-6 md:px-8`}>
      {/* Edit / Change Cover / Open Book PDF live in this top toolbar row,
          mirroring Piece Details page's own toolbar (PiecePage.tsx): icon-only
          buttons first (Open Book PDF, Change Cover — identical
          bordered-square treatment), one labeled button last (Edit Book).
          flex-wrap + whitespace-nowrap below: at phone widths, "Back to
          Books" and the button group don't both fit one row, and without
          this the back link broke mid-phrase while the group held its full
          width and got silently clipped by an ancestor's overflow. Now the
          row wraps instead: the back link gets its own line, the group
          drops to a second line below it. */}
      <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        <Link
          to="/books"
          className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
        >
          <HitArea />
          <IconArrowLeft size={24} />
          Back to Books
        </Link>
        {book && (
          <div className="ml-auto flex shrink-0 items-stretch gap-2.5 touch:gap-3">
            {/* Delete Book, icon-only, leftmost in the group, permanently
                red. Same cascade-delete action as
                BookContextMenu's "Delete Book" (library right-click menu) —
                handleDelete above reuses its exact confirmation wording — now
                also reachable directly from the page. self-center on the
                divider overrides this row's items-stretch (needed so the
                icon-only buttons, which set no height of their own,
                stretch to match Edit Book's taller px-4 py-2 box) — without
                it the divider's explicit h-6 would opt it out of stretch
                and fall back to flex-start, pinning it to the top instead
                of centering it. */}
            {/* Hidden, divider and all, without `delete`; the divider also
                goes when there's nothing after it. */}
            {canDelete && (
              <>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleteMutation.isPending}
                  aria-label="Delete Book"
                  title="Delete Book"
                  className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger disabled:opacity-50 ${PHONE_SQUARE_BUTTON}`}
                >
                  <HitArea />
                  <IconTrash size={16} />
                </button>
                {(canDownload || canEdit) && (
                  <span aria-hidden="true" className="h-6 w-px self-center bg-border" />
                )}
              </>
            )}
            {/* Hidden without `download`; faint when the book has no file
                on record, which isn't about permissions. */}
            {!canDownload ? null : book.fileHash ? (
              <a
                ref={openPdfLinkRef}
                href={getBookFileUrl(book.id)}
                target="_blank"
                rel="noreferrer"
                aria-label="Open Book PDF"
                title="Open Book PDF"
                className={`relative flex w-[38px] items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
              >
                <HitArea />
                <IconFileTypePdf size={16} />
              </a>
            ) : (
              <span
                title="No original file on record"
                // text-ink-fainter, a solid token — not a translucent
                // text-ink-soft/50 utility. IconFileTypePdf
                // is a multi-path icon, so a translucent color would
                // re-blend (and visibly darken) at every path overlap.
                className="flex w-[38px] cursor-not-allowed items-center justify-center rounded-md border border-border bg-paper-raised text-ink-fainter"
              >
                <IconFileTypePdf size={16} />
              </span>
            )}
            <input
              ref={coverFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleCoverFileChosen}
            />
            {/* Add to Binder (3A of
                https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD): adds the
                whole book, live. Right before Edit Book, as Piece Details
                puts its organizing buttons; its binder-plus turns to a green
                binder-check while the book is in any binder. */}
            {canCreate && (
              <div className="flex">
                <button
                  ref={addToBinderButtonRef}
                  type="button"
                  onClick={() => setAddToBinderOpen((o) => !o)}
                  aria-label={bookInABinder ? 'In a binder. Add to Binder' : 'Add to Binder'}
                  title={bookInABinder ? 'In a binder • Add to Binder' : 'Add to Binder'}
                  className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised hover:border-accent ${bookInABinder ? 'text-accent' : 'text-ink'} ${PHONE_SQUARE_BUTTON}`}
                >
                  <HitArea />
                  {bookInABinder ? <BinderCheckIcon size={16} /> : <BinderPlusIcon size={16} />}
                </button>
                {addToBinderOpen && (
                  <AddBookToBinderPicker
                    book={{
                      id: book.id,
                      title: book.bookTitle,
                      pieceCount: book.pieceCount,
                      coverHash:
                        (book.hasCustomCover ? book.coverImageHash : null) ?? book.fileHash ?? '',
                    }}
                    anchorRef={addToBinderButtonRef}
                    onClose={() => setAddToBinderOpen(false)}
                  />
                )}
              </div>
            )}
            {/* Collapses to icon-only below 360px — even after the outer
                row's flex-wrap above, this group's own natural width still
                doesn't fit the content area on the very narrowest real
                phone widths, and unlike the outer row this group has no
                second line to drop to
                without the divider ending up orphaned. Dropping the label
                instead — same icon-only treatment its siblings already
                use — shrinks it enough to fit down to 320px. */}
            {canEdit && (
              <button
                type="button"
                onClick={() => setBookEditOpen(true)}
                aria-label="Edit book"
                className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-[360px]:w-11 max-[360px]:px-0 ${PHONE_BUTTON}`}
              >
                <HitArea />
                <IconEditFilled size={16} />
                <span className="max-[360px]:hidden">Edit book</span>
              </button>
            )}
          </div>
        )}
      </div>

      {bookLoading && <p className="text-ink-soft">Loading…</p>}

      {bookIsError && notFound && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="font-display text-3xl font-medium text-ink">Book not found</h1>
          <p className="text-ink-soft">It may have been deleted or moved.</p>
        </div>
      )}

      {bookIsError && !notFound && (
        <p className="text-ink-soft">
          {bookError instanceof ApiError ? bookError.message : 'Could not load this book.'}
        </p>
      )}

      {book && (
        <div>
          {/* Header is its own card: the cover stacks above the details
              until the card itself is 520px wide, then sits beside them
              (a container query, so it doesn't matter whether the sidebar
              is open; picked from a side-by-side,
              https://claude.ai/artifact/Qfe8jXE8J8gDDPyW7FvgAg). Narrower
              than that the details column runs out of room beside the
              150px cover. items-start applies to the side-by-side row
              only: without it the cover's cross-axis stretch fights its
              own aspect ratio once the details column is taller. */}
          <div className="@container overflow-hidden rounded-2xl border border-border bg-paper-raised shadow-sm">
            <div className="flex flex-col gap-6 p-7 @min-[520px]:flex-row @min-[520px]:items-start">
              {/* Custom cover: a camera badge on the cover's corner is its
                  one visible trigger, as on Person Details' portrait (no
                  toolbar button); right-click/long-press opens Change and,
                  with a custom cover, Remove. hasCustomCover joins fileHash
                  as a second possible cover source; getBookCoverUrl
                  resolves which one server-side. */}
              <ContextMenu items={coverContextMenuItems} hideTriggerButton>
                {/* Longest side capped at 150px, shorter side following the
                    image's own aspect ratio — not a fixed 110px width
                    (design refined on /mockup/book-details first, see that
                    file's own comment on this same block). A landscape
                    image (most scanned pages, since most books have no
                    custom cover uploaded) is 150px wide with a shorter
                    height; a portrait image (most real book covers) is
                    150px *tall* with a narrower width — a very tall/narrow
                    scan no longer renders taller than every other cover on
                    the page. max-height/max-width + auto sizing on the
                    <img> picks whichever constraint binds, no orientation
                    detection needed. While loading, reserve a 150×150
                    square (a neutral upper bound in both directions, since
                    the real shape isn't known yet). The no-file fallback
                    (IconFileX below) has no image to derive a shape from,
                    so it keeps a fixed 2:3 placeholder capped the same way
                    (height, its longer side, at 150px). */}
                <div className="relative w-fit shrink-0 self-start">
                  <div
                    className={`shrink-0 overflow-hidden rounded-md border border-border bg-paper-sunken ${
                      book.hasCustomCover || book.fileHash
                        ? coverLoaded
                          ? 'w-fit'
                          : 'h-[150px] w-[150px]'
                        : 'aspect-[2/3] h-[150px]'
                    }`}
                  >
                    {book.hasCustomCover || book.fileHash ? (
                      <img
                        key={coverSource}
                        src={getBookCoverUrl(
                          book.id,
                          book.coverImageHash ?? thumbVersion(book.fileHash),
                        )}
                        onLoad={() => setCoverLoaded(true)}
                        alt=""
                        className={
                          coverLoaded
                            ? 'block h-auto max-h-[150px] w-auto max-w-[150px]'
                            : 'invisible h-full w-full'
                        }
                      />
                    ) : (
                      // file-x on flat-sunken, locked in the "No-File Cover" design
                      // review. Solid pre-blended hex, not a translucent opacity
                      // utility — see the matching comment in BookGridCard.tsx.
                      <div className="flex h-full w-full items-center justify-center">
                        <IconFileX size={28} className="text-ink-fainter" />
                      </div>
                    )}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={openCoverFilePicker}
                      aria-label="Change cover image"
                      title="Change cover image"
                      className="absolute right-1.5 bottom-1.5 flex size-8 cursor-pointer items-center justify-center rounded-full border-2 border-paper-raised bg-scrim text-white shadow-md hover:bg-scrim/85"
                    >
                      <IconCameraFilled size={14} />
                    </button>
                  )}
                </div>
              </ContextMenu>
              <div className="min-w-0 flex-1">
                {/* Edit/Open Book PDF live in the top toolbar
                    above — this row is now just the title, no
                    longer needs its own justify-between wrapper since
                    there's nothing left to push to the opposite side. */}
                <div className="mb-2">
                  <h1 className="font-display text-2xl font-medium text-ink">
                    {book.bookTitle}
                    {book.workOpusNumber ? ` (${book.workOpusNumber})` : ''}
                  </h1>
                  <p className="text-base text-ink-soft">
                    {/* Composer/Arranger names link to their own Person
                        Details page, mirroring Piece Details' own header
                        row (PiecePage.tsx) — same bullet-fused "Composer •
                        arr. Arranger" convention as the old plain-string
                        bookComposerPart (lib/formatBookMeta.ts), just
                        JSX-capable now via PersonNameLinks. Falls back to
                        publisher (plain text, not a Person) when the book
                        has neither composer nor arranger — ValidateBook
                        requires one of composer/arranger/publisher, so this
                        is never blank. Scoped to this one header row only,
                        same as Piece Details — formatBookMeta/
                        bookComposerPart themselves are untouched and still
                        used as plain strings everywhere else (grid/list
                        cards, Piece Details' own Source Book card). */}
                    {(() => {
                      const composerNames = joinNames(book.composer.map((p) => p.name))
                      const arrangerNames = joinNames(book.arranger.map((p) => p.name))
                      const composerPart: ReactNode = composerNames ? (
                        <>
                          <PersonNameLinks people={book.composer} />
                          {arrangerNames && (
                            <>
                              {' '}
                              • arr. <PersonNameLinks people={book.arranger} />
                            </>
                          )}
                        </>
                      ) : arrangerNames ? (
                        <>
                          arr. <PersonNameLinks people={book.arranger} />
                        </>
                      ) : (
                        book.publisher
                      )
                      const parts = [composerPart, book.yearPublished].filter(
                        (part): part is NonNullable<typeof part> => !!part,
                      )
                      return parts.map((part, index) => (
                        <span key={index}>
                          {index > 0 && ' • '}
                          {part}
                        </span>
                      ))
                    })()}
                  </p>
                </div>

                {(book.sheetType ||
                  book.instruments.length > 0 ||
                  (book.userTags ?? []).length > 0) && (
                  <div className="mt-1 mb-1.5 flex flex-wrap gap-1.5">
                    {/* Your tags first, green as your own data (Piece
                        Details' pills), each opening the Books library
                        filtered by it; its pieces carry them too. */}
                    {(book.userTags ?? []).map((tag) => (
                      <Link
                        key={tag.id}
                        to={`/books?userTagId=${tag.id}`}
                        className="rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent/20"
                      >
                        {tag.name}
                      </Link>
                    ))}
                    {book.sheetType && (
                      <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-ink-soft">
                        {book.sheetType.name}
                      </span>
                    )}
                    {book.instruments.map((instrument) => (
                      <span
                        key={instrument.id}
                        className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-ink-soft"
                      >
                        {instrument.name}
                      </span>
                    ))}
                  </div>
                )}

                {book.description && (
                  <div className="mt-3.5 max-w-[60ch] text-sm text-ink-soft">
                    <MarkdownText>{book.description}</MarkdownText>
                  </div>
                )}

                {fields.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap gap-x-8 gap-y-3">
                    {fields.map((field) => (
                      // min-w-0 + break-words: a flex item's default
                      // min-width is `auto` (its own content's intrinsic
                      // minimum), not 0 — a long value with no natural
                      // break point (e.g. an underscore-joined filename)
                      // has an enormous min-content width, forcing this
                      // item wider than its own flex-wrap container rather
                      // than wrapping (confirmed via computed styles: this
                      // div was rendering 298px wide inside a 269px
                      // parent). min-w-0 lets it shrink to fit; break-words
                      // (overflow-wrap: break-word) is what actually gives
                      // long unbroken runs a place to wrap once it does.
                      <div key={field.label} className="min-w-0 break-words">
                        <dt className="mb-0.5 text-xs tracking-wide text-ink-soft uppercase">
                          {field.label}
                        </dt>
                        <dd className="text-sm text-ink">{field.value}</dd>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Pieces — deliberately NOT a card, just spacing below the header
              card. */}
          <div className="mt-6 bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 pb-4">
              <h2 className="font-display text-base font-bold text-ink-soft">
                {pieces
                  ? `${pieces.length} ${pieces.length === 1 ? 'piece' : 'pieces'} in this book`
                  : '…'}
              </h2>
              <ViewModeToggle value={viewMode} onChange={setViewMode} />
            </div>
            <div className="px-6 pb-5">
              {piecesLoading && <p className="text-ink-soft">Loading…</p>}
              {pieces && pieces.length === 0 && (
                <EmptyState
                  title="No pieces yet"
                  detail="Pieces from this book will appear here, in page order."
                  className="py-6"
                />
              )}
              {pieces &&
                pieces.length > 0 &&
                (viewMode === 'grid' ? (
                  <PieceGrid pieces={pieces} />
                ) : (
                  <PieceList pieces={pieces} />
                ))}
            </div>
          </div>
        </div>
      )}
      {book && (
        <EditBookModal book={book} open={bookEditOpen} onClose={() => setBookEditOpen(false)} />
      )}
    </div>
  )
}
