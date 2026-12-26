import {
  useCallback,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { startDownload } from '../lib/download'
import { useMeasuredHeight } from '../hooks/useMeasuredHeight'
import { PIECE_PAGE_MAX_H } from '../lib/layout'
import { useKeepInView } from '../hooks/useKeepInView'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
  IconHeart,
  IconHeartFilled,
  IconFiles,
  IconImageInPicture,
  IconMusic,
  IconPlayerPlay,
  IconPlaylistAdd,
  IconPlaylistFilled,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react'
import { getBook } from '../api/books'
import type { Book } from '../api/types'
import { copyToClipboard } from '../lib/clipboard'
import { COPYRIGHT_BADGE_META, copyrightTooltipText } from '../lib/copyrightBadge'
import { hyphenateISBN } from '../lib/isbn'
import { joinNames, pieceTitleCredit } from '../lib/joinNames'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { usePageTitle } from '../lib/usePageTitle'
import { yearWrittenSource } from '../lib/yearWrittenSource'
import { DownloadLink } from '../components/DownloadLink'
import { HitArea } from '../components/HitArea'
import { PersonNameLinks } from '../components/PersonNameLinks'
import {
  deletePiece,
  getCitation,
  getPiece,
  getPieceFileUrl,
  getPiecePageUrl,
  getPieceThumbnailUrl,
  getRandomPiece,
  replacePieceFile,
  setPiecePracticeStatus,
  setPieceSkippedPages,
  setPieceThumbnailPage,
  updatePiece,
} from '../api/pieces'
import { listPracticeStatuses } from '../api/lookups'
import { listPieceSetlistMemberships } from '../api/setlists'
import {
  addToPracticeList,
  getPracticed,
  getPracticeList,
  removeFromPracticeList,
} from '../api/practiceList'
import { getUserSettings } from '../api/userSettings'
import { useToday } from '../hooks/useToday'
import { formatDateOnly } from '../lib/dateOnly'
import { AddToSetlistPicker } from '../components/AddToSetlistPicker'
import { AddToBinderPicker } from '../components/AddToBinderPicker'
import { BinderCheckIcon, BinderPlusIcon } from '../components/BinderIcons'
import { getBinderStandings } from '../api/binders'
import { ApiError } from '../api/client'
import { pieceToWriteRequest } from '../lib/pieceToWriteRequest'
import { secondsToMMSS } from '../lib/duration'
import { EditBookModal } from '../components/EditBookModal'
import { EditPieceModal } from '../components/EditPieceModal'
import { InfoTooltip } from '../components/InfoTooltip'
import {
  annotationExportBlocked,
  getPieceAnnotationSummary,
  withAnnotations,
} from '../api/annotations'
import { MarkdownText } from '../components/MarkdownText'
import { PageLightbox } from '../components/PageLightbox'
import { ManagePagesModal } from '../components/ManagePagesModal'
import { SkippedBadge } from '../components/SkippedBadge'
import { shownRange } from '../lib/sheetViewerSpreads'
import { personCreditPart } from '../lib/joinNames'
import { PracticeStatusIcon } from '../components/PracticeStatusIcon'
import { PracticeStatusStrip } from '../components/PracticeStatusStrip'
import { confirmAction, showAlert } from '../lib/dialogs'
import { EDIT_PIECE_KEYS, useShortcuts } from '../lib/shortcuts'
import { usePageVersion, useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { PHONE_BUTTON, PHONE_CARET, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'

// Mirrors UploadPage's own cap (backend's MaxUploadBytes) — same reasoning
// as there: reject an oversized file instantly rather than after a slow
// upload attempt.
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024

function validateReplacementFile(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Only PDF files are supported.'
  if (file.size > MAX_UPLOAD_BYTES) return 'File exceeds the 500 MB upload limit.'
  return null
}

function formatDuration(seconds: number | null): string | null {
  if (seconds == null) return null
  return secondsToMMSS(seconds)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

// IMSLP's "ReverseLookup" special page resolves a work/file number straight
// to its page — no need to know the piece's title or composer to link to
// it. Built from the field's own displayed value verbatim (whatever's
// actually shown, prefix or not) rather than re-deriving/stripping it —
// this is a separate, deliberately dumb pass-through, not the citation's
// own stripImslpPrefix logic (internal/handlers/citation.go), which only
// applies at citation-format time.
function imslpReverseLookupUrl(imslpNumber: string): string {
  return `https://imslp.org/index.php?title=Special:ReverseLookup&action=submit&indexsearch=${encodeURIComponent(imslpNumber)}`
}

// The Source Book card's right-hand identifier slot shows either ISBN or
// IMSLP no. — never both. IMSLP always wins when both are
// set (same "IMSLP wins the fallback" rule buildCitation already applies
// to publisherId/ISBN in the citation string): "IMSLP #{number}" takes
// the ISBN's own slot rather than the
// ISBN just being hidden with nothing replacing it, since this is a
// single-line summary that always wants exactly one identifier shown, not
// a full field list like Book Details (where the row simply doesn't
// render at all). Strips any "IMSLP" label already baked into the stored
// value (legacy data, same as the backend's own stripImslpPrefix) so the
// "IMSLP #" prefix here never doubles up.
function bookIdentifierLabel(book: Book): string | null {
  if (book.imslpNumber) return `IMSLP #${book.imslpNumber.replace(/^\s*imslp[\s:#-]*/i, '')}`
  if (book.isbn) return hyphenateISBN(book.isbn)
  return null
}

// `source` defaults to "book" for every ordinary book-inheritable field.
// Year Written's own extended fallback chain (piece's own Copyright Year,
// checked before the book's Year Published — see lib/yearWrittenSource.ts)
// passes "copyright year" instead when that's actually where the value
// came from — "Inherited from book" would be a real factual error there,
// not just imprecise wording, since no book is involved at all.
function InheritedNote({ compact, source = 'book' }: { compact?: boolean; source?: string }) {
  return (
    <InfoTooltip
      message={`Inherited from ${source}`}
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

// Inheritance is book-level metadata, not user-specific data — kept
// neutral (hollow, bordered) so accent green stays reserved for things the
// user themselves entered (userTags, userNotes, favorite, practiceStatus).
function EffectiveValue({
  value,
  inherited,
  source,
}: {
  value: ReactNode
  inherited: boolean
  source?: string
}) {
  if (!value) return <span className="text-ink-soft/50">—</span>
  // A Fragment, not an inline-flex wrapper span — a real bug found
  // against the composer row specifically (a long list of names):
  // `inline-flex` makes this an atomic inline-level box from the
  // *outer* paragraph's own perspective, sized once via shrink-to-fit
  // against the available width. That resolved width doesn't reliably
  // match the box's own longest wrapped-text line — browsers can size it
  // wider — so a following sibling (composer row's own arranger span)
  // gets placed after the *whole box's* right edge, not after wherever
  // the box's own text visually ends on its last internal line, and drops
  // to an entirely new row below the box instead of continuing on it.
  // Removing the wrapper means `value` (here, PersonNameLinks' own plain
  // <span>) becomes a genuinely plain child of whatever the caller
  // renders it inside, letting real inline text reflow carry the trailing
  // "inherited" badge onto whatever room is actually left on the last
  // wrapped line, exactly like normal wrapped text does. The badge's own
  // spacing moves from the old wrapper's `gap-1.5` to a plain `ml-1.5` on
  // its own tiny wrapping span — safe unlike the value's own wrapper,
  // since the badge's short fixed text never itself wraps across lines.
  return (
    <>
      {value}
      {inherited && (
        <span className="ml-1.5">
          <InheritedNote source={source} />
        </span>
      )}
    </>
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
  title,
  className = '',
}: {
  icon: ReactNode
  label: string
  onClick?: () => void
  disabled?: boolean
  title?: string
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`relative flex cursor-pointer items-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent disabled:opacity-50 disabled:hover:border-border ${className} ${PHONE_BUTTON}`}
    >
      <HitArea />
      {icon}
      {label}
    </button>
  )
}

export function PiecePage() {
  const thumbVersion = useThumbnailVersion()
  const pageVersion = usePageVersion()
  const { id } = useParams<{ id: string }>()
  const pieceId = Number(id)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()

  // "Back to X": every entry point into this page (Library/Favorites/
  // Currently Practicing's cards, Book Details' pieces list, Upload's
  // post-upload views) passes `state: { backLabel }` when it navigates
  // here — see ClickableCard.tsx's
  // own `state` prop and each of those call sites. React Router numbers
  // the app's own history entries from 0 (`history.state.idx`), so an index
  // of 0 means no page of the app sits behind this one (the piece URL opened
  // directly, or the Sheet Viewer's Exit replacing a viewer opened that way)
  // — then there's nothing for a real "back" to do, so fall back to the
  // Library rather than navigating the browser to whatever came before.
  // `location.key` can't tell: a replaced entry has a key of its own.
  const backLabel = (location.state as { backLabel?: string } | null)?.backLabel
  const hasBackHistory =
    location.key !== 'default' && ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0

  function handleBack() {
    if (hasBackHistory) {
      navigate(-1)
    } else {
      navigate('/')
    }
  }

  const {
    data: piece,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['piece', pieceId],
    queryFn: () => getPiece(pieceId),
  })

  const notFound = error instanceof ApiError && error.code === 'NOT_FOUND'

  usePageTitle(
    piece &&
      (() => {
        // A freshly uploaded piece can legitimately have neither a
        // composer nor an arranger yet — handleCreatePiece deliberately
        // skips api.ValidatePiece's composer-or-arranger requirement,
        // which only applies to the Edit Piece/Book save flows (a
        // title-only piece would otherwise render the tab title as
        // "CoverLetter by" with a dangling "by" and nothing after it).
        // Same "omit the segment cleanly, including its own separator"
        // convention downloadFilename already uses server-side for this
        // exact kind of optional piece.
        const credit = pieceTitleCredit(
          piece.composer.values.map((p) => p.name),
          piece.arranger.values.map((p) => p.name),
        )
        return credit ? `${piece.title} by ${credit}` : piece.title
      })(),
  )

  const { data: book } = useQuery({
    queryKey: ['book', piece?.sourceBookId],
    queryFn: () => getBook(piece!.sourceBookId!),
    enabled: piece?.sourceBookId != null,
  })

  const { data: citationData } = useQuery({
    queryKey: ['piece', pieceId, 'citation'],
    queryFn: () => getCitation(pieceId),
    enabled: !!piece,
  })

  // Load the preview at the piece's chosen thumbnail page, resetting
  // whenever we navigate to a different piece, without an effect — React
  // Router reuses this component instance across sibling route matches, so
  // pieceId can change without a remount. This is the render-time
  // "adjusting state when a prop changes" pattern rather than an effect,
  // since an effect here would cause an extra cascading render. Waits for
  // `piece` to actually be loaded (pageResetFor starts null) since
  // thumbnailPage isn't known until then.
  // Opens on the thumbnail page, or the first page Manage Pages leaves
  // shown when that one is skipped.
  const [page, setPage] = useState(1)
  const [pageResetFor, setPageResetFor] = useState<number | null>(null)
  if (piece && pageResetFor !== pieceId) {
    setPageResetFor(pieceId)
    const { first, last } = shownRange(piece.pageCount, piece.skipStart, piece.skipEnd)
    setPage(
      piece.thumbnailPage >= first && piece.thumbnailPage <= last ? piece.thumbnailPage : first,
    )
  }

  const me = useAuth()
  const canDownload = hasPermission(me, 'download')
  const canEdit = hasPermission(me, 'edit')
  const canDelete = hasPermission(me, 'delete')
  const canUpload = hasPermission(me, 'upload')
  const canCreate = hasPermission(me, 'create')
  const canPractice = hasPermission(me, 'practice')
  // The practice status pill's strip (in the header): the viewer's own
  // statuses (one cache entry with every piece menu), saved through the
  // practice-status endpoint, never the full piece edit.
  const [statusOpen, setStatusOpen] = useState(false)
  const statusRef = useRef<HTMLDivElement>(null)
  const statusMenuRef = useRef<HTMLDivElement>(null)
  useDismiss(statusOpen, statusRef, () => setStatusOpen(false))
  useKeepInView(statusMenuRef, statusOpen)
  const { data: practiceStatuses = [] } = useQuery({
    queryKey: ['practice-statuses'],
    queryFn: listPracticeStatuses,
    enabled: canPractice,
  })
  const practiceStatusMutation = useMutation({
    mutationFn: (status: string | null) => setPiecePracticeStatus(pieceId, status),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not set the practice status.')
    },
  })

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
  const [replaceConfirming, setReplaceConfirming] = useState(false)
  const [replaceProgress, setReplaceProgress] = useState(0)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [tempoOpen, setTempoOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [bookEditOpen, setBookEditOpen] = useState(false)
  const [copyToast, setCopyToast] = useState<{ x: number; y: number } | null>(null)
  const [addToSetlistOpen, setAddToSetlistOpen] = useState(false)
  const addToSetlistButtonRef = useRef<HTMLButtonElement>(null)
  const [addToBinderOpen, setAddToBinderOpen] = useState(false)
  const addToBinderButtonRef = useRef<HTMLButtonElement>(null)
  const replaceFileInputRef = useRef<HTMLInputElement>(null)

  // The Practice List (Sheet Viewer): the list icon in the title row adds the piece or takes
  // it off, and More info's "Last practiced" (left out while Track practice
  // is off in User Settings). Both need `practice`, like the viewer.
  const today = useToday()
  const { data: practiceList } = useQuery({
    queryKey: ['practice-list', today],
    queryFn: () => getPracticeList(today),
    enabled: canPractice,
  })
  const onPracticeList = !!practiceList?.some((e) => e.piece.id === pieceId)
  const practiceListMutation = useMutation({
    mutationFn: async (add: boolean) => {
      if (add) await addToPracticeList([pieceId])
      else await removeFromPracticeList(pieceId)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practice-list'] }),
  })
  const { data: userSettings } = useQuery({
    queryKey: ['user-settings'],
    queryFn: getUserSettings,
    enabled: canPractice,
  })
  const trackPractice = canPractice && userSettings?.trackPractice !== false
  // Download PDF + Annotations: whether there's anything to export (the
  // item fades with the reason when not). Marks are saved by the viewer
  // outside any mutation, so this is fetched fresh on each visit.
  const { data: annotationSummary } = useQuery({
    queryKey: ['piece', pieceId, 'annotation-summary'],
    queryFn: () => getPieceAnnotationSummary(pieceId),
    enabled: canPractice,
    staleTime: 0,
  })
  const annotationsBlocked = annotationExportBlocked(annotationSummary, 'piece')
  const { data: practiced } = useQuery({
    queryKey: ['practiced', pieceId, today],
    queryFn: () => getPracticed(pieceId, today),
    enabled: trackPractice,
  })

  // Whether the piece is in an upcoming set, shown on the Add to Setlist
  // button. Same bulk membership fetch every other call site
  // (PieceGridCard/PieceListCard/AddToSetlistPicker) shares.
  const { data: setlistMemberships = [] } = useQuery({
    queryKey: ['setlist-memberships'],
    queryFn: listPieceSetlistMemberships,
  })
  // In a set that isn't archived (undated sets count).
  const inUpcomingSet = setlistMemberships.some(
    (m) => m.pieceId === piece?.id && !m.setlistArchived,
  )
  // Whether the piece is in any binder (added, or found by a smart binder's
  // search), shown on the Add to Binder button; the picker shares the query.
  const { data: binderStandings = [] } = useQuery({
    queryKey: ['binder-standings', pieceId],
    queryFn: () => getBinderStandings(pieceId),
    enabled: canCreate && Number.isFinite(pieceId),
  })
  const inABinder = binderStandings.some(
    (s) => s.standing === 'added' || s.standing === 'matched' || s.standing === 'viaBook',
  )

  const favoriteMutation = useMutation({
    mutationFn: () =>
      updatePiece(piece!.id, { ...pieceToWriteRequest(piece!), favorite: !piece!.favorite }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
    },
  })

  // Keyboard shortcuts (lib/shortcuts.ts — ignored while typing or with a
  // window open). Each mirrors a button here and does nothing when that
  // button is faded for this viewer.
  const downloadLinkRef = useRef<HTMLAnchorElement>(null)
  const citationButtonRef = useRef<HTMLButtonElement>(null)
  useShortcuts(
    piece
      ? [
          { key: 'e', label: 'Edit piece', enabled: canEdit, run: () => setEditOpen(true) },
          {
            key: 'l',
            label: 'Toggle favorite',
            // Favoriting saves the whole piece, which needs edit permission.
            enabled: canEdit,
            run: () => favoriteMutation.mutate(),
          },
          { key: 'p', label: 'Open the page viewer', run: () => setLightboxOpen(true) },
          {
            key: 'd',
            label: 'Download PDF',
            enabled: canDownload,
            run: () => downloadLinkRef.current?.click(),
          },
          {
            // A for annotations, beside D (the Sheet Viewer's A is
            // Annotate). Its menu item is in the closed dropdown, so it
            // starts the download itself; inert, like the faded item, when
            // there's nothing to export.
            key: 'a',
            label: 'Download PDF + annotations',
            enabled: canDownload && canPractice && !!annotationSummary && !annotationsBlocked,
            run: () => startDownload(withAnnotations(getPieceFileUrl(piece.id))),
          },
          {
            key: 's',
            label: 'Add to setlist',
            enabled: canCreate,
            run: () => setAddToSetlistOpen(true),
          },
          {
            key: 'c',
            label: 'Copy citation',
            enabled: !!citationData,
            run: () => {
              const rect = citationButtonRef.current?.getBoundingClientRect()
              if (citationData && rect) {
                copyWithToast(citationData.citation, rect.left + rect.width / 2, rect.top)
              }
            },
          },
        ]
      : [],
    {
      title: 'Piece Details',
      reference: canEdit ? { title: 'In Edit Piece', rows: EDIT_PIECE_KEYS } : undefined,
    },
  )

  const replaceMutation = useMutation({
    mutationFn: (file: File) => {
      setReplaceProgress(0)
      return replacePieceFile(piece!.id, file, setReplaceProgress)
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['setlist'] })
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      setReplaceConfirming(false)
      setPage(1)
    },
  })

  // Manage Pages: skips pages at the start and end in the Sheet Viewer and
  // the Set PDF. The server may move the thumbnail off a skipped page.
  const [managePagesOpen, setManagePagesOpen] = useState(false)
  const skippedPagesMutation = useMutation({
    mutationFn: ({ start, end }: { start: number; end: number }) =>
      setPieceSkippedPages(piece!.id, start, end),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      // Setlist page totals follow the Set PDF, which leaves skipped pages out.
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      queryClient.invalidateQueries({ queryKey: ['setlist'] })
    },
  })

  const setThumbnailMutation = useMutation({
    mutationFn: (thumbnailPage: number) => setPieceThumbnailPage(piece!.id, thumbnailPage),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      // Library cards read thumbnailPage too — invalidate so they pick up
      // the new selection next time they're shown, not just this page.
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
    },
  })

  // The dice button — a fresh mutation each click rather than a query, since
  // this is an action ("roll again"), not data this page reads on its own;
  // navigating seeds ['piece', <new id>] fresh the normal way (Piece Details page's
  // own useQuery above), so there's no need to also populate the cache here.
  const randomPieceMutation = useMutation({
    meta: { readOnly: true },
    mutationFn: getRandomPiece,
    // Deliberately does NOT forward this page's own location.state: each
    // roll pushes a real new history entry (no `replace`), so a real
    // "back" only ever undoes one roll, landing on the piece just left
    // behind — not on wherever the chain originally started. Forwarding
    // the old backLabel here would make the button claim "Back to
    // Library"/"Back to Book" while actually navigating to the previous
    // random piece, a real label/behavior mismatch. Leaving state unset
    // instead falls back to the plain "Back" label (hasBackHistory is
    // still true), which matches what the button actually does.
    onSuccess: (randomPiece) => navigate(`/pieces/${randomPiece.id}`),
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not find a random piece.')
    },
  })

  // Same hard-delete-with-confirm mutation as PieceContextMenu's own
  // "Delete Piece" (library right-click menu) — this toolbar button is a
  // second entry point to the identical action, not a different one, so it
  // reuses the exact confirmation wording. Unlike the context menu (which
  // deletes a card out of a list the user stays on), deleting from this
  // page removes the very piece being viewed, so success navigates back to
  // the library instead of just invalidating queries in place.
  const deleteMutation = useMutation({
    mutationFn: () => deletePiece(piece!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
      queryClient.invalidateQueries({ queryKey: ['setlist-memberships'] })
      queryClient.invalidateQueries({ queryKey: ['setlist'] })
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      navigate('/')
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not delete this piece.')
    },
  })

  async function handleDelete() {
    if (!piece) return
    const confirmed = await confirmAction({
      title: `Delete "${piece.title}"?`,
      message: "This can't be undone.",
      confirmLabel: 'Delete piece',
    })
    if (confirmed) deleteMutation.mutate()
  }

  function handleReplaceFileChosen(file: File) {
    const validationError = validateReplacementFile(file)
    if (validationError) {
      showAlert(validationError)
      return
    }
    replaceMutation.mutate(file)
  }

  // Shared by the citation button and the file hash's copy button below —
  // same "copy this text, show a toast at the click point" behavior either
  // way, just different source text. Toast only fires once copyToClipboard
  // actually confirms the write succeeded (see that helper's own comment
  // for why the old bare navigator.clipboard call silently did nothing —
  // while still showing "Copied!" — on Firefox/Safari over plain HTTP).
  function copyWithToast(text: string, x: number, y: number) {
    void copyToClipboard(text).then((copied) => {
      if (!copied) return
      setCopyToast({ x, y })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }

  function handleCopy(text: string, event: MouseEvent) {
    copyWithToast(text, event.clientX, event.clientY)
  }

  function handleCopyCitation(event: MouseEvent) {
    if (!citationData) return
    handleCopy(citationData.citation, event)
  }

  // A page Manage Pages skips shows a Skipped badge on the preview.
  const shownPages = piece && shownRange(piece.pageCount, piece.skipStart, piece.skipEnd)
  const pageSkipped = !!shownPages && (page < shownPages.first || page > shownPages.last)

  return (
    // py- (not pt-only, as before) — this page had no bottom padding at
    // all, so a long citation string (or any tall page) ran flush into
    // the app footer with nothing separating them.
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-6 md:px-8">
      {/* Edit Piece is a proper labeled button in this top toolbar row,
          matching every other action button on this page (Download PDF,
          Replace File, Use Page as Thumbnail). Only rendered once piece
          has loaded; nothing to edit before then.
          flex-wrap + whitespace-nowrap below: at phone widths, the back
          link and the button group don't both fit on one row, and without
          this the back link breaks mid-phrase while "Edit Piece" wraps
          inside its own button. The row wraps instead: the back link
          gets its own line, the button group drops to a second line below
          it. */}
      <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        <button
          type="button"
          onClick={handleBack}
          className="relative inline-flex min-h-9.5 w-fit cursor-pointer items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
        >
          <HitArea />
          <IconArrowLeft size={24} />
          Back{backLabel ? ` to ${backLabel}` : hasBackHistory ? '' : ' to Library'}
        </button>
        {piece && (
          <div className="ml-auto flex items-center gap-2 touch:gap-3">
            {/* Delete Piece, icon-only, leftmost in the group, permanently
                red. Same destructive action as PieceContextMenu's "Delete
                Piece" (library right-click menu) — handleDelete above
                reuses its exact confirmation wording — now also reachable
                directly from the page. */}
            {/* Hidden, divider and all, without `delete`. */}
            {canDelete && (
              <>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleteMutation.isPending}
                  aria-label="Delete Piece"
                  title="Delete Piece"
                  className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger disabled:opacity-50 ${PHONE_SQUARE_BUTTON}`}
                >
                  <HitArea />
                  <IconTrash size={18} />
                </button>
                <span aria-hidden="true" className="h-6 w-px bg-border" />
              </>
            )}
            {/* Icon-only, no label — this is a "roll again" action, not a
                page-editing one, so it doesn't belong grouped visually with
                Edit Piece as if it were another labeled action of the same
                kind. Same bordered-square treatment as other icon-only
                buttons elsewhere (e.g. Book Details' edit-pencil button). */}
            <button
              type="button"
              onClick={() => randomPieceMutation.mutate()}
              disabled={randomPieceMutation.isPending}
              aria-label="Random Piece"
              title="Random Piece"
              className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent disabled:opacity-50 ${PHONE_SQUARE_BUTTON}`}
            >
              <HitArea />
              <IconDice5 size={18} />
            </button>
            {/* Add to Setlist (decision 2) — one of this feature's three
                add-to-setlist entry points (the others: the Library
                grid/list card's own context menu, and the Setlist page's
                own bulk "Add pieces" picker, not built yet). Positioned
                immediately to the left of Edit Piece — both are "editing/
                organizing the piece" actions, grouped with no divider
                between them, same as the approved mockup
                (PieceDetailsSample.tsx). Its popover is the exact same
                AddToSetlistPicker the Library grid/list cards use —
                addToSetlistButtonRef anchors its portaled position (see
                that component's own top comment for why it's a portal).
                Hidden entirely, not shown faint, without the `create`
                permission — setlists are the one thing it covers. */}
            {/* Add to Binder (1A of
                https://claude.ai/artifact/RFV1bwvJwPRWLJfPbBYt1x): right
                before Add to Setlist, both "organize this piece" actions.
                Green while the piece is in any binder, as the setlist button
                is for an upcoming set. Hidden without `create`, like it. */}
            {canCreate && (
              <div>
                <button
                  ref={addToBinderButtonRef}
                  type="button"
                  onClick={() => setAddToBinderOpen((o) => !o)}
                  aria-label={inABinder ? 'In a binder. Add to Binder' : 'Add to Binder'}
                  title={inABinder ? 'In a binder • Add to Binder' : 'Add to Binder'}
                  className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised hover:border-accent ${inABinder ? 'text-accent' : 'text-ink'} ${PHONE_SQUARE_BUTTON}`}
                >
                  <HitArea />
                  {inABinder ? <BinderCheckIcon size={18} /> : <BinderPlusIcon size={18} />}
                </button>
                {addToBinderOpen && (
                  <AddToBinderPicker
                    piece={{
                      id: piece.id,
                      title: piece.title,
                      composer: piece.composer.values[0]?.name ?? '',
                    }}
                    anchorRef={addToBinderButtonRef}
                    onClose={() => setAddToBinderOpen(false)}
                  />
                )}
              </div>
            )}
            {canCreate && (
              <div>
                {/* It also shows whether the piece is in an upcoming set
                    (one that isn't archived; undated sets count): its
                    calendar-plus turns into a green calendar-check, as the
                    Practice List and heart icons turn green when on
                    (option A of a side-by-side,
                    https://claude.ai/artifact/LHvR41GDAtnmKMsvSRXmNs). It
                    replaced a separate calendar indicator in the title
                    row. */}
                <button
                  ref={addToSetlistButtonRef}
                  type="button"
                  onClick={() => setAddToSetlistOpen((o) => !o)}
                  aria-label={
                    inUpcomingSet ? 'In an upcoming set. Add to Setlist' : 'Add to Setlist'
                  }
                  title={inUpcomingSet ? 'In an upcoming set • Add to Setlist' : 'Add to Setlist'}
                  className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised hover:border-accent ${inUpcomingSet ? 'text-accent' : 'text-ink'} ${PHONE_SQUARE_BUTTON}`}
                >
                  <HitArea />
                  {inUpcomingSet ? <IconCalendarCheck size={18} /> : <IconCalendarPlus size={18} />}
                </button>
                {addToSetlistOpen && (
                  <AddToSetlistPicker
                    pieceId={piece.id}
                    anchorRef={addToSetlistButtonRef}
                    onClose={() => setAddToSetlistOpen(false)}
                  />
                )}
              </div>
            )}
            {canEdit && (
              <ActionButton
                icon={<IconEditFilled size={16} />}
                label="Edit piece"
                onClick={() => setEditOpen(true)}
              />
            )}
          </div>
        )}
      </div>

      {isLoading && <p className="text-ink-soft">Loading…</p>}

      {isError && notFound && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="font-display text-3xl font-medium text-ink">Piece not found</h1>
          <p className="text-ink-soft">It may have been deleted or moved.</p>
        </div>
      )}

      {isError && !notFound && (
        <p className="text-ink-soft">
          {error instanceof ApiError ? error.message : 'Could not load this piece.'}
        </p>
      )}

      {piece && (
        /* Two columns from lg: (the page and its buttons on the left, the
            header and details on the right); one column below that, read
            header, then page and buttons, then details. Three grid items
            placed by order below lg: and by row and column from it; the
            preview spans both of the right column's rows. */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-8">
          {/* ---- Preview column (§7/§14: dominates ~half the view) ---- */}
          <div
            style={{ '--row-h': rowHeight ? `${rowHeight}px` : undefined } as CSSProperties}
            className="order-2 flex flex-col gap-3 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1"
          >
            {/* No forced aspect ratio — a fixed portrait box made
                landscape pieces small and letterboxed. The frame hugs the
                page at its own shape: as wide as the column allows up to
                448px (thumbnails render at 100dpi, wider than that), and no
                taller than leaves the button row on screen too
                (PIECE_PAGE_MAX_H), narrowing to keep the page's shape. */}
            <div className="relative mx-auto flex w-fit max-w-[min(28rem,100%)] items-center justify-center overflow-hidden rounded-lg border border-border bg-paper-raised shadow-sm">
              {/* Lightbox trigger — see PageLightbox.tsx's own comment for
                  why it's a standalone component rather than reusing
                  Modal. The whole thumbnail is clickable, not just the
                  corner badge — the badge is a discoverability hint, not
                  the only hit target. */}
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label={`View page ${page} larger`}
                className="block cursor-zoom-in"
              >
                <img
                  src={getPieceThumbnailUrl(piece.id, page, thumbVersion(piece.fileHash))}
                  alt={`Page ${page} of ${piece.title}`}
                  className={`score-page block h-auto w-auto max-w-full ${PIECE_PAGE_MAX_H}`}
                />
              </button>
              {pageSkipped && <SkippedBadge className="absolute top-2.5 left-2.5" />}

              {/* Always-visible "view larger" hint, not a hover reveal —
                  same device-aware reasoning as the lightbox's own zoom
                  hint: this has to be discoverable by tap alone.
                  Top-right since the page-cycle capsule already owns the
                  bottom edge. */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-2.5 right-2.5 flex items-center justify-center rounded-full bg-scrim/80 p-1.5 text-white shadow-md backdrop-blur-sm"
              >
                <IconArrowsDiagonal size={14} />
              </div>

              {/* Page cycle control, floating over the bottom edge of the
                  preview itself rather than as a separate row underneath —
                  keeps the preview column shorter and reads as one piece of
                  chrome instead of two. Stops and greys out at the
                  first/last page rather than wrapping around, per §12.
                  Hidden entirely for a single-page piece, same convention
                  as the shared PageCycleControl on library cards. */}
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
                imageUrl={getPieceThumbnailUrl(piece.id, page, thumbVersion(piece.fileHash))}
                // The Sheet Viewer's 300ppi page, sharp when zoomed in.
                // Its endpoint needs `practice`, like the viewer.
                fullImageUrl={
                  canPractice
                    ? getPiecePageUrl(piece.id, page, pageVersion(piece.fileHash))
                    : undefined
                }
                alt={`Page ${page} of ${piece.title}`}
                page={page}
                pageCount={piece.pageCount}
                badge={pageSkipped ? <SkippedBadge /> : undefined}
                onClose={() => setLightboxOpen(false)}
                onPrev={() => setPage((p) => Math.max(1, p - 1))}
                onNext={() => setPage((p) => Math.min(piece.pageCount, p + 1))}
              />
            )}

            {/* Download / Replace File — act on the file the preview above
                shows, so both sit with the preview rather than in the info
                column's field list. */}
            <div
              ref={rowRef}
              className="flex flex-wrap items-center justify-center gap-2 touch:gap-3"
            >
              {/* Play — opens the piece in the Sheet Viewer, the page's one
                  primary action, so it carries the accent-solid treatment.
                  Adding the piece to the Practice List is the list icon
                  in the title row. Hidden
                  without `practice`, which gates the whole viewer. */}
              {canPractice && (
                <Link
                  to={`/pieces/${piece.id}/play`}
                  // Lets the viewer's "Exit to details page" come back here
                  // rather than stack a second copy of this page.
                  state={{ fromPiece: piece.id }}
                  className={`relative flex items-center gap-2 rounded-md bg-accent-fill px-4 py-2 font-display text-sm font-medium text-white hover:bg-accent-fill/90 ${PHONE_BUTTON}`}
                >
                  <HitArea />
                  <IconPlayerPlay size={16} />
                  Play
                </Link>
              )}

              {/* Positioning context lives on this outer div, not the
                  inner pill — the inner div's own overflow-hidden (needed
                  so the two buttons share one rounded pill outline) was
                  clipping the dropdown panel below into total invisibility
                  despite it otherwise being laid out and styled correctly
                  (real geometry, opacity 1, z-10) — overflow-hidden clips
                  any absolutely-positioned descendant whose containing
                  block is that same box, which this was, since it was the
                  nearest position:relative ancestor. Found via computed
                  styles/bounding-box during live verification, not visible
                  from reading the JSX alone. */}
              {canDownload && (
                // touch:mr-2: the caret's tap area reaches rightward past it.
                <div className="relative touch:mr-3">
                  {/* Download PDF — still a split button (main action + a
                    caret opening "Download piece PDF"/"Download PDF +
                    Annotations"), but recolored to the same bordered/
                    paper-raised palette every other action button here
                    uses, now that Play owns the accent-solid treatment —
                    ported from the mockup once approved there. The real
                    whole split button is hidden without `download`. */}
                  {/* Hover feedback: a direct correction — an outer-wrapper
                    `hover:border-accent` highlighted the whole pill
                    regardless of which segment was hovered, silently
                    skipping the divider between them (it stayed neutral
                    even while the outer edge went accent). Each segment
                    now owns its own full border instead; the caret pulls
                    `-ml-px` to overlap the main action's own right border
                    into one 1px seam at rest, and `hover:z-10` lifts
                    whichever segment is hovered above its neighbor at
                    that shared line before `hover:border-accent` (or
                    `enabled:hover:*` on the caret, which can be
                    genuinely disabled) recolors it — so the seam
                    genuinely recolors from whichever side is actually
                    hovered, not always from the same one. The disabled
                    variant of the main action gets no hover classes at
                    all, matching this page's other disabled buttons. */}
                  <div className="flex">
                    <DownloadLink
                      ref={downloadLinkRef}
                      href={getPieceFileUrl(piece.id)}
                      className={`relative flex items-center gap-2 rounded-l-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_BUTTON}`}
                    >
                      <HitArea />
                      <IconDownload size={16} />
                      Download PDF
                    </DownloadLink>
                    <button
                      type="button"
                      onClick={() => toggleMenu('download')}
                      aria-label="More download options"
                      className={`relative -ml-px flex cursor-pointer items-center justify-center rounded-r-md border border-border bg-paper-raised px-2 text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_CARET}`}
                    >
                      <HitArea start />
                      <IconChevronDown size={16} />
                    </button>
                  </div>
                  {downloadOpen && (
                    <div
                      ref={openMenuRef}
                      className="absolute top-full left-0 z-10 mt-1 w-64 rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg"
                    >
                      {/* hover:bg-paper-hover, the app's one menu-row hover
                        (ContextMenu.tsx, every dropdown list). */}
                      <DownloadLink
                        href={getPieceFileUrl(piece.id)}
                        className="block w-full px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                      >
                        Download piece PDF
                      </DownloadLink>
                      {/* Your Sheet Viewer marks as real PDF annotations
                        (needs practice, like the viewer). With nothing to
                        export it fades, with the reason in a note under it. */}
                      {canPractice &&
                        (annotationsBlocked ? (
                          <div aria-disabled="true" className="px-3 py-2 text-left text-sm">
                            <span className="block text-ink opacity-50">
                              Download PDF + annotations
                            </span>
                            <span className="block text-xs text-ink-muted italic">
                              {annotationsBlocked}
                            </span>
                          </div>
                        ) : (
                          <DownloadLink
                            href={withAnnotations(getPieceFileUrl(piece.id))}
                            className="block w-full px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                          >
                            Download PDF + annotations
                            {!!annotationSummary?.hidden && (
                              <span className="block text-xs text-ink-muted italic">
                                Hidden colors are left out
                              </span>
                            )}
                          </DownloadLink>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* Consolidates the two remaining, less-frequent file actions
                  behind one icon-only overflow button — same "kebab menu"
                  convention as ContextMenu.tsx's own "More actions"
                  trigger elsewhere in this app, rather than a fourth/fifth
                  labeled button competing for space in this row. Ported
                  from the mockup once approved there. */}
              {/* Each item is hidden without its permission (Replace File:
                  `upload`; Use Page as Thumbnail: `edit`), and the button
                  with them when neither is left. */}
              {(canUpload || canEdit) && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => toggleMenu('more')}
                    aria-label="More actions"
                    className={`relative flex size-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
                  >
                    <HitArea />
                    <IconDotsVertical size={18} />
                  </button>
                  {moreActionsOpen && (
                    <div
                      ref={openMenuRef}
                      className="absolute top-full right-0 z-10 mt-1 w-64 overflow-hidden rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg"
                    >
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setManagePagesOpen(true)
                            setOpenMenu(null)
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                        >
                          <IconFiles size={16} />
                          Manage Pages…
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setThumbnailMutation.mutate(page)
                            setOpenMenu(null)
                          }}
                          disabled={page === piece.thumbnailPage || setThumbnailMutation.isPending}
                          className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover disabled:opacity-50"
                        >
                          <IconImageInPicture size={16} />
                          Use page as thumbnail
                        </button>
                      )}
                      {canUpload && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplaceConfirming(true)
                            setOpenMenu(null)
                          }}
                          className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                        >
                          <IconRefresh size={16} />
                          Replace file…
                        </button>
                      )}
                    </div>
                  )}
                  {canEdit && (
                    <ManagePagesModal
                      open={managePagesOpen}
                      onClose={() => setManagePagesOpen(false)}
                      title={piece.title}
                      credit={
                        personCreditPart(
                          piece.composer.values.map((p) => p.name),
                          piece.arranger.values.map((p) => p.name),
                        ) ?? undefined
                      }
                      pageCount={piece.pageCount}
                      skipStart={piece.skipStart}
                      skipEnd={piece.skipEnd}
                      onSave={(start, end) => skippedPagesMutation.mutateAsync({ start, end })}
                      renderPage={(n) => (
                        <img
                          ref={cancelImageOnUnmount}
                          src={getPieceThumbnailUrl(piece.id, n, thumbVersion(piece.fileHash))}
                          alt=""
                          draggable={false}
                          className="score-page block h-auto w-full"
                        />
                      )}
                    />
                  )}
                </div>
              )}
              <input
                ref={replaceFileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) handleReplaceFileChosen(file)
                  event.target.value = ''
                }}
              />
            </div>

            {replaceConfirming && !replaceMutation.isPending && (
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
                    onClick={() => replaceFileInputRef.current?.click()}
                    className="rounded-md bg-accent-fill px-3 py-1 text-white hover:bg-accent-fill/90"
                  >
                    Choose file…
                  </button>
                </div>
              </div>
            )}
            {replaceMutation.isPending && (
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
            {replaceMutation.isError && (
              <p className="text-center text-sm text-danger">
                {replaceMutation.error instanceof ApiError
                  ? replaceMutation.error.message
                  : 'Could not replace this file. Please try again.'}
              </p>
            )}

            {/* Your notes — private, free text, never book-inheritable. */}
            {piece.userNotes && (
              <div className="flex flex-col gap-1">
                <span className="text-sm text-ink-soft">Your notes</span>
                <div className="rounded-md bg-accent-soft/40 px-3 py-2 text-sm text-ink">
                  <MarkdownText>{piece.userNotes}</MarkdownText>
                </div>
              </div>
            )}
          </div>

          {/* ---- Info column: the header (title, favorite, composer, status pills) ---- */}
          <div className="order-1 flex flex-col gap-2 lg:order-none lg:col-start-2 lg:row-start-1">
            <div className="flex items-start justify-between gap-4">
              <h1 className="font-display text-3xl font-medium text-ink">{piece.title}</h1>
              <div className="mt-1 flex shrink-0 items-center gap-3">
                {/* The Practice List, first in this row, before the setlist
                      indicator and the heart (placement C of a
                      side-by-side, https://claude.ai/artifact/So7jd1j9CrFsetgXYGRwv6):
                      a one-tap toggle that shows whether the piece is on
                      it, filled like the heart when it is (the sidebar's
                      Practice List icon). Needs `practice`, like the
                      viewer; a piece is on the list once at most. */}
                {canPractice && (
                  <button
                    type="button"
                    onClick={() => practiceListMutation.mutate(!onPracticeList)}
                    disabled={!practiceList || practiceListMutation.isPending}
                    aria-label={
                      onPracticeList ? 'Remove from Practice List' : 'Add to Practice List'
                    }
                    title={onPracticeList ? 'On your Practice List' : 'Add to Practice List'}
                    aria-pressed={onPracticeList}
                    className="cursor-pointer text-ink-soft hover:text-accent disabled:opacity-50"
                  >
                    {onPracticeList ? (
                      <IconPlaylistFilled size={24} className="text-accent" />
                    ) : (
                      <IconPlaylistAdd size={24} />
                    )}
                  </button>
                )}
                {/* Edit moved to the top toolbar (a proper labeled
                      button, not an icon-only one) — see this file's
                      top-of-page comment. Favorite stays here; it's a
                      one-tap toggle, not an editing action, so it doesn't
                      belong in that toolbar. */}
                {/* Favoriting saves the whole piece, which needs edit
                      permission — hidden without it. */}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => favoriteMutation.mutate()}
                    disabled={favoriteMutation.isPending}
                    aria-label={piece.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-pressed={piece.favorite}
                    className="cursor-pointer text-ink-soft hover:text-accent disabled:opacity-50"
                  >
                    {piece.favorite ? (
                      <IconHeartFilled size={24} className="text-accent" />
                    ) : (
                      <IconHeart size={24} />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Arranger folded into the composer line ("X • arr. Y")
                  instead of its own details-list row — omitted entirely,
                  same as every other row, when not set. Dot separator
                  matches the Publisher row's publisher/publisherId pairing
                  below — but only when composer is actually present:
                  composer-or-arranger means a piece can have an arranger
                  with no composer at all, and the dot
                  must not render with nothing on its left to separate.
                  Composer/Arranger are ordered Person lists (composer/
                  arranger overhaul, migration 00020) — each name links to
                  its own Person Details page via PersonNameLinks (the
                  JSX-capable sibling of joinNames' plain-text joining);
                  joinNames itself is still used just to decide whether
                  either list is non-empty. */}
            {(() => {
              const composerNames = joinNames(piece.composer.values.map((p) => p.name))
              const arrangerNames = joinNames(piece.arranger.values.map((p) => p.name))
              return (
                // Plain inline flow, not flex/flex-wrap — a flex container
                // wraps its *children* as whole units, so with a long
                // enough composer list (real bug found live: 5 composers)
                // the composer EffectiveValue's own box fills the line by
                // itself and the arranger span, having no room left in
                // that flex row, drops to an entirely new line below it
                // instead of continuing right after the last composer
                // name. Removing flex lets the browser's ordinary text
                // wrapping merge composer + arranger into one running
                // paragraph, the same way any other wrapped sentence
                // does — the arranger span picks up right where the
                // composer names left off, wrapping only when the whole
                // line is actually full.
                <p className="text-ink-soft">
                  {composerNames ? (
                    <>
                      <EffectiveValue
                        value={<PersonNameLinks people={piece.composer.values} />}
                        inherited={piece.composer.inherited}
                      />
                      {arrangerNames && (
                        <span className="ml-1.5">
                          • arr. <PersonNameLinks people={piece.arranger.values} />
                        </span>
                      )}
                    </>
                  ) : arrangerNames ? (
                    <span className="inline-flex items-center gap-1.5">
                      arr. <PersonNameLinks people={piece.arranger.values} />
                      {piece.arranger.inherited && <InheritedNote />}
                    </span>
                  ) : (
                    <span className="text-ink-soft/50">—</span>
                  )}
                </p>
              )
            })()}

            {/* Practice status + remaining metadata pills (key, sheet
                  type — instruments moved into the details list below,
                  public domain moved onto the Year written row), with user
                  tags right after practice status. Practice status and
                  user tags stay green (genuinely user data); key/sheetType
                  are neutral hollow pills like everywhere else.

                  Both link to the Piece Library (route "/") pre-filtered
                  to that exact value — PieceBrowseView seeds its drawer
                  filter state from these same query params on mount (a
                  lazy useState initializer, read once, then cleared from
                  the URL so it doesn't linger). Real <Link>s, not
                  onClick-navigate spans, for the same reason
                  ClickableCard.tsx uses a real <a> elsewhere — cmd/ctrl/
                  middle-click and right-click "open in new tab" work for
                  free. */}
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {/* The practice status pill opens the piece menu's status
                  strip (option B of a side-by-side,
                  https://claude.ai/artifact/3JqvB76wr5EoxjBevAcPiT): one tap
                  picks a status, tapping the current one clears it. With no
                  status, a dashed "Set practice status" pill stands in (2A
                  of https://claude.ai/artifact/7vuZLEwTwgDzPYrSWwTozN), and
                  under the strip a "Show all … pieces" link keeps the
                  pill's old job, the Library filtered to that status.
                  Without `practice` it stays that plain link (or nothing,
                  with no status). */}
              {canPractice ? (
                <div ref={statusRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setStatusOpen((o) => !o)}
                    aria-expanded={statusOpen}
                    aria-haspopup="dialog"
                    className={
                      piece.practiceStatus
                        ? 'flex cursor-pointer items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/20'
                        : 'flex cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-accent hover:text-ink'
                    }
                  >
                    {piece.practiceStatus ? (
                      <PracticeStatusIcon status={piece.practiceStatus} size={13} />
                    ) : (
                      <IconCirclePlus size={13} />
                    )}
                    {piece.practiceStatus ?? 'Set practice status'}
                    <IconChevronDown size={12} />
                  </button>
                  {statusOpen && (
                    <div
                      ref={statusMenuRef}
                      className="absolute top-full left-0 z-10 mt-1 w-max rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg"
                    >
                      <PracticeStatusStrip
                        statuses={practiceStatuses}
                        current={piece.practiceStatus}
                        onChange={(status) => {
                          practiceStatusMutation.mutate(status)
                          setStatusOpen(false)
                        }}
                      />
                      {piece.practiceStatus && (
                        <Link
                          to={`/?practiceStatus=${encodeURIComponent(piece.practiceStatus)}`}
                          onClick={() => setStatusOpen(false)}
                          className="block px-3 pb-1.5 text-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                        >
                          Show all {piece.practiceStatus} pieces
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                piece.practiceStatus && (
                  <Link
                    to={`/?practiceStatus=${encodeURIComponent(piece.practiceStatus)}`}
                    className="flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/20"
                  >
                    <PracticeStatusIcon status={piece.practiceStatus} size={13} />
                    {piece.practiceStatus}
                  </Link>
                )
              )}
              {piece.userTags.map((tag) => (
                <Link
                  key={tag.id}
                  to={`/?userTagId=${tag.id}`}
                  className="rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/20"
                >
                  {tag.name}
                </Link>
              ))}
              {/* Your tags on its book, which it carries too: the same
                  pill, marked inherited like the sheet type's, and set on
                  the book rather than here. */}
              {/* The name is the link, the mark its own button beside it
                  (a button can't sit inside a link). */}
              {(piece.bookUserTags ?? []).map((tag) => (
                <span
                  key={`book-${tag.id}`}
                  className="flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent transition-colors has-[a:hover]:bg-accent/20"
                >
                  <Link to={`/?userTagId=${tag.id}`}>{tag.name}</Link>
                  <InheritedNote compact />
                </span>
              ))}
              {/* A piece's keys are a sequence, not an unordered set of
                    tags — a piece that modulates (e.g. A Minor → C Major)
                    needs that order to survive the display. One merged
                    pill, keys joined by a small de-emphasized chevron
                    separator, rather than one separate pill per key with
                    no indication of order at all. */}
              {piece.keys.length > 0 && (
                <span className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-medium text-ink-soft">
                  <IconMusic size={12} className="shrink-0" />
                  <span className="flex items-center gap-1">
                    {piece.keys.map((key, i) => (
                      // Composite key (id + position), not just key.id —
                      // a modulating piece can use the same key twice in
                      // its sequence (migration 00012).
                      <span key={`${key.id}-${i}`} className="flex items-center gap-1">
                        {i > 0 && (
                          <span className="font-normal opacity-[0.55]" aria-hidden="true">
                            ›
                          </span>
                        )}
                        {/* text-center: at narrow widths a key name can
                              wrap onto two lines ("E" / "Major") — without
                              this the wrapped lines default to left-align,
                              so a short top word like "E" doesn't sit
                              centered over the wider word below it. */}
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
            {/* Details — unboxed on purpose: reads as part of the page's
                normal flow, with just a rule above to separate it from
                the pills above. Every row is conditional on having
                something to show — missing/unset metadata just omits the
                line entirely rather than rendering a "—" placeholder. The
                More info box below is the one exception: its
                fields always render, dash or not. */}
            <div className="divide-y divide-border border-t border-border">
              {/* Reordered 2026-09-12 per direct instruction, ported from
                  the already-approved mockup: Opus -> Year written ->
                  Instruments -> IMSLP -> Publisher -> Source pages
                  (fallback) -> Duration. */}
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
                      source={yearWrittenSource(piece)}
                    />
                    {/* Public domain badge — Option A (bare icon, no circle
                        chip) + Grass green, both locked in the design
                        artifact §5. Driven by the real computed/overridden
                        status (repo.ResolveCopyrightStatus on the
                        backend) — never the raw copyrightStatus.value.
                        showPointerCursor={false} — this reads as status
                        display, not a control; still tap-to-open on touch
                        (InfoTooltip's own default behavior), just no
                        clickable-looking cursor on desktop. */}
                    <InfoTooltip
                      message={copyrightTooltipText(
                        piece.copyrightStatus.effective,
                        piece.copyrightStatus.expiryYear,
                      )}
                      ariaLabel="Public domain status info"
                      showPointerCursor={false}
                      triggerClassName="flex size-5 shrink-0 items-center justify-center"
                    >
                      {(() => {
                        const Icon = COPYRIGHT_BADGE_META[piece.copyrightStatus.effective].icon
                        return (
                          <Icon
                            size={15}
                            className={
                              COPYRIGHT_BADGE_META[piece.copyrightStatus.effective].colorClass
                            }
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
                        EffectiveValue) rather than before it — the pill
                        explains where the number came from, this link
                        acts on the number itself, so it reads left-to-
                        right as value → provenance → action. */}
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
              {/* Now shown *inside* the Source Book card itself (below,
                  folded into its composer/year line) whenever that card
                  renders — a strictly more specific, better-placed home
                  for the exact same fact. Only falls back to this bare
                  DetailRow when there's no book to attach it to — a piece
                  can carry sourcePageStart/End as historical provenance
                  after its sourceBookId was cleared (File replacement,
                  §14), and that case still needs *somewhere* to show the
                  range. */}
              {piece.sourcePageStart != null && !piece.sourceBookId && (
                <DetailRow label="Source pages">
                  {/* sourcePageEnd is independently nullable (EditPieceModal's
                      two fields aren't linked) — falling back to
                      sourcePageStart here, not comparing the raw fields
                      directly, avoids rendering "pp. 5–null" for a piece
                      whose end page was never set. */}
                  {(piece.sourcePageEnd ?? piece.sourcePageStart) === piece.sourcePageStart
                    ? `p. ${piece.sourcePageStart}`
                    : `pp. ${piece.sourcePageStart}–${piece.sourcePageEnd}`}
                </DetailRow>
              )}
              {formatDuration(piece.duration) && (
                <DetailRow label="Duration">{formatDuration(piece.duration)}</DetailRow>
              )}

              {/* bpm/measureCount/beatsPerMeasure — tucked behind a
                  disclosure, same convention as the edit menu (§15):
                  duration is what matters day-to-day, these are
                  supporting inputs. Same hide-if-missing rule as the rest
                  of this list — no point in a disclosure with nothing
                  behind it. */}
              {(piece.bpm != null ||
                piece.measureCount != null ||
                piece.beatsPerMeasure != null) && (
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

            {/* Description (book-inheritable). Markdown, rendered as
                block content — can't reuse EffectiveValue's inline <span>
                layout here since a <p>/<ul> from MarkdownText can't nest
                inside one, so the inherited badge sits next to the label
                instead of after the value, unlike every single-line
                EffectiveValue usage elsewhere on this page. */}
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

            {/* Book Details section — shown only when sourceBookId is
                set. Editing writes to the Book record only (§14/§16). */}
            {piece.sourceBookId && book && (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-paper-raised px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
                    <IconBook2 size={16} />
                    Source book
                  </span>
                  <button
                    type="button"
                    onClick={() => setBookEditOpen(true)}
                    aria-label="Edit book details"
                    // Solid pre-blend, not opacity — overlapping icon strokes would re-blend unevenly under real translucency.
                    className="text-ink-faint cursor-pointer hover:text-ink"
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
                    line, quiet and catalog-number-styled rather than competing
                    with composer for reading order. Shows "IMSLP
                    #{number}" in this exact slot instead whenever IMSLP is
                    set — see bookIdentifierLabel's own comment. */}
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm text-ink-soft">
                    {/* Composer/Arranger names link to their own Person
                        Details page — same IIFE pattern as this page's own
                        header row above and BookDetailsPage.tsx's header.
                        formatBookMeta/bookComposerPart stay plain strings
                        for every other
                        caller (grid/list cards) — this is a JSX-capable
                        rebuild of bookComposerPart's own three-way
                        composer(+arranger) → arranger-only → publisher
                        fallback, not a formatBookMeta change. */}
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
                      // This piece's own extraction range joins composer/
                      // year as one more bullet-joined segment here, rather
                      // than getting a dedicated row or a header badge —
                      // see the "Source pages" DetailRow's own comment
                      // above for why this is now that fact's primary home.
                      // A non-breaking space between "p."/"pp." and the
                      // number(s) — found live against a long composer
                      // name (Charles Villiers Stanford) wrapping this
                      // line: a plain space let the browser split "pp."
                      // from "18–25" at the wrap point, which read oddly.
                      const pageRangeText =
                        piece.sourcePageStart != null
                          ? (piece.sourcePageEnd ?? piece.sourcePageStart) === piece.sourcePageStart
                            ? `p.\u00A0${piece.sourcePageStart}`
                            : `pp.\u00A0${piece.sourcePageStart}–${piece.sourcePageEnd}`
                          : null
                      const parts = [composerPart, book.yearPublished, pageRangeText].filter(
                        (part): part is NonNullable<typeof part> => !!part,
                      )
                      if (parts.length === 0) {
                        return (
                          <span className="text-ink-soft/60 italic">
                            No composer or publisher on file
                          </span>
                        )
                      }
                      return parts.map((part, index) => (
                        <span key={index}>
                          {index > 0 && ' • '}
                          {part}
                        </span>
                      ))
                    })()}
                  </p>
                  {bookIdentifierLabel(book) && (
                    <span className="shrink-0 font-mono text-xs whitespace-nowrap text-ink-soft/75 tabular-nums">
                      {bookIdentifierLabel(book)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* More info panel (deferred, §14) */}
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
                  {/* The one exception to "hide missing metadata" above —
                      this box always shows every field, dash or not,
                      since it's meant as a literal dump of everything on
                      the record. Contents sized down further (small)
                      since this whole box already reads as
                      secondary/deferred, and tightened (tight) same as
                      Tempo details' rows. */}
                  <DetailRow small tight label="File hash">
                    {/* Abbreviated display stays as-is (a full 64-char
                        SHA-256 would wrap raggedly in this tight
                        label/value row, worse on mobile) — the copy
                        button gives access to the full value for anyone
                        who actually needs to verify it against e.g.
                        `sha256sum`, without changing the row's layout. */}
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
                    {piece.skipStart + piece.skipEnd > 0 && (
                      <span className="text-ink-muted">
                        {' '}
                        ({piece.skipStart + piece.skipEnd} skipped)
                      </span>
                    )}
                  </DetailRow>
                  <DetailRow small tight label="Created">
                    {formatDate(piece.createdAt)}
                  </DetailRow>
                  <DetailRow small tight label="Last updated">
                    {formatDate(piece.updatedAt)}
                  </DetailRow>
                  {/* The latest day you marked it practiced — your own
                      calendar day, so formatted as a date-only value. */}
                  {trackPractice && (
                    <DetailRow small tight label="Last practiced">
                      {practiced?.lastPracticed
                        ? formatDateOnly(practiced.lastPracticed, {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })
                        : '—'}
                    </DetailRow>
                  )}
                  <DetailRow small tight label="Copyright year">
                    {piece.copyrightYear.value ?? '—'}
                  </DetailRow>
                  <DetailRow small tight label="Copyright status">
                    {COPYRIGHT_BADGE_META[piece.copyrightStatus.effective].label}
                  </DetailRow>
                  <DetailRow small tight label="Copyright holder">
                    {piece.copyrightHolder.value || '—'}
                  </DetailRow>
                  <DetailRow small tight label="Copyright details">
                    {piece.copyrightSlug.value || '—'}
                  </DetailRow>
                </div>
              )}
            </div>

            {/* Citation — click-to-copy (§6), no separate button; faint by
                design since it's a reference-lookup detail, not primary
                content on the page. Uses the backend's own citation string
                verbatim (not reconstructed client-side) so this can never
                drift from the real §6 format — the trade-off is the book
                title isn't italicized here, since the backend returns
                plain text with no structure to style. */}
            {citationData && (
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
                  {citationData.citation}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {piece && <EditPieceModal piece={piece} open={editOpen} onClose={() => setEditOpen(false)} />}

      {book && (
        <EditBookModal book={book} open={bookEditOpen} onClose={() => setBookEditOpen(false)} />
      )}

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
