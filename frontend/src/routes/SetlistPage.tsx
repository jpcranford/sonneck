import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { TimeText } from '../components/TimeText'
import { useDismiss } from '../hooks/useDismiss'
import { startDownload } from '../lib/download'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArchive,
  IconArrowLeft,
  IconCalendar,
  IconCalendarMinus,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDownload,
  IconEditFilled,
  IconListDetails,
  IconPencil,
  IconPhoto,
  IconPlayerPlay,
  IconPlaylistAdd,
  IconPlaylistX,
  IconTrash,
} from '@tabler/icons-react'
import { ApiError } from '../api/client'
import { getPiece, setPiecePracticeStatus } from '../api/pieces'
import { listPracticeStatuses } from '../api/lookups'
import { addToPracticeList, getPracticeList, removeFromPracticeList } from '../api/practiceList'
import {
  addSetlistEntry,
  createSetlist,
  deleteSetlist,
  getSetlist,
  getSetlistPdfUrl,
  getSetlistProgramImageUrl,
  getSetlistProgram,
  removeSetlistEntry,
  updateSetlist,
} from '../api/setlists'
import type { SetlistEntry } from '../api/types'
import { ClickableCard } from '../components/ClickableCard'
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu'
import { DownloadLink } from '../components/DownloadLink'
import { HitArea } from '../components/HitArea'
import { EditEntryModal } from '../components/EditEntryModal'
import { EditPieceModal } from '../components/EditPieceModal'
import { EditRoleModal } from '../components/EditRoleModal'
import { EditSetlistModal } from '../components/EditSetlistModal'
import {
  annotationExportBlocked,
  getSetlistAnnotationSummary,
  withAnnotations,
} from '../api/annotations'
import { MarkdownText } from '../components/MarkdownText'
import { MetaLine } from '../components/MetaLine'
import { Modal } from '../components/Modal'
import { PracticeStatusStrip } from '../components/PracticeStatusStrip'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { CONTENT_MAX_W } from '../lib/layout'
import { personCreditPart } from '../lib/joinNames'
import { formatRelativeWeeks } from '../lib/relativeWeeks'
import { usePageTitle } from '../lib/usePageTitle'
import { formatDateOnly } from '../lib/dateOnly'
import { confirmAction, showAlert } from '../lib/dialogs'
import { canCopyImage, copyImageToClipboard, copyToClipboard } from '../lib/clipboard'
import { EmptyState } from '../components/EmptyState'
import { EDIT_WINDOW_KEYS, useShortcuts } from '../lib/shortcuts'
import { estimateTotal } from '../lib/setlistEstimate'
import { useToday } from '../hooks/useToday'
import { confirmRemoveCustomEntry, confirmRemovePieceEntry } from '../lib/confirmRemoveEntry'
import { PHONE_BUTTON, PHONE_CARET, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'

// The real Setlist Details page (§13) — built against SetlistDetailsMockup.tsx
// (the approved Phase 6 mockup, incl. its own Round 1-10 polish and the
// Option F unified Program list, decision 18) and EditSetlistModal.tsx/
// EditEntryModal.tsx (the real modals those mockups' own EditSetlistMockup.tsx/
// EditEntryMockup.tsx are ported into). See CLAUDE.md > Setlists and memory
// project_setlists_build.md for the full design history — not repeated here.
//
// Two real behaviors this build adds beyond what the mockup could show
// (the mockup only ever rendered one fixed fixture setlist, so neither had
// anywhere to demonstrate a real effect):
// - "Edit Piece" on a piece entry's own right-click menu genuinely opens
//   the real EditPieceModal, fetching that one piece's full detail first
//   (the setlist's own SetlistPieceSummary is deliberately lean — title/
//   composer/arranger/keys/duration/pageCount only — and EditPieceModal
//   needs the full Piece).
// - "Duplicate setlist" genuinely creates a new setlist (same name-suffix/
//   gig-date behavior as the mockup's own modal) and copies every entry
//   into it in order, then navigates to the new setlist's own page.

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

// Deliberate deviation from the app's standing p./pp. abbreviation here,
// matching the approved mockup — this Program list spells "page"/"pages"
// out in full.
function formatPages(pages: number): string {
  return pages === 1 ? '1 page' : `${pages} pages`
}

// The date line under the title, with its day of the week ("Sunday,
// October 4, 2026" — order and wording follow the viewer's locale).
function formatHeaderDate(iso: string): string {
  return formatDateOnly(iso, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
}

// A piece entry also gets "Edit Entry" (its role and description), opening
// EditRoleModal, and — as every piece's menu in the library has
// (PieceContextMenu.tsx) — Add to / Remove from Practice List, under the
// practice status strip (the menu's header), both with `practice` only
// (practiceList is null without it).
function getEntryMenuItems(
  entry: SetlistEntry,
  onEditPiece: (pieceId: number) => void,
  onEditEntry: (entry: SetlistEntry) => void,
  onEditRole: (entry: SetlistEntry) => void,
  onRemove: (entryId: number) => void,
  practiceList: { on: boolean; toggle: () => void } | null,
): ContextMenuItem[] {
  if (entry.kind === 'piece') {
    return [
      ...(practiceList
        ? [
            {
              label: practiceList.on ? 'Remove from Practice List' : 'Add to Practice List',
              icon: practiceList.on ? IconPlaylistX : IconPlaylistAdd,
              onSelect: practiceList.toggle,
            },
          ]
        : []),
      {
        label: 'Edit piece…',
        icon: IconPencil,
        onSelect: () => entry.piece && onEditPiece(entry.piece.id),
      },
      { label: 'Edit entry…', icon: IconPencil, onSelect: () => onEditRole(entry) },
      {
        label: 'Remove from setlist',
        icon: IconCalendarMinus,
        destructive: true,
        // Removed at once, so ask first.
        onSelect: () =>
          void confirmRemovePieceEntry(entry.piece?.title ?? '').then(
            (ok) => ok && onRemove(entry.id),
          ),
      },
    ]
  }
  return [
    { label: 'Edit entry…', icon: IconPencil, onSelect: () => onEditEntry(entry) },
    {
      label: 'Remove from setlist',
      icon: IconCalendarMinus,
      destructive: true,
      // Removed at once, and its typed-in text can't be got back: ask first.
      onSelect: () =>
        void confirmRemoveCustomEntry(entry.customName ?? '').then(
          (ok) => ok && onRemove(entry.id),
        ),
    },
  ]
}

function KeySequence({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && (
            <span className="font-normal opacity-[0.55]" aria-hidden="true">
              ›
            </span>
          )}
          <span className="text-center">{key}</span>
        </span>
      ))}
    </span>
  )
}

function HeaderIconButton({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
    >
      <HitArea />
      {icon}
    </button>
  )
}

export function SetlistPage() {
  const today = useToday()
  const { id } = useParams<{ id: string }>()
  const setlistId = Number(id)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const canDownload = hasPermission(useAuth(), 'download')
  // Duplicating makes a new setlist, so it's hidden without `create`.
  const canCreate = hasPermission(useAuth(), 'create')

  const {
    data: setlist,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ['setlist', setlistId],
    queryFn: () => getSetlist(setlistId),
  })
  const notFound = error instanceof ApiError && error.code === 'NOT_FOUND'

  usePageTitle(setlist?.name ?? 'Setlist')

  // The two menus under the header (Play Set's caret and Download's / Copy
  // Program's): one open at a time, and a press outside the row or Escape
  // closes it (hooks/useDismiss.ts), as on Piece Details.
  const [openMenu, setOpenMenu] = useState<'play' | 'download' | null>(null)
  const toggleMenu = (menu: 'play' | 'download') =>
    setOpenMenu((open) => (open === menu ? null : menu))
  const playMenuOpen = openMenu === 'play'
  const downloadOpen = openMenu === 'download'
  const menuRowRef = useRef<HTMLDivElement>(null)
  useDismiss(openMenu !== null, menuRowRef, () => setOpenMenu(null))
  // Play Set opens the Sheet Viewer on this set, and its caret adds the
  // set's pieces to the Practice List; both need `practice`, like the
  // viewer.
  const canPractice = hasPermission(useAuth(), 'practice')
  const { data: practiceList } = useQuery({
    queryKey: ['practice-list', today],
    queryFn: () => getPracticeList(today),
    enabled: canPractice,
  })
  // A piece row's right-click menu: its practice status (the strip) and
  // its place on the Practice List, as in the library's piece menu.
  const { data: practiceStatuses = [] } = useQuery({
    queryKey: ['practice-statuses'],
    queryFn: listPracticeStatuses,
    enabled: canPractice,
  })
  const pieceStatusMutation = useMutation({
    mutationFn: ({ pieceId, status }: { pieceId: number; status: string | null }) =>
      setPiecePracticeStatus(pieceId, status),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', updated.id], updated)
      queryClient.invalidateQueries({ queryKey: ['setlist', setlistId] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
    },
    onError: (error) =>
      showAlert(error instanceof ApiError ? error.message : 'Could not set the practice status.'),
  })
  const pieceListMutation = useMutation({
    mutationFn: async ({ pieceId, add }: { pieceId: number; add: boolean }) => {
      if (add) await addToPracticeList([pieceId])
      else await removeFromPracticeList(pieceId)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practice-list'] }),
    onError: () => showAlert('Could not update your Practice List.'),
  })
  // Download Set PDF + Annotations: whether any piece has marks to export
  // (fetched fresh each visit: the viewer saves marks outside any mutation).
  const { data: annotationSummary } = useQuery({
    queryKey: ['setlist', setlistId, 'annotation-summary'],
    queryFn: () => getSetlistAnnotationSummary(setlistId),
    enabled: canPractice,
    staleTime: 0,
  })
  const annotationsBlocked = annotationExportBlocked(annotationSummary, 'set')
  // The set's pieces in its order, once each, and how many aren't on the
  // list yet (custom entries have nothing to add).
  const setPieceIds = [
    ...new Set(
      (setlist?.entries ?? []).flatMap((e) => (e.kind === 'piece' && e.piece ? [e.piece.id] : [])),
    ),
  ]
  const listed = new Set(practiceList?.map((e) => e.piece.id))
  const piecesToAdd = setPieceIds.filter((id) => !listed.has(id))
  // After a tap the item reads "Added N pieces" for a second, then the
  // menu closes.
  const [justAdded, setJustAdded] = useState<number | null>(null)
  const addFeedbackTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(addFeedbackTimer.current), [])
  const addAllMutation = useMutation({
    mutationFn: () => addToPracticeList(piecesToAdd),
    onSuccess: ({ added }) => {
      setJustAdded(added)
      addFeedbackTimer.current = window.setTimeout(() => {
        setOpenMenu(null)
        setJustAdded(null)
      }, 1000)
      queryClient.invalidateQueries({ queryKey: ['practice-list'] })
    },
    onError: () => showAlert('Could not add these pieces to your Practice List.'),
  })

  const [archiveModalOpen, setArchiveModalOpen] = useState(false)
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false)
  const [duplicateTitle, setDuplicateTitle] = useState('')
  const [duplicateGigDate, setDuplicateGigDate] = useState('')
  const [editSetlistOpen, setEditSetlistOpen] = useState(false)
  const [editSetlistTab, setEditSetlistTab] = useState<'details' | 'program'>('details')
  // The program copy items (and the C / M shortcuts): both texts load with
  // the page, so a click or key press can copy at once — Safari, and the
  // plain-HTTP fallback in lib/clipboard.ts, only allow a copy inside the
  // click or key press itself.
  const { data: program } = useQuery({
    queryKey: ['setlist', setlistId, 'program'],
    queryFn: () => getSetlistProgram(setlistId),
  })
  const [copyToast, setCopyToast] = useState<{ x: number; y: number } | null>(null)
  // Copy program as image (design F of
  // https://claude.ai/artifact/8Z7qPoVzws8L5SZih6WkAW): the server draws
  // the PNG. Copying an image needs a secure connection, so over plain HTTP
  // (and wherever the browser refuses) it's saved instead.
  const imageCopyable = canCopyImage()
  function handleCopyProgramImage(event: MouseEvent) {
    const { clientX: x, clientY: y } = event
    setOpenMenu(null)
    if (!setlist) return
    const url = getSetlistProgramImageUrl(setlist.id)
    if (!imageCopyable) {
      startDownload(url)
      return
    }
    const png = fetch(url, { credentials: 'same-origin' }).then((response) => {
      if (!response.ok) throw new Error(`status ${response.status}`)
      return response.blob()
    })
    void copyImageToClipboard(png).then((copied) => {
      if (!copied) {
        startDownload(url)
        return
      }
      setCopyToast({ x, y })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }
  function handleCopyProgram(text: string, event: MouseEvent) {
    const { clientX: x, clientY: y } = event
    setOpenMenu(null)
    void copyToClipboard(text).then((copied) => {
      if (!copied) return
      setCopyToast({ x, y })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }
  const [editingEntry, setEditingEntry] = useState<SetlistEntry | null>(null)
  const [editingRoleEntry, setEditingRoleEntry] = useState<SetlistEntry | null>(null)
  const [editingPieceId, setEditingPieceId] = useState<number | null>(null)

  function openEditSetlist(tab: 'details' | 'program') {
    setEditSetlistTab(tab)
    setEditSetlistOpen(true)
  }

  const { data: editingPiece } = useQuery({
    queryKey: ['piece', editingPieceId],
    queryFn: () => getPiece(editingPieceId!),
    enabled: editingPieceId != null,
  })

  // Assumes a typical length for entries without one (lib/setlistEstimate),
  // so it's shown for any non-empty program — labeled an estimate ("Est.",
  // "~") when any length was assumed.
  const duration = useMemo(
    () =>
      estimateTotal(
        (setlist?.entries ?? []).map((e) =>
          e.kind === 'piece'
            ? { isMusic: true, durationSeconds: e.piece?.duration }
            : { isMusic: e.customCountsAsMusic, durationSeconds: e.customDurationSeconds },
        ),
      ),
    [setlist],
  )

  const removeMutation = useMutation({
    mutationFn: (entryId: number) => removeSetlistEntry(setlistId, entryId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['setlist', setlistId] }),
    onError: (err) =>
      showAlert(err instanceof ApiError ? err.message : 'Could not remove that entry.'),
  })

  const archiveMutation = useMutation({
    mutationFn: () =>
      updateSetlist(setlistId, {
        name: setlist!.name,
        gigDate: setlist!.gigDate,
        description: setlist!.description,
        archived: !setlist!.archived,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['setlist', setlistId], updated)
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      setArchiveModalOpen(false)
    },
    onError: (err) =>
      showAlert(err instanceof ApiError ? err.message : 'Could not archive this setlist.'),
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteSetlist(setlistId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      navigate('/setlists')
    },
    onError: (err) =>
      showAlert(err instanceof ApiError ? err.message : 'Could not delete this setlist.'),
  })

  // Duplicate: creates the new setlist first, then copies every entry into
  // it in order (sequential awaits — addSetlistEntry always appends at the
  // end, so this is what keeps the copy's own sort_order matching the
  // original's).
  const duplicateMutation = useMutation({
    mutationFn: async () => {
      const created = await createSetlist({
        name: duplicateTitle.trim() || `${setlist!.name} (Copy)`,
        gigDate: duplicateGigDate || null,
        description: setlist!.description,
      })
      for (const entry of setlist!.entries) {
        if (entry.kind === 'piece' && entry.piece) {
          await addSetlistEntry(created.id, {
            pieceId: entry.piece.id,
            role: entry.role,
            description: entry.description ?? null,
          })
        } else {
          await addSetlistEntry(created.id, {
            customName: entry.customName,
            customDurationSeconds: entry.customDurationSeconds ?? null,
            description: entry.description ?? null,
            customCountsAsMusic: entry.customCountsAsMusic,
            role: entry.role,
          })
        }
      }
      return created
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      // React Router reuses this component instance across a /setlists/:id
      // -> /setlists/:otherId navigation (same route, param-only change),
      // so duplicateModalOpen would otherwise still read true on the newly
      // navigated-to setlist's page, reopening this same modal there.
      setDuplicateModalOpen(false)
      navigate(`/setlists/${created.id}`)
    },
    onError: (err) =>
      showAlert(err instanceof ApiError ? err.message : 'Could not duplicate this setlist.'),
  })

  function openDuplicateModal() {
    setDuplicateTitle('')
    setDuplicateGigDate('')
    setDuplicateModalOpen(true)
  }

  async function handleDelete() {
    if (!setlist) return
    const confirmed = await confirmAction({
      title: `Delete "${setlist.name}"?`,
      message: "This can't be undone.",
      confirmLabel: 'Delete setlist',
    })
    if (confirmed) deleteMutation.mutate()
  }

  // Keyboard shortcuts (lib/shortcuts.ts — ignored while typing or with a
  // window open), each mirroring a button or menu item here.
  const downloadLinkRef = useRef<HTMLAnchorElement>(null)
  const downloadMenuButtonRef = useRef<HTMLButtonElement>(null)
  function copyProgramFromKey(text: string) {
    const rect = downloadMenuButtonRef.current?.getBoundingClientRect()
    void copyToClipboard(text).then((copied) => {
      if (!copied || !rect) return
      setCopyToast({ x: rect.left + rect.width / 2, y: rect.bottom })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }
  useShortcuts(
    setlist
      ? [
          { key: 'e', label: 'Edit setlist', run: () => openEditSetlist('details') },
          {
            key: 'd',
            label: 'Download set PDF',
            enabled: canDownload,
            run: () => downloadLinkRef.current?.click(),
          },
          {
            // A for annotations, beside D (the Sheet Viewer's A is
            // Annotate). Its menu item is in the closed dropdown, so it
            // starts the download itself; inert, like the faded item, when
            // there's nothing to export.
            key: 'a',
            label: 'Download set PDF + annotations',
            enabled: canDownload && canPractice && !!annotationSummary && !annotationsBlocked,
            run: () => startDownload(withAnnotations(getSetlistPdfUrl(setlistId))),
          },
          {
            key: 'c',
            label: 'Copy program as plain text',
            enabled: !!program,
            run: () => program && copyProgramFromKey(program.text),
          },
          {
            key: 'm',
            label: 'Copy program as Markdown',
            enabled: !!program,
            run: () => program && copyProgramFromKey(program.markdown),
          },
        ]
      : [],
    { title: 'Setlist Details', reference: { title: 'In Edit Setlist', rows: EDIT_WINDOW_KEYS } },
  )

  return (
    <div className={`${CONTENT_MAX_W} flex flex-1 flex-col gap-6 px-6 py-6 md:px-8`}>
      {/* The details pages' shared top toolbar (Piece, Book and Person
          Details): Back on the left; on the right the red Delete with
          Archive beside it, a divider, Duplicate, and the one labeled
          action, Edit, last. Wraps to two rows on a phone; Edit drops its
          label below 360px. */}
      <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        <Link
          to="/setlists"
          className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
        >
          <HitArea />
          <IconArrowLeft size={24} />
          Back to Setlists
        </Link>
        {setlist && (
          <div className="ml-auto flex shrink-0 items-stretch gap-2.5 touch:gap-3">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleteMutation.isPending}
              aria-label="Delete Setlist"
              title="Delete Setlist"
              className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger disabled:opacity-50 ${PHONE_SQUARE_BUTTON}`}
            >
              <HitArea />
              <IconTrash size={16} />
            </button>
            <HeaderIconButton
              icon={<IconArchive size={16} />}
              label={setlist.archived ? 'Unarchive Setlist' : 'Archive Setlist'}
              onClick={() => setArchiveModalOpen(true)}
            />
            <span aria-hidden="true" className="h-6 w-px self-center bg-border" />
            {canCreate && (
              <HeaderIconButton
                icon={<IconCopy size={16} />}
                label="Duplicate Setlist"
                onClick={openDuplicateModal}
              />
            )}
            {/* The "E" shortcut opens the same window, on its Setlist
                Details tab. */}
            <button
              type="button"
              onClick={() => openEditSetlist('details')}
              aria-label="Edit setlist"
              title="Edit setlist"
              className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-[360px]:w-11 max-[360px]:px-0 ${PHONE_BUTTON}`}
            >
              <HitArea />
              <IconEditFilled size={16} />
              <span className="max-[360px]:hidden">Edit setlist</span>
            </button>
          </div>
        )}
      </div>

      {isLoading && <p className="text-ink-soft">Loading…</p>}

      {isError && notFound && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="font-display text-3xl font-medium text-ink">Setlist not found</h1>
          <p className="text-ink-soft">It may have been deleted.</p>
        </div>
      )}

      {isError && !notFound && (
        <p className="text-ink-soft">
          {error instanceof ApiError ? error.message : 'Could not load this setlist.'}
        </p>
      )}

      {setlist && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-medium text-ink">
                {setlist.name}
                {setlist.archived && (
                  <span className="ml-2 align-middle rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-paper">
                    Archived
                  </span>
                )}
              </h1>
              {setlist.gigDate && (
                <div className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
                  <IconCalendar size={16} />
                  {formatHeaderDate(setlist.gigDate)}
                  <span aria-hidden="true">•</span>
                  {formatRelativeWeeks(setlist.gigDate, { abbreviated: false, today })}
                </div>
              )}
            </div>
          </div>

          <div ref={menuRowRef} className="flex flex-wrap items-center gap-2 touch:gap-3">
            {/* Play Set: the set in its order, for that session only —
                custom entries get placeholder pages. The caret adds every
                piece to the Practice List (custom entries skipped, pieces
                already there left as they are); its feedback stays in the
                menu item. Hidden without `practice`. */}
            {canPractice && (
              // touch:mr-3: the caret's tap area reaches rightward past it.
              <div className="relative touch:mr-3">
                <div className="flex">
                  <Link
                    to={`/setlists/${setlistId}/play`}
                    className={`relative flex cursor-pointer items-center gap-2 rounded-l-md bg-accent-fill px-4 py-2 font-display font-medium text-sm text-white hover:bg-accent-fill/90 ${PHONE_BUTTON}`}
                  >
                    <HitArea />
                    <IconPlayerPlay size={16} />
                    Play set
                  </Link>
                  <button
                    type="button"
                    onClick={() => toggleMenu('play')}
                    aria-label="More play options"
                    className={`relative flex cursor-pointer items-center justify-center rounded-r-md border-l border-white/25 bg-accent-fill px-2 text-white hover:bg-accent-fill/90 ${PHONE_CARET}`}
                  >
                    <HitArea start />
                    <IconChevronDown size={16} />
                  </button>
                </div>
                {playMenuOpen && (
                  <div className="absolute top-full left-0 z-10 mt-1 w-72 rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg">
                    <button
                      type="button"
                      disabled={
                        !practiceList ||
                        addAllMutation.isPending ||
                        (piecesToAdd.length === 0 && justAdded === null)
                      }
                      onClick={() => {
                        if (justAdded === null) addAllMutation.mutate()
                      }}
                      className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm hover:bg-paper-hover disabled:opacity-50 ${
                        justAdded !== null ? 'text-accent' : 'text-ink'
                      }`}
                    >
                      {justAdded !== null || piecesToAdd.length === 0 ? (
                        <IconCheck size={16} />
                      ) : (
                        <IconPlaylistAdd size={16} />
                      )}
                      {justAdded !== null
                        ? `Added ${justAdded} ${justAdded === 1 ? 'piece' : 'pieces'}`
                        : piecesToAdd.length === 0
                          ? 'All pieces are on your Practice List'
                          : piecesToAdd.length === setPieceIds.length
                            ? 'Add all pieces to Practice List'
                            : `Add ${piecesToAdd.length} more ${piecesToAdd.length === 1 ? 'piece' : 'pieces'} to Practice List`}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="relative">
              {/* Without `download` the download half is hidden, and the menu's
                  copy items (view access is enough) open from a plain
                  "Copy program" button in its place. */}
              {canDownload ? (
                <div className="flex">
                  <DownloadLink
                    ref={downloadLinkRef}
                    href={getSetlistPdfUrl(setlistId)}
                    className={`relative flex cursor-pointer items-center gap-2 rounded-l-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_BUTTON}`}
                  >
                    <HitArea />
                    <IconDownload size={16} />
                    Download set PDF
                  </DownloadLink>
                  <button
                    ref={downloadMenuButtonRef}
                    type="button"
                    onClick={() => toggleMenu('download')}
                    aria-label="More download and copy options"
                    className={`relative -ml-px flex cursor-pointer items-center justify-center rounded-r-md border border-border bg-paper-raised px-2 text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_CARET}`}
                  >
                    <HitArea start />
                    <IconChevronDown size={16} />
                  </button>
                </div>
              ) : (
                <button
                  ref={downloadMenuButtonRef}
                  type="button"
                  onClick={() => toggleMenu('download')}
                  className={`relative flex cursor-pointer items-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink transition-colors hover:border-accent ${PHONE_BUTTON}`}
                >
                  <HitArea />
                  <IconCopy size={16} />
                  Copy program
                  <IconChevronDown size={16} />
                </button>
              )}
              {downloadOpen && (
                <div className="absolute top-full left-0 z-10 mt-1 w-64 rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg">
                  {/* The Set PDF with annotations first, right after the
                      button's own Download set PDF; the copy items below
                      the divider. */}
                  {canDownload && canPractice && (
                    <>
                      {/* Your Sheet Viewer marks on each piece, as real PDF
                          annotations (needs practice, like the viewer).
                          With nothing to export it fades, with the reason
                          in a note under it. */}
                      {annotationsBlocked ? (
                        <div
                          aria-disabled="true"
                          className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm"
                        >
                          <IconDownload
                            size={16}
                            className="mt-0.5 shrink-0 text-ink-soft opacity-50"
                          />
                          <span>
                            <span className="block text-ink opacity-50">
                              Download set PDF + annotations
                            </span>
                            <span className="block text-xs text-ink-muted italic">
                              {annotationsBlocked}
                            </span>
                          </span>
                        </div>
                      ) : (
                        <DownloadLink
                          href={withAnnotations(getSetlistPdfUrl(setlistId))}
                          className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                        >
                          <IconDownload size={16} className="mt-0.5 shrink-0 text-ink-soft" />
                          <span>
                            Download set PDF + annotations
                            {!!annotationSummary?.hidden && (
                              <span className="block text-xs text-ink-muted italic">
                                Hidden colors are left out
                              </span>
                            )}
                          </span>
                        </DownloadLink>
                      )}
                      <div className="my-1 h-px bg-border" />
                    </>
                  )}
                  {/* Copying needs only view access, so these stay usable
                      without the download permission. */}
                  {(
                    [
                      ['markdown', 'Copy program as Markdown'],
                      ['text', 'Copy program as plain text'],
                    ] as const
                  ).map(([format, label]) => (
                    <button
                      key={format}
                      type="button"
                      disabled={!program}
                      onClick={(event) => program && handleCopyProgram(program[format], event)}
                      className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover disabled:opacity-50"
                    >
                      <IconCopy size={16} className="shrink-0 text-ink-soft" />
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleCopyProgramImage}
                    className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                  >
                    {imageCopyable ? (
                      <IconPhoto size={16} className="shrink-0 text-ink-soft" />
                    ) : (
                      <IconDownload size={16} className="shrink-0 text-ink-soft" />
                    )}
                    {imageCopyable ? 'Copy program as image' : 'Save program as image'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div>
            {setlist.description && (
              <div className="max-w-[60ch] text-[0.88rem] text-ink-soft">
                <MarkdownText>{setlist.description}</MarkdownText>
              </div>
            )}
            <div className="mt-3.5 flex flex-wrap gap-x-8 gap-y-3">
              <div className="min-w-0 break-words">
                <dt className="mb-0.5 text-[0.7rem] tracking-wide text-ink-soft uppercase">
                  Entries
                </dt>
                <dd className="text-[0.88rem] text-ink">{setlist.entryCount}</dd>
              </div>
              {setlist.entries.length > 0 && (
                <div className="min-w-0 break-words">
                  <dt className="mb-0.5 text-[0.7rem] tracking-wide text-ink-soft uppercase">
                    {duration.estimated ? 'Est. Duration' : 'Approx. Duration'}
                  </dt>
                  <dd className="text-[0.88rem] text-ink">{formatDuration(duration.seconds)}</dd>
                </div>
              )}
              <div className="min-w-0 break-words">
                <dt className="mb-0.5 text-[0.7rem] tracking-wide text-ink-soft uppercase">
                  Total pages
                </dt>
                <dd className="text-[0.88rem] text-ink">{setlist.totalPages}</dd>
              </div>
            </div>
          </div>

          <div className="mx-auto w-full max-w-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-medium text-ink">Program</h3>
              <button
                type="button"
                onClick={() => openEditSetlist('program')}
                className={`relative flex cursor-pointer items-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink hover:border-accent ${PHONE_BUTTON}`}
              >
                <HitArea />
                <IconListDetails size={16} />
                Edit program
              </button>
            </div>

            <div className="flex flex-col">
              {setlist.entries.length === 0 ? (
                <EmptyState
                  title="No pieces yet"
                  detail="Use Edit program to add pieces and other entries."
                  className="py-6"
                />
              ) : (
                setlist.entries.map((entry) => {
                  // A piece's opus follows its title in parentheses, as on
                  // Book and Person Details.
                  const title =
                    entry.kind === 'piece'
                      ? entry.piece?.workOpusNumber
                        ? `${entry.piece.title} (${entry.piece.workOpusNumber})`
                        : (entry.piece?.title ?? '')
                      : (entry.customName ?? '')
                  const durationSeconds =
                    entry.kind === 'piece' ? entry.piece?.duration : entry.customDurationSeconds
                  const rowContent = (
                    <>
                      {entry.role && (entry.kind === 'piece' || entry.customCountsAsMusic) && (
                        <span className="ml-10 block text-[0.65rem] font-medium tracking-wide text-ink-soft uppercase [font-variant:small-caps]">
                          {entry.role}
                        </span>
                      )}
                      <div className="flex items-baseline gap-2">
                        {/* Centered on the title's first line: a box one title line
                    tall (text-base's 1.5rem), pinned to the row's top. */}
                        <span className="flex h-6 w-8 shrink-0 items-center justify-center self-start font-sans text-sm tabular-nums text-ink-soft">
                          {entry.displayNumber ?? '—'}
                        </span>
                        <div className="min-w-0 flex-1">
                          {/* A custom entry counted as music (an improvisation,
                              a hymn sung from memory) takes a piece's title
                              look; other custom entries (announcements, the
                              offering) stay italics, at the same size. */}
                          <span
                            className={`block break-words ${
                              entry.kind === 'piece' || entry.customCountsAsMusic
                                ? 'font-display text-base font-medium text-ink'
                                : 'font-sans text-base font-normal text-ink-soft italic'
                            }`}
                          >
                            {title}
                          </span>
                        </div>
                        {durationSeconds != null && (
                          <TimeText
                            className="shrink-0 text-sm text-ink-soft"
                            text={formatDuration(durationSeconds)}
                          />
                        )}
                      </div>
                      {entry.kind === 'piece' && entry.piece && (
                        <div className="ml-10 break-words text-xs text-ink-soft">
                          <MetaLine
                            parts={[
                              personCreditPart(
                                entry.piece.composer.map((t) => t.name),
                                entry.piece.arranger.map((t) => t.name),
                              ),
                              entry.piece.keys.length > 0 ? (
                                <KeySequence keys={entry.piece.keys.map((k) => k.name)} />
                              ) : null,
                              // Shown pages: Manage Pages' skips left out, as in the Set PDF.
                              formatPages(entry.piece.lastPage - entry.piece.firstPage + 1),
                            ]}
                          />
                        </div>
                      )}
                      {/* A piece's description sits under its details line,
                          a custom entry's under its name. */}
                      {entry.description && (
                        <div className="mt-1 ml-10 rounded border border-border bg-paper-sunken px-2 py-1 text-xs leading-snug text-ink-soft">
                          <MarkdownText>{entry.description}</MarkdownText>
                        </div>
                      )}
                    </>
                  )
                  return (
                    <div key={entry.id} className="border-b border-border last:border-none">
                      <ContextMenu
                        hideTriggerButton
                        header={
                          entry.kind === 'piece' &&
                          entry.piece &&
                          canPractice &&
                          practiceStatuses.length > 0
                            ? (close) => (
                                <PracticeStatusStrip
                                  statuses={practiceStatuses}
                                  current={entry.practiceStatus ?? null}
                                  onChange={(status) => {
                                    if (entry.piece)
                                      pieceStatusMutation.mutate({
                                        pieceId: entry.piece.id,
                                        status,
                                      })
                                    close()
                                  }}
                                />
                              )
                            : undefined
                        }
                        items={getEntryMenuItems(
                          entry,
                          setEditingPieceId,
                          setEditingEntry,
                          setEditingRoleEntry,
                          (entryId) => removeMutation.mutate(entryId),
                          entry.kind === 'piece' && entry.piece && canPractice && practiceList
                            ? {
                                on: practiceList.some((e) => e.piece.id === entry.piece?.id),
                                toggle: () => {
                                  const pieceId = entry.piece?.id
                                  if (pieceId === undefined) return
                                  pieceListMutation.mutate({
                                    pieceId,
                                    add: !practiceList.some((e) => e.piece.id === pieceId),
                                  })
                                },
                              }
                            : null,
                        )}
                      >
                        {/* A piece row is a real link to its Piece Details page
                            (ClickableCard — cmd/middle-click open a new tab);
                            it reaches 1px over the lines around it, so its hover
                            fill covers them (as Practice History's rows). A
                            custom entry has no page to open. */}
                        {entry.kind === 'piece' && entry.piece ? (
                          <ClickableCard
                            to={`/pieces/${entry.piece.id}`}
                            state={{ backLabel: 'Setlist' }}
                            className="relative -mx-1.5 -my-px block rounded-md px-1.5 py-2.75 text-left hover:bg-paper-hover"
                          >
                            {rowContent}
                          </ClickableCard>
                        ) : (
                          <div className="py-2.5">{rowContent}</div>
                        )}
                      </ContextMenu>
                    </div>
                  )
                })
              )}

              {setlist.entries.length > 0 && (
                <div className="pt-3 text-center text-xs tracking-wide text-ink-soft uppercase">
                  {setlist.entryCount} {setlist.entryCount === 1 ? 'entry' : 'entries'}{' '}
                  <span aria-hidden="true">•</span> {setlist.totalPages}{' '}
                  {setlist.totalPages === 1 ? 'page' : 'pages'}
                  {setlist.entries.length > 0 && (
                    <>
                      {' '}
                      <span aria-hidden="true">•</span>{' '}
                      <TimeText
                        className="text-xs normal-case"
                        text={`${duration.estimated ? '~' : ''}${formatDuration(duration.seconds)}`}
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <Modal
            open={archiveModalOpen}
            onClose={() => setArchiveModalOpen(false)}
            labelledBy="archive-setlist-title"
          >
            <div className="flex flex-col gap-4">
              <div>
                <h2
                  id="archive-setlist-title"
                  className="font-display text-xl font-medium text-ink"
                >
                  {setlist.archived ? 'Unarchive this setlist?' : 'Archive this setlist?'}
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {setlist.archived
                    ? `"${setlist.name}" will move back into your active list.`
                    : `"${setlist.name}" will move out of your active list. You can unarchive it any time.`}
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setArchiveModalOpen(false)}
                  className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => archiveMutation.mutate()}
                  disabled={archiveMutation.isPending}
                  className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
                >
                  {setlist.archived ? 'Unarchive' : 'Archive'}
                </button>
              </div>
            </div>
          </Modal>

          <Modal
            open={duplicateModalOpen}
            onClose={() => setDuplicateModalOpen(false)}
            labelledBy="duplicate-setlist-title"
          >
            <div className="flex flex-col gap-4">
              <div>
                <h2
                  id="duplicate-setlist-title"
                  className="font-display text-xl font-medium text-ink"
                >
                  Duplicate this setlist
                </h2>
                <p className="mt-1 text-sm text-ink-soft">
                  Copies every entry in "{setlist.name}" into a new setlist. Both fields below are
                  optional.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="duplicate-title" className="text-sm text-ink-soft">
                  Title
                </label>
                <input
                  id="duplicate-title"
                  type="text"
                  value={duplicateTitle}
                  onChange={(event) => setDuplicateTitle(event.target.value)}
                  placeholder={`${setlist.name} (Copy)`}
                  className="rounded-md border border-border bg-paper-raised px-3 py-2 text-sm text-ink placeholder:text-ink-soft/60 focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="duplicate-gig-date" className="text-sm text-ink-soft">
                  Gig date
                </label>
                <input
                  id="duplicate-gig-date"
                  type="date"
                  value={duplicateGigDate}
                  onChange={(event) => setDuplicateGigDate(event.target.value)}
                  className="rounded-md border border-border bg-paper-raised px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
                <span className="text-xs text-ink-soft">
                  Leave blank to duplicate without a gig date.
                </span>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDuplicateModalOpen(false)}
                  className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => duplicateMutation.mutate()}
                  disabled={duplicateMutation.isPending}
                  className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
                >
                  {duplicateMutation.isPending ? 'Duplicating…' : 'Duplicate'}
                </button>
              </div>
            </div>
          </Modal>

          <EditSetlistModal
            open={editSetlistOpen}
            onClose={() => setEditSetlistOpen(false)}
            mode="edit"
            setlistId={setlistId}
            initialTab={editSetlistTab}
          />

          <EditEntryModal
            open={editingEntry !== null}
            onClose={() => setEditingEntry(null)}
            setlistId={setlistId}
            entry={editingEntry}
          />

          <EditRoleModal
            open={editingRoleEntry !== null}
            onClose={() => setEditingRoleEntry(null)}
            setlistId={setlistId}
            entry={editingRoleEntry}
          />

          {editingPiece && (
            <EditPieceModal
              piece={editingPiece}
              open={editingPieceId !== null}
              onClose={() => setEditingPieceId(null)}
            />
          )}
        </>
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
