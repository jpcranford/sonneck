import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { TimeText } from './TimeText'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconCalendarFilled,
  IconGripVertical,
  IconPencil,
  IconPlus,
  IconSearch,
  IconX,
} from '@tabler/icons-react'
import { ApiError } from '../api/client'
import { searchPieces } from '../api/pieces'
import {
  addSetlistEntry,
  createSetlist,
  getSetlist,
  removeSetlistEntry,
  reorderSetlistEntries,
  updateSetlist,
  updateSetlistEntry,
} from '../api/setlists'
import { useFreshOnOpen } from '../hooks/useFreshOnOpen'
import type { Piece, SetlistDetail, SetlistEntry, SetlistPieceSummary } from '../api/types'
import { personCreditPart } from '../lib/joinNames'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { InfoTooltip } from './InfoTooltip'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { MetaLine } from './MetaLine'
import { MarkdownText } from './MarkdownText'
import { Modal } from './Modal'
import { Toggle } from './Toggle'
import { showAlert } from '../lib/dialogs'
import { isMultilineField } from '../lib/multilineField'
import { MarkdownHint } from './MarkdownHint'
import { assumedDurationHint } from '../lib/setlistEstimate'
import { shownRange } from '../lib/sheetViewerSpreads'
import { counted } from '../lib/localeFormat'
import { atLeast } from '../lib/minDuration'

// Real port of EditSetlistMockup.tsx's own exported EditSetlistModal
// (Setlists design pass, Phase 10 mockup approved, decision 23's full
// fold; this is Phase 15's real build) — a single modal with two tabs
// ("Setlist Details" / "Program Order"), doubling as the New Setlist
// create state (decision 3a). Exported for reuse across SetlistPage.tsx
// (both its "Edit setlist"/"E" shortcut and its Program section's own
// "Edit Program" button open this same instance, landed on a different
// tab) and SetlistsLibraryPage.tsx (its own "New Setlist"/"Edit Setlist"
// actions).
//
// Whole-setlist delete does NOT live here (decision 1's own final call,
// confirmed against PieceContextMenu.tsx/BookContextMenu.tsx/PiecePage.tsx/
// BookDetailsPage.tsx) — it's an icon-only button on SetlistPage.tsx's own
// header, behind the shared confirm dialog, never inside this modal.
//
// One deliberate real-build simplification beyond what the mockup showed:
// in create mode, the Program Order tab still exists (so the tab strip
// itself doesn't change shape between modes) but shows a plain notice
// instead of the add/reorder UI — a setlist has to actually exist server-
// side (a real id) before POST .../entries has anywhere to post to. The
// mockup's own create-mode Program tab worked from pure local state with
// no such constraint; this asymmetry doesn't exist there.
//
// Nothing here is saved until a Save button is pressed. The Details tab's
// name/gigDate/description are local form state, and the Program tab works
// on a local copy of the entries (`entries`, filled once per open): adding
// a piece or custom entry, removing one and reordering change only that
// copy. Save Setlist applies all of it (saveAllMutation: the details, then
// removals, additions and the final order); Cancel discards it, without
// asking, like every other edit window. The one exception is an entry's
// own small Save in its inline role or custom-entry card: on an entry
// already in the setlist it writes that entry at once; on one added in
// this window it only updates the copy, which Save Setlist then creates.

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function parseDurationInput(value: string): number | undefined {
  const match = value.trim().match(/^(\d+):(\d{2})$/)
  if (!match) return undefined
  return Number(match[1]) * 60 + Number(match[2])
}

// An unfinished "+ Custom Entry" form left by Cancel, per setlist, so the
// next open shows it as it was. Kept for this tab in sessionStorage, outside
// the component, since the Setlists library mounts a fresh window per open.
type CustomEntryDraft = {
  name: string
  duration: string
  description: string
  countsAsMusic: boolean
  role: string
}
const customDraftKey = (setlistId: number) => `sonneck-setlist-custom-draft:${setlistId}`
const customEntryDrafts = {
  get(setlistId: number): CustomEntryDraft | null {
    try {
      const raw = sessionStorage.getItem(customDraftKey(setlistId))
      if (!raw) return null
      const d = JSON.parse(raw) as Partial<CustomEntryDraft>
      const str = (v: unknown) => (typeof v === 'string' ? v : '')
      return {
        name: str(d.name),
        duration: str(d.duration),
        description: str(d.description),
        countsAsMusic: d.countsAsMusic === true,
        role: str(d.role),
      }
    } catch {
      return null
    }
  },
  set(setlistId: number, draft: CustomEntryDraft) {
    try {
      sessionStorage.setItem(customDraftKey(setlistId), JSON.stringify(draft))
    } catch {
      // Storage unavailable: the draft just isn't kept.
    }
  },
  delete(setlistId: number) {
    try {
      sessionStorage.removeItem(customDraftKey(setlistId))
    } catch {
      // Nothing to clear.
    }
  },
}

type CustomEntryFields = {
  role: string | null
  customName: string
  customDurationSeconds: number | null
  description: string | null
  customCountsAsMusic: boolean
}

// A search result as a program row, for an entry added in this window.
function pieceSummary(piece: Piece): SetlistPieceSummary {
  return {
    id: piece.id,
    title: piece.title,
    workOpusNumber: piece.workOpusNumber.value,
    composer: piece.composer.values,
    arranger: piece.arranger.values,
    keys: piece.keys,
    duration: piece.duration,
    pageCount: piece.pageCount,
    ...shownPages(piece),
  }
}

function shownPages(piece: Piece) {
  const { first, last } = shownRange(piece.pageCount, piece.skipStart, piece.skipEnd)
  return { firstPage: first, lastPage: last }
}

function pieceKeysLabel(piece: Piece | SetlistEntry['piece']): string {
  return (piece?.keys ?? []).map((k) => k.name).join(' › ')
}

type SetlistModalTab = 'details' | 'program'

interface EditSetlistModalProps {
  open: boolean
  onClose: () => void
  // 'create' is decision 3a's "doubles as the New Setlist modal" state —
  // blank fields, no Program tab content yet.
  mode: 'create' | 'edit'
  // Required when mode === 'edit'.
  setlistId?: number
  // Which tab this modal lands on the next time it opens — re-applied via
  // the sync effect below on every open, not just once at mount, since
  // this component's own instance persists across open/close (the caller
  // toggles `open`, doesn't conditionally render <EditSetlistModal>
  // itself) — same posture Modal.tsx's own mounted/visible sync takes for
  // the identical reason.
  initialTab?: SetlistModalTab
  // Fired once a create-mode Save actually creates the setlist — lets the
  // caller navigate to its new Setlist Details page. Not used in edit
  // mode.
  onCreated?: (setlist: SetlistDetail) => void
  // Create mode only: the name field's starting value (e.g. what was
  // already typed into AddToSetlistPicker's search before "New Setlist…").
  initialName?: string
}

type AddRowMode = 'buttons' | 'search' | 'custom'

export function EditSetlistModal({
  open,
  onClose,
  mode,
  setlistId,
  initialTab = 'details',
  onCreated,
  initialName = '',
}: EditSetlistModalProps) {
  const queryClient = useQueryClient()
  const canCreate = hasPermission(useAuth(), 'create')

  const [activeTab, setActiveTab] = useState<SetlistModalTab>(initialTab)
  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: this component's instance persists across open/close, so the caller's requested tab has to be re-applied on every open, not just once at mount.
    setActiveTab(initialTab)
  }, [open, initialTab])

  const { data: setlistDetail } = useQuery({
    queryKey: ['setlist', setlistId],
    queryFn: () => getSetlist(setlistId!),
    enabled: mode === 'edit' && setlistId != null,
  })

  // The Program as it will be saved: filled once per open (with the
  // Details fields, below), then changed only here until Save Setlist.
  // An entry added in this window has a negative id until it's saved.
  const [entries, setEntries] = useState<SetlistEntry[]>([])
  const nextDraftId = useRef(-1)
  const [name, setName] = useState('')
  const [gigDate, setGigDate] = useState('')
  const [description, setDescription] = useState('')

  // Re-syncs the Details fields exactly once per open — not on every
  // setlistDetail change while open, which would otherwise silently
  // clobber an in-progress name/gigDate/description edit the moment a
  // Program-tab action (add/remove/reorder) writes fresh data into the
  // same ['setlist', id] cache entry this query shares.
  const detailsSyncedRef = useRef(false)
  // In edit mode the Details fields fill from the setlist as the server has
  // it now (hooks/useFreshOnOpen), not the cached copy — locked until then.
  // If that fetch fails, the effect below falls back to the cached copy.
  const loadingFresh = useFreshOnOpen(
    open && mode === 'edit' && setlistId != null,
    ['setlist', setlistId],
    () => getSetlist(setlistId!),
    (fresh) => {
      setName(fresh.name)
      setGigDate(fresh.gigDate ?? '')
      setDescription(fresh.description ?? '')
      setEntries(fresh.entries)
      detailsSyncedRef.current = true
    },
  )
  useEffect(() => {
    if (!open) {
      detailsSyncedRef.current = false
      return
    }
    if (detailsSyncedRef.current) return
    if (mode === 'create') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: syncs local form state to an external controlled prop (this component's instance persists across open/close), same posture Modal.tsx's own mounted/visible sync takes. Guarded by detailsSyncedRef so it only runs once per open, not on every unrelated re-render.
      setName(initialName)
      setGigDate('')
      setDescription('')
      setEntries([])
      detailsSyncedRef.current = true
      return
    }
    if (setlistDetail && !loadingFresh) {
      setName(setlistDetail.name)
      setGigDate(setlistDetail.gigDate ?? '')
      setDescription(setlistDetail.description ?? '')
      setEntries(setlistDetail.entries)
      detailsSyncedRef.current = true
    }
  }, [open, mode, setlistDetail, initialName, loadingFresh])

  const [draggingId, setDraggingId] = useState<number | null>(null)

  const [ghostPos, setGhostPos] = useState<{ x: number; y: number } | null>(null)
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
  const [dragWidth, setDragWidth] = useState(0)
  const scrollContainerRef = useRef<HTMLElement | null>(null)
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)
  // Restarts the auto-scroll loop (below) after it stopped outside the
  // edge zones.
  const autoScrollWakeRef = useRef<(() => void) | null>(null)

  const [addRowMode, setAddRowMode] = useState<AddRowMode>('buttons')
  const [pieceQuery, setPieceQuery] = useState('')
  const debouncedPieceQuery = useDebouncedValue(pieceQuery)
  const [searchHighlight, setSearchHighlight] = useState(-1)
  const [editingEntryId, setEditingEntryId] = useState<number | null>(null)
  const [customName, setCustomName] = useState('')
  const [customDuration, setCustomDuration] = useState('')
  const [customDescription, setCustomDescription] = useState('')
  const [customCountsAsMusic, setCustomCountsAsMusic] = useState(false)
  // Shown, and saved, only while Count as music is on (as on a piece).
  const [customRole, setCustomRole] = useState('')
  // A piece row's pencil opens an inline role-and-description card in the row's own
  // position (renderRoleForm) — shares `editingEntryId` with the custom
  // inline form, so only one card is ever open and the scroll-into-view
  // effect covers it too.
  const [roleDraft, setRoleDraft] = useState('')
  const [descriptionDraft, setDescriptionDraft] = useState('')
  // The entry's role and description when its card opened.
  const [entryDraftSaved, setEntryDraftSaved] = useState({ role: '', description: '' })
  const pieceSearchInputRef = useRef<HTMLInputElement>(null)
  const customNameInputRef = useRef<HTMLInputElement>(null)

  // A "+ Custom Entry" form left unfinished by Cancel comes back as it was.
  useEffect(() => {
    if (!open || mode !== 'edit' || setlistId == null) return
    const draft = customEntryDrafts.get(setlistId)
    if (!draft) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: restores the form kept by Cancel, once per open (this component's instance can persist across open/close).
    setEditingEntryId(null)
    setCustomName(draft.name)
    setCustomDuration(draft.duration)
    setCustomDescription(draft.description)
    setCustomCountsAsMusic(draft.countsAsMusic)
    setCustomRole(draft.role)
    setAddRowMode('custom')
  }, [open, mode, setlistId])
  const expandedRef = useRef<HTMLElement | null>(null)
  const setExpandedRef = useCallback((node: HTMLElement | null) => {
    expandedRef.current = node
  }, [])

  const { data: pieceResults = [] } = useQuery({
    queryKey: ['pieces', 'setlist-search', debouncedPieceQuery],
    queryFn: () =>
      debouncedPieceQuery.trim()
        ? searchPieces({ query: debouncedPieceQuery, limit: 20 })
        : searchPieces({ sort: 'dateAdded', dir: 'desc', limit: 5 }),
    enabled: addRowMode === 'search',
  })

  const libraryPieceIdsInProgram = useMemo(() => {
    const ids = new Set<number>()
    for (const entry of entries) {
      if (entry.kind === 'piece' && entry.piece) ids.add(entry.piece.id)
    }
    return ids
  }, [entries])

  // Every mutation below writes the full updated SetlistResponse straight
  // into the shared ['setlist', id] cache on success (every entry endpoint
  // except remove returns it) — SetlistPage.tsx's own query reads the same
  // key, so its Program list picks up the change immediately with no
  // separate invalidate/refetch round trip.
  function applyUpdatedSetlist(updated: SetlistDetail) {
    queryClient.setQueryData(['setlist', setlistId], updated)
    // Setlist Details' copy-as-text program (['setlist', id, 'program']) is
    // cached separately from the setlist itself, so it needs its own refresh
    // or the C/M copy shortcuts keep the old program.
    queryClient.invalidateQueries({ queryKey: ['setlist', setlistId, 'program'] })
  }

  // An entry's own small Save, on an entry already in the setlist: writes
  // just that entry, then takes the saved copy into the draft (the rest of
  // the draft keeps its unsaved changes).
  function takeSavedEntry(updated: SetlistDetail, entryId: number) {
    applyUpdatedSetlist(updated)
    const saved = updated.entries.find((e) => e.id === entryId)
    if (saved) setEntries((current) => current.map((e) => (e.id === entryId ? saved : e)))
  }

  const editCustomMutation = useMutation({
    mutationFn: ({ entryId, body }: { entryId: number; body: CustomEntryFields }) => {
      return updateSetlistEntry(setlistId!, entryId, body)
    },
    onSuccess: (updated, { entryId }) => takeSavedEntry(updated, entryId),
    onError: (error) =>
      showAlert(error instanceof ApiError ? error.message : 'Could not save that entry.'),
  })

  // Piece entries only carry `role` and `description` on PATCH's
  // full-replace body (their custom_* columns are never written —
  // repo.UpdateSetlistEntry).
  const editRoleMutation = useMutation({
    mutationFn: ({
      entryId,
      role,
      description,
    }: {
      entryId: number
      role: string | null
      description: string | null
    }) =>
      updateSetlistEntry(setlistId!, entryId, { role, description, customCountsAsMusic: false }),
    onSuccess: (updated, { entryId }) => takeSavedEntry(updated, entryId),
    onError: (error) =>
      showAlert(error instanceof ApiError ? error.message : 'Could not save that entry.'),
  })

  function patchDraftEntry(entryId: number, patch: Partial<SetlistEntry>) {
    setEntries((current) => current.map((e) => (e.id === entryId ? { ...e, ...patch } : e)))
  }

  function removeEntry(id: number) {
    setEntries((current) => current.filter((e) => e.id !== id))
  }

  function openPieceSearch() {
    setEditingEntryId(null)
    setPieceQuery('')
    setSearchHighlight(-1)
    setAddRowMode('search')
  }

  function closeAddRow() {
    setAddRowMode('buttons')
  }

  // Selecting a result always appends a new instance (decision 4 —
  // duplicates allowed on purpose). The search stays open afterward so
  // several pieces can be added in a row — only the query/highlight reset.
  function selectPiece(piece: Piece) {
    const id = nextDraftId.current--
    setEntries((current) => [
      ...current,
      {
        id,
        kind: 'piece',
        piece: pieceSummary(piece),
        customCountsAsMusic: false,
        role: null,
        displayNumber: null,
      },
    ])
    setPieceQuery('')
    setSearchHighlight(-1)
    pieceSearchInputRef.current?.focus()
  }

  const addPieceButtonRef = useRef<HTMLButtonElement>(null)
  function onPieceSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSearchHighlight((h) => (pieceResults.length === 0 ? -1 : (h + 1) % pieceResults.length))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSearchHighlight((h) =>
        pieceResults.length === 0 ? -1 : (h - 1 + pieceResults.length) % pieceResults.length,
      )
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      const target = pieceResults[searchHighlight]
      if (target) selectPiece(target)
    } else if (event.key === 'Escape') {
      // Only the search closes, not the window with it; the focus goes back
      // to the button that opened it.
      event.preventDefault()
      event.stopPropagation()
      closeAddRow()
      addPieceButtonRef.current?.focus()
    }
  }

  function openAddCustomForm() {
    setEditingEntryId(null)
    setCustomName('')
    setCustomDuration('')
    setCustomDescription('')
    setCustomCountsAsMusic(false)
    setAddRowMode('custom')
  }

  function openEditCustomForm(entry: SetlistEntry) {
    if (addRowMode !== 'buttons') closeAddRow()
    setEditingEntryId(entry.id)
    setCustomName(entry.customName ?? '')
    setCustomDuration(
      entry.customDurationSeconds != null ? formatDuration(entry.customDurationSeconds) : '',
    )
    setCustomDescription(entry.description ?? '')
    setCustomCountsAsMusic(entry.customCountsAsMusic)
    setCustomRole(entry.role ?? '')
  }

  function openEditRoleForm(entry: SetlistEntry) {
    if (addRowMode !== 'buttons') closeAddRow()
    setEditingEntryId(entry.id)
    setRoleDraft(entry.role ?? '')
    setDescriptionDraft(entry.description ?? '')
    setEntryDraftSaved({ role: entry.role ?? '', description: entry.description ?? '' })
  }

  function closeRoleForm() {
    setEditingEntryId(null)
    setRoleDraft('')
    setDescriptionDraft('')
    setEntryDraftSaved({ role: '', description: '' })
  }

  const roleFormChanged =
    roleDraft.trim() !== entryDraftSaved.role ||
    descriptionDraft.trim() !== entryDraftSaved.description

  // Saves only a change; a field left blank clears it.
  function submitRoleForm() {
    if (!roleFormChanged || editingEntryId == null) return
    const role = roleDraft.trim() || null
    const description = descriptionDraft.trim() || null
    if (editingEntryId < 0) {
      patchDraftEntry(editingEntryId, { role, description: description ?? undefined })
      closeRoleForm()
      return
    }
    editRoleMutation.mutate(
      { entryId: editingEntryId, role, description },
      { onSuccess: closeRoleForm },
    )
  }

  function closeCustomForm() {
    setEditingEntryId(null)
    setCustomName('')
    setCustomDuration('')
    setCustomDescription('')
    setCustomCountsAsMusic(false)
    setCustomRole('')
    if (addRowMode === 'custom') closeAddRow()
  }

  function selectAddMode(target: 'search' | 'custom') {
    if (addRowMode === target) {
      if (target === 'custom') closeCustomForm()
      else closeAddRow()
      return
    }
    if (target === 'search') openPieceSearch()
    else openAddCustomForm()
  }

  // The custom form's fields as a new entry for the draft (null without a
  // name): what "Add" appends, and what Save Setlist takes along from an
  // add form left filled in.
  function newCustomEntry(): SetlistEntry | null {
    if (!customName.trim()) return null
    return {
      id: nextDraftId.current--,
      kind: 'custom',
      displayNumber: null,
      role: customCountsAsMusic ? customRole.trim() || null : null,
      customName: customName.trim(),
      customDurationSeconds: parseDurationInput(customDuration),
      description: customDescription.trim() || undefined,
      customCountsAsMusic,
    }
  }

  function submitCustomForm() {
    if (!customName.trim()) return
    if (editingEntryId == null) {
      // A new entry joins the draft; the form stays open for another.
      const entry = newCustomEntry()!
      setEntries((current) => [...current, entry])
      setCustomName('')
      setCustomDuration('')
      setCustomDescription('')
      setCustomCountsAsMusic(false)
      setCustomRole('')
      customNameInputRef.current?.focus()
      return
    }
    const body: CustomEntryFields = {
      role: customCountsAsMusic ? customRole.trim() || null : null,
      customName: customName.trim(),
      customDurationSeconds: parseDurationInput(customDuration) ?? null,
      description: customDescription.trim() || null,
      customCountsAsMusic,
    }
    const draftFields = {
      role: body.role,
      customName: body.customName,
      customDurationSeconds: body.customDurationSeconds ?? undefined,
      description: body.description ?? undefined,
      customCountsAsMusic: body.customCountsAsMusic,
    }
    if (editingEntryId < 0) {
      patchDraftEntry(editingEntryId, draftFields)
      closeCustomForm()
    } else {
      editCustomMutation.mutate({ entryId: editingEntryId, body }, { onSuccess: closeCustomForm })
    }
  }

  // Pointer-based reorder — works for mouse and touch alike. Capture is
  // set on `listRef` (the outer, never-reordered container), not on the
  // card being dragged — a card that reorders during its own drag loses
  // pointer capture the instant React relocates its DOM node, which would
  // otherwise strand `draggingId` set (CLAUDE.md's own standing gotcha).
  const listRef = useRef<HTMLDivElement>(null)

  function isDragHandle(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('.drag-handle') != null
  }

  function isDragBlocker(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest('.no-drag') != null
  }

  const reorderAtPoint = useCallback((fromId: number, clientX: number, clientY: number) => {
    const el = document.elementFromPoint(clientX, clientY)
    const rowEl = el?.closest('[data-entry-id]') as HTMLElement | null
    const overId = rowEl?.dataset.entryId ? Number(rowEl.dataset.entryId) : null
    if (overId == null || overId === fromId) return
    setEntries((current) => {
      const fromIndex = current.findIndex((e) => e.id === fromId)
      const toIndex = current.findIndex((e) => e.id === overId)
      if (fromIndex === -1 || toIndex === -1) return current
      const next = [...current]
      const [moved] = next.splice(fromIndex, 1)
      next.splice(toIndex, 0, moved)
      return next
    })
  }, [])

  function onCardPointerDown(event: ReactPointerEvent<HTMLDivElement>, id: number) {
    if (isDragBlocker(event.target)) return
    // By touch, only the grip starts a drag — the rest of the row scrolls
    // the list like any other content. A mouse can grab the whole row.
    if (event.pointerType !== 'mouse' && !isDragHandle(event.target)) return
    const rect = event.currentTarget.getBoundingClientRect()
    setDragOffset({ x: event.clientX - rect.left, y: event.clientY - rect.top })
    setDragWidth(rect.width)
    scrollContainerRef.current = listRef.current?.closest('.overflow-y-auto') as HTMLElement | null
    lastPointerRef.current = { x: event.clientX, y: event.clientY }
    listRef.current?.setPointerCapture(event.pointerId)
    setDraggingId(id)
    setGhostPos({ x: event.clientX, y: event.clientY })
  }

  useEffect(() => {
    if (!draggingId) return
    document.body.style.cursor = 'grabbing'
    return () => {
      document.body.style.cursor = ''
    }
  }, [draggingId])

  function onListPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingId) return
    setGhostPos({ x: event.clientX, y: event.clientY })
    lastPointerRef.current = { x: event.clientX, y: event.clientY }
    reorderAtPoint(draggingId, event.clientX, event.clientY)
    autoScrollWakeRef.current?.()
  }

  // Auto-scroll while the ghost sits near the list's own scrolled top/
  // bottom edge — a rAF loop re-checks the last-known pointer position on
  // every frame, not just on pointermove, so the list keeps reordering
  // correctly under a stationary pointer as new rows scroll into reach.
  // The loop runs only while the pointer is in an edge zone (a pointer
  // move restarts it), so a drag through the middle of the list doesn't
  // keep the processor busy every frame.
  useEffect(() => {
    if (!draggingId) return
    const activeDraggingId = draggingId
    const EDGE_ZONE = 56
    const MAX_SPEED = 14
    let rafId = 0

    function tick() {
      rafId = 0
      const container = scrollContainerRef.current
      const pointer = lastPointerRef.current
      if (container && pointer) {
        const rect = container.getBoundingClientRect()
        let speed = 0
        if (pointer.y < rect.top + EDGE_ZONE) {
          speed = -MAX_SPEED * (1 - Math.max(0, pointer.y - rect.top) / EDGE_ZONE)
        } else if (pointer.y > rect.bottom - EDGE_ZONE) {
          speed = MAX_SPEED * (1 - Math.max(0, rect.bottom - pointer.y) / EDGE_ZONE)
        }
        if (speed !== 0) {
          container.scrollTop += speed
          reorderAtPoint(activeDraggingId, pointer.x, pointer.y)
          rafId = requestAnimationFrame(tick)
        }
      }
    }
    autoScrollWakeRef.current = () => {
      if (!rafId) rafId = requestAnimationFrame(tick)
    }
    autoScrollWakeRef.current()
    return () => {
      cancelAnimationFrame(rafId)
      autoScrollWakeRef.current = null
    }
  }, [draggingId, reorderAtPoint])

  // Drop — the new order stays in the draft until Save Setlist.
  function endDrag() {
    setDraggingId(null)
    setGhostPos(null)
    scrollContainerRef.current = null
    lastPointerRef.current = null
  }

  // Set the moment a save starts, before the button redraws, and kept until
  // it fails or the window next opens: another Shift+Enter (a held key
  // repeats, even while the window closes) would create a second setlist.
  const busyRef = useRef(false)
  useEffect(() => {
    if (open) busyRef.current = false
  }, [open])
  const createMutation = useMutation({
    mutationFn: () =>
      atLeast(
        createSetlist({
          name: name.trim(),
          gigDate: gigDate || null,
          description: description.trim() || null,
        }),
      ),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      onCreated?.(created)
      onClose()
    },
    onError: (error) => {
      busyRef.current = false
      showAlert(error instanceof ApiError ? error.message : 'Could not create this setlist.')
    },
  })

  // Save Setlist: the details, then the Program made to match the draft —
  // entries removed, entries added in this window created (each with its
  // role or custom fields, appended in draft order), and the final order
  // sent if it isn't already the server's.
  async function saveAll(entries: SetlistEntry[]) {
    const id = setlistId!
    const saved =
      queryClient.getQueryData<SetlistDetail>(['setlist', id])?.entries ??
      setlistDetail?.entries ??
      []
    await updateSetlist(id, {
      name: name.trim(),
      gigDate: gigDate || null,
      description: description.trim() || null,
      archived: setlistDetail?.archived ?? false,
    })
    const keptIds = new Set(entries.filter((e) => e.id > 0).map((e) => e.id))
    const removed = saved.filter((e) => !keptIds.has(e.id))
    for (const entry of removed) await removeSetlistEntry(id, entry.id)
    const realIds = new Map<number, number>()
    for (const entry of entries) {
      if (entry.id > 0) continue
      const body =
        entry.kind === 'piece'
          ? { pieceId: entry.piece!.id, role: entry.role, description: entry.description ?? null }
          : {
              role: entry.role,
              customName: entry.customName,
              customDurationSeconds: entry.customDurationSeconds ?? null,
              description: entry.description ?? null,
              customCountsAsMusic: entry.customCountsAsMusic,
            }
      const after = await addSetlistEntry(id, body)
      realIds.set(entry.id, after.entries[after.entries.length - 1].id)
    }
    const finalIds = entries.map((e) => (e.id > 0 ? e.id : realIds.get(e.id)!))
    const serverIds = [
      ...saved.filter((e) => keptIds.has(e.id)).map((e) => e.id),
      ...entries.filter((e) => e.id < 0).map((e) => realIds.get(e.id)!),
    ]
    if (finalIds.some((v, i) => v !== serverIds[i])) await reorderSetlistEntries(id, finalIds)
    return getSetlist(id)
  }
  const saveAllMutation = useMutation({
    mutationFn: (entries: SetlistEntry[]) => atLeast(saveAll(entries)),
    onSuccess: (updated) => {
      if (setlistId != null) customEntryDrafts.delete(setlistId)
      applyUpdatedSetlist(updated)
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      queryClient.invalidateQueries({ queryKey: ['setlist-memberships'] })
      onClose()
    },
    onError: (error) => {
      busyRef.current = false
      showAlert(error instanceof ApiError ? error.message : 'Could not save this setlist.')
      // Part of it may have saved: show the page what the server has now.
      queryClient.invalidateQueries({ queryKey: ['setlist', setlistId] })
    },
  })

  // Cancel discards the window's changes but keeps a "+ Custom Entry" form
  // with anything typed in it, for the next open.
  function handleCancel() {
    if (setlistId != null) {
      const addingCustom = addRowMode === 'custom' && editingEntryId == null
      const draft = {
        name: customName,
        duration: customDuration,
        description: customDescription,
        countsAsMusic: customCountsAsMusic,
        role: customRole,
      }
      const filled =
        draft.name.trim() || draft.duration.trim() || draft.description.trim() || draft.role.trim()
      if (addingCustom && filled) customEntryDrafts.set(setlistId, draft)
      else customEntryDrafts.delete(setlistId)
    }
    closeAddRow()
    closeCustomForm()
    onClose()
  }

  const saving = createMutation.isPending || saveAllMutation.isPending

  function handleSave() {
    if (!open || busyRef.current || !name.trim() || loadingFresh) return
    busyRef.current = true
    if (mode === 'create') {
      createMutation.mutate()
    } else {
      // A "+ Custom Entry" form with a name is added at the end first.
      const pending = addRowMode === 'custom' && editingEntryId == null ? newCustomEntry() : null
      const toSave = pending ? [...entries, pending] : entries
      if (pending) {
        setEntries(toSave)
        closeCustomForm()
      }
      saveAllMutation.mutate(toSave)
    }
  }

  function handleFormKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    // A line break in a description/notes field, never a save.

    if (isMultilineField(event.target)) return
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      if (name.trim()) handleSave()
    }
  }

  // Scrolls whichever block just opened (piece search / custom-entry add /
  // an existing entry's inline edit) fully into view, with a small peek
  // past its own bottom edge.
  useEffect(() => {
    if (addRowMode === 'buttons' && editingEntryId === null) return
    const target = expandedRef.current
    const container = target?.closest('.overflow-y-auto') as HTMLElement | null
    if (!target || !container) return
    const targetRect = target.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    const EXTRA_PEEK = 16
    if (targetRect.bottom > containerRect.bottom) {
      container.scrollTop += targetRect.bottom - containerRect.bottom + EXTRA_PEEK
    } else if (targetRect.top < containerRect.top) {
      container.scrollTop -= containerRect.top - targetRect.top
    }
  }, [addRowMode, editingEntryId])

  const draggingEntry = draggingId != null ? entries.find((e) => e.id === draggingId) : undefined

  function renderCustomEntryForm(key: string, wrapperClassName: string) {
    return (
      <form
        key={key}
        ref={setExpandedRef}
        onSubmit={(event) => {
          event.preventDefault()
          submitCustomForm()
        }}
        className={wrapperClassName}
      >
        <button
          type="button"
          onClick={closeCustomForm}
          aria-label="Cancel custom entry"
          className="absolute top-2 right-2 cursor-pointer rounded p-1 text-ink-soft hover:bg-paper-hover hover:text-ink"
        >
          <IconX size={13} />
        </button>
        <label htmlFor="f-custom-name" className="text-sm text-ink-soft">
          Name
        </label>
        <input
          ref={customNameInputRef}
          id="f-custom-name"
          type="text"
          autoFocus
          value={customName}
          onChange={(event) => setCustomName(event.target.value)}
          placeholder="Welcome &amp; Announcements"
          className="mt-1 mb-2 w-full rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm text-ink"
        />
        <div className="mb-2 flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="f-custom-duration" className="text-sm text-ink-soft">
              Duration
            </label>
            <input
              id="f-custom-duration"
              type="text"
              value={customDuration}
              onChange={(event) => setCustomDuration(event.target.value)}
              placeholder={assumedDurationHint(customCountsAsMusic)}
              className="mt-1 w-full rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm text-ink"
            />
          </div>
          <div className="flex flex-1 py-1.5">
            <Toggle
              checked={customCountsAsMusic}
              onChange={setCustomCountsAsMusic}
              label="Count as music"
            />
          </div>
        </div>
        {customCountsAsMusic && (
          <>
            <label htmlFor="f-custom-role" className="text-sm text-ink-soft">
              Role
            </label>
            <input
              id="f-custom-role"
              type="text"
              value={customRole}
              onChange={(event) => setCustomRole(event.target.value)}
              placeholder="Encore"
              className="mt-1 mb-2 w-full rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm text-ink"
            />
          </>
        )}
        <label htmlFor="f-custom-description" className="text-sm text-ink-soft">
          Description
        </label>
        <MarkdownHint className="mt-1 mb-3">
          <textarea
            id="f-custom-description"
            value={customDescription}
            onChange={(event) => setCustomDescription(event.target.value)}
            placeholder="Reminder: thank everyone for coming before the last piece."
            rows={2}
            className="w-full resize-none px-3 pt-1.5 pb-1 text-sm text-ink bg-transparent outline-none focus-visible:outline-none"
          />
        </MarkdownHint>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={closeCustomForm}
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm text-ink hover:border-accent"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!customName.trim() || editCustomMutation.isPending}
            className="cursor-pointer rounded-md bg-accent-fill px-3 py-1.5 text-sm text-white hover:bg-accent-fill/90 disabled:opacity-50"
          >
            {editingEntryId ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    )
  }

  // Same chrome as renderCustomEntryForm's inline edit, with the piece's
  // own title kept visible so it's clear which row this edits.
  function renderRoleForm(entry: SetlistEntry) {
    return (
      <form
        key={entry.id}
        ref={setExpandedRef}
        onSubmit={(event) => {
          event.preventDefault()
          submitRoleForm()
        }}
        className="relative rounded-md border border-accent bg-paper p-3"
      >
        <button
          type="button"
          onClick={closeRoleForm}
          aria-label="Cancel entry edit"
          className="absolute top-2 right-2 cursor-pointer rounded p-1 text-ink-soft hover:bg-paper-hover hover:text-ink"
        >
          <IconX size={13} />
        </button>
        <div className="mb-2 truncate pr-6 font-display text-sm font-medium text-ink">
          {entry.piece?.title}
        </div>
        <label htmlFor="f-entry-role-inline" className="text-sm text-ink-soft">
          Role
        </label>
        <input
          id="f-entry-role-inline"
          type="text"
          autoFocus
          value={roleDraft}
          onChange={(event) => setRoleDraft(event.target.value)}
          placeholder="Opener"
          className="mt-1 mb-2 w-full rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm text-ink"
        />
        <label htmlFor="f-entry-description-inline" className="text-sm text-ink-soft">
          Description
        </label>
        <MarkdownHint className="mt-1 mb-3">
          <textarea
            id="f-entry-description-inline"
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            placeholder="Take the repeat; hold the last chord a little longer."
            rows={2}
            className="w-full resize-none px-3 pt-1.5 pb-1 text-sm text-ink bg-transparent outline-none focus-visible:outline-none"
          />
        </MarkdownHint>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={closeRoleForm}
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-3 py-1.5 text-sm text-ink hover:border-accent"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!roleFormChanged || editRoleMutation.isPending}
            className="cursor-pointer rounded-md bg-accent-fill px-3 py-1.5 text-sm text-white hover:bg-accent-fill/90 disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </form>
    )
  }

  return (
    <>
      <Modal
        open={open}
        onClose={handleCancel}
        labelledBy="edit-setlist-title"
        size="md"
        header={
          <div className="-mx-6 border-b border-border px-6">
            <div className="flex items-start justify-between gap-4 pb-4">
              <div>
                <h2 id="edit-setlist-title" className="font-display text-2xl font-medium text-ink">
                  {mode === 'create' ? 'New setlist' : 'Edit setlist'}
                </h2>
                {mode === 'edit' && setlistDetail && (
                  <p className="text-sm text-ink-soft">{setlistDetail.name}</p>
                )}
              </div>
              <button
                type="button"
                onClick={handleCancel}
                aria-label="Close"
                className="mt-1 shrink-0 cursor-pointer text-ink-soft hover:text-accent"
              >
                <IconX size={22} />
              </button>
            </div>
            <div className="flex gap-6">
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={`-mb-px cursor-pointer border-b-2 pb-2 text-sm font-medium ${
                  activeTab === 'details'
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-soft hover:text-ink'
                }`}
              >
                Setlist details
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('program')}
                className={`-mb-px cursor-pointer border-b-2 pb-2 text-sm font-medium ${
                  activeTab === 'program'
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-soft hover:text-ink'
                }`}
              >
                Program order
              </button>
            </div>
          </div>
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!name.trim() || saving || loadingFresh}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
            >
              {/* "Save Setlist", not "Save": the Program tab's inline role and
                  custom-entry cards have small Save buttons of their own. It
                  saves both tabs. */}
              {saving ? 'Saving…' : 'Save setlist'}
            </button>
          </div>
        }
      >
        <div onKeyDown={handleFormKeyDown}>
          {/* Locked while the latest copy loads (useFreshOnOpen). */}
          <fieldset
            disabled={loadingFresh}
            className={activeTab === 'details' ? 'flex min-w-0 flex-col gap-4' : 'hidden'}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor="f-setlist-name" className="text-sm text-ink-soft">
                Name <span className="text-ink-faint italic">(Required)</span>
              </label>
              <input
                id="f-setlist-name"
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="w-full rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="f-setlist-gig-date" className="text-sm text-ink-soft">
                Gig date
              </label>
              <input
                id="f-setlist-gig-date"
                type="date"
                value={gigDate}
                onChange={(event) => setGigDate(event.target.value)}
                className="w-fit rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
              />
              <span className="text-xs text-ink-soft">
                Shown in your browser’s own date format.
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="f-setlist-description" className="text-sm text-ink-soft">
                Description
              </label>
              <MarkdownHint>
                <textarea
                  id="f-setlist-description"
                  rows={4}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className="min-h-[96px] resize-none px-3 pt-2 pb-1 text-ink bg-transparent outline-none focus-visible:outline-none"
                />
              </MarkdownHint>
            </div>
          </fieldset>

          <div className={activeTab === 'program' ? '' : 'hidden'}>
            {mode === 'create' ? (
              <p className="px-2 py-8 text-center text-sm text-ink-soft italic">
                Save this setlist first to start adding its program.
              </p>
            ) : (
              <>
                <p className="mb-2 text-xs font-medium tracking-wide text-ink-soft uppercase">
                  Program ({entries.length})
                </p>
                <div
                  ref={listRef}
                  onPointerMove={onListPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onLostPointerCapture={endDrag}
                  className="flex flex-col gap-1.5"
                >
                  {entries.map((entry) => {
                    if (entry.kind === 'custom' && entry.id === editingEntryId) {
                      return renderCustomEntryForm(
                        String(entry.id),
                        'relative rounded-md border border-accent bg-paper p-3',
                      )
                    }
                    if (entry.kind === 'piece' && entry.id === editingEntryId) {
                      return renderRoleForm(entry)
                    }
                    const title =
                      entry.kind === 'piece' ? (entry.piece?.title ?? '') : (entry.customName ?? '')
                    const durationSeconds =
                      entry.kind === 'piece' ? entry.piece?.duration : entry.customDurationSeconds
                    return (
                      <div
                        key={entry.id}
                        data-entry-id={entry.id}
                        onPointerDown={(event) => onCardPointerDown(event, entry.id)}
                        className={`flex items-start gap-1.5 rounded-md border border-border bg-paper-raised px-2 py-1.5 cursor-grab select-none active:cursor-grabbing ${
                          draggingId === entry.id ? 'opacity-40' : ''
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="drag-handle -my-1.5 -ml-2 flex shrink-0 touch-none items-center self-stretch py-1.5 pr-1 pl-2 text-ink-fainter"
                        >
                          <IconGripVertical size={14} />
                        </span>
                        {/* A custom row's pencil opens its own inline form; a
                            piece row's opens the inline role card. */}
                        <button
                          type="button"
                          onClick={() =>
                            entry.kind === 'custom'
                              ? openEditCustomForm(entry)
                              : openEditRoleForm(entry)
                          }
                          aria-label={
                            entry.kind === 'custom'
                              ? `Edit ${title}`
                              : `Edit role and description for ${title}`
                          }
                          title={entry.kind === 'piece' ? 'Edit role and description' : undefined}
                          className="no-drag mt-0.5 shrink-0 cursor-pointer text-ink-soft hover:text-accent"
                        >
                          <IconPencil size={13} />
                        </button>
                        <div className="min-w-0 flex-1">
                          {entry.role && (entry.kind === 'piece' || entry.customCountsAsMusic) && (
                            <div className="truncate text-[0.65rem] font-medium tracking-wide text-ink-soft uppercase [font-variant:small-caps]">
                              {entry.role}
                            </div>
                          )}
                          <div
                            className={`truncate ${
                              entry.kind === 'piece'
                                ? 'font-display text-sm font-medium text-ink'
                                : 'font-sans text-sm font-normal text-ink-soft italic'
                            }`}
                          >
                            {title}
                          </div>
                          {entry.kind === 'piece' && (
                            <div className="truncate text-xs text-ink-soft">
                              <MetaLine
                                parts={[
                                  personCreditPart(
                                    entry.piece?.composer.map((t) => t.name) ?? [],
                                    entry.piece?.arranger.map((t) => t.name) ?? [],
                                  ),
                                  pieceKeysLabel(entry.piece) || null,
                                ]}
                              />
                            </div>
                          )}
                          {entry.description && (
                            <div className="line-clamp-2 text-xs text-ink-soft italic">
                              <MarkdownText>{entry.description}</MarkdownText>
                            </div>
                          )}
                        </div>
                        {durationSeconds != null && (
                          <TimeText
                            className="mt-0.5 shrink-0 text-xs text-ink-soft"
                            text={formatDuration(durationSeconds)}
                          />
                        )}
                        <button
                          type="button"
                          // Undone by Cancel until Save Setlist, so no
                          // confirmation here (Setlist Details' own Remove,
                          // which saves at once, still asks).
                          onClick={() => removeEntry(entry.id)}
                          aria-label={`Remove ${title}`}
                          className="no-drag mt-0.5 shrink-0 cursor-pointer text-ink-soft hover:text-ink"
                        >
                          <IconX size={14} />
                        </button>
                      </div>
                    )
                  })}

                  {/* Adding entries needs `create` (the server enforces it too);
                      without it this list can still be reordered and trimmed. */}
                  {canCreate && (
                    <div className="rounded-md bg-paper-raised overflow-hidden">
                      {/* With a panel open the two act as tabs: the open one has
                          the panel's fill and no bottom edge, so it runs into the
                          panel (which has no top border), and the other sits back
                          on paper-sunken with the bottom edge. */}
                      <div className="flex">
                        <button
                          type="button"
                          ref={addPieceButtonRef}
                          onClick={() => selectAddMode('search')}
                          className={`relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-tl-md border-t border-r border-l border-border px-3 py-2 text-sm font-medium transition-colors ${
                            addRowMode === 'buttons' ? 'rounded-bl-md border-b' : ''
                          } ${
                            addRowMode === 'search'
                              ? 'bg-paper-raised text-ink'
                              : addRowMode === 'buttons'
                                ? 'text-ink-soft hover:z-10 hover:border-accent'
                                : 'border-b bg-paper-sunken text-ink-soft hover:z-10 hover:border-accent'
                          }`}
                        >
                          <IconPlus size={14} />
                          Piece
                        </button>
                        <button
                          type="button"
                          onClick={() => selectAddMode('custom')}
                          className={`relative -ml-px flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-tr-md border-t border-r border-l border-border px-3 py-2 text-sm font-medium transition-colors ${
                            addRowMode === 'buttons' ? 'rounded-br-md border-b' : ''
                          } ${
                            addRowMode === 'custom'
                              ? 'bg-paper-raised text-ink'
                              : addRowMode === 'buttons'
                                ? 'text-ink-soft hover:z-10 hover:border-accent'
                                : 'border-b bg-paper-sunken text-ink-soft hover:z-10 hover:border-accent'
                          }`}
                        >
                          <IconPlus size={14} />
                          Custom entry
                        </button>
                      </div>

                      {addRowMode === 'search' && (
                        <div
                          ref={setExpandedRef}
                          className="border border-t-0 border-border rounded-b-md p-2.5"
                        >
                          <div className="relative">
                            <IconSearch
                              size={13}
                              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint"
                            />
                            <input
                              ref={pieceSearchInputRef}
                              type="text"
                              autoFocus
                              value={pieceQuery}
                              onChange={(event) => {
                                setPieceQuery(event.target.value)
                                setSearchHighlight(-1)
                              }}
                              onKeyDown={onPieceSearchKeyDown}
                              placeholder="Search pieces…"
                              aria-label="Search pieces"
                              className="w-full rounded-md border border-border bg-paper py-1.5 pr-8 pl-7 text-sm text-ink focus:border-accent focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={closeAddRow}
                              aria-label="Cancel adding a piece"
                              className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-1 text-ink-soft hover:bg-paper-hover hover:text-ink"
                            >
                              <IconX size={13} />
                            </button>
                          </div>
                          <p className="mt-2 mb-1 text-[0.65rem] font-medium tracking-wide text-ink-soft uppercase">
                            {pieceQuery.trim()
                              ? counted(pieceResults.length, 'match')
                              : 'Recently added'}
                          </p>
                          <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
                            {pieceResults.length === 0 ? (
                              <p className="px-2 py-4 text-center text-sm text-ink-muted italic">
                                No matches
                              </p>
                            ) : (
                              pieceResults.map((piece, i) => {
                                const inProgram = libraryPieceIdsInProgram.has(piece.id)
                                return (
                                  <div
                                    key={piece.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => selectPiece(piece)}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault()
                                        selectPiece(piece)
                                      }
                                    }}
                                    className={`flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left ${
                                      i === searchHighlight
                                        ? 'bg-paper-hover'
                                        : 'hover:bg-paper-hover'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 font-display text-sm font-medium text-ink">
                                        <span className="truncate">{piece.title}</span>
                                        {inProgram && (
                                          <span onClick={(event) => event.stopPropagation()}>
                                            <InfoTooltip
                                              message="Already in this setlist"
                                              ariaLabel="Already in this setlist"
                                              showPointerCursor={false}
                                              triggerClassName="shrink-0 text-accent"
                                            >
                                              <IconCalendarFilled size={12} />
                                            </InfoTooltip>
                                          </span>
                                        )}
                                      </div>
                                      <div className="truncate text-xs text-ink-soft">
                                        <MetaLine
                                          parts={[
                                            personCreditPart(
                                              piece.composer.values.map((p) => p.name),
                                              piece.arranger.values.map((p) => p.name),
                                            ),
                                            pieceKeysLabel(piece) || null,
                                          ]}
                                        />
                                      </div>
                                    </div>
                                    {piece.duration != null && (
                                      <TimeText
                                        className="shrink-0 text-xs text-ink-soft"
                                        text={formatDuration(piece.duration)}
                                      />
                                    )}
                                  </div>
                                )
                              })
                            )}
                          </div>
                        </div>
                      )}

                      {addRowMode === 'custom' &&
                        renderCustomEntryForm(
                          'add-custom-entry',
                          'relative border border-t-0 border-border rounded-b-md p-3',
                        )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </Modal>

      {draggingId != null &&
        ghostPos &&
        draggingEntry &&
        createPortal(
          <div
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: ghostPos.x - dragOffset.x,
              top: ghostPos.y - dragOffset.y,
              width: dragWidth,
              pointerEvents: 'none',
              zIndex: 9999,
            }}
            className="flex items-start gap-1.5 rounded-md border border-accent bg-paper-raised px-2 py-1.5 shadow-xl"
          >
            <span className="mr-1 shrink-0 self-center text-ink-fainter">
              <IconGripVertical size={14} />
            </span>
            <span className="mt-0.5 shrink-0 text-ink-soft">
              <IconPencil size={13} />
            </span>
            <div className="min-w-0 flex-1">
              {draggingEntry.role &&
                (draggingEntry.kind === 'piece' || draggingEntry.customCountsAsMusic) && (
                  <div className="truncate text-[0.65rem] font-medium tracking-wide text-ink-soft uppercase [font-variant:small-caps]">
                    {draggingEntry.role}
                  </div>
                )}
              <div
                className={`truncate ${
                  draggingEntry.kind === 'piece'
                    ? 'font-display text-sm font-medium text-ink'
                    : 'font-sans text-sm font-normal text-ink-soft italic'
                }`}
              >
                {draggingEntry.kind === 'piece'
                  ? draggingEntry.piece?.title
                  : draggingEntry.customName}
              </div>
              {draggingEntry.kind === 'piece' && (
                <div className="truncate text-xs text-ink-soft">
                  <MetaLine
                    parts={[
                      personCreditPart(
                        draggingEntry.piece?.composer.map((t) => t.name) ?? [],
                        draggingEntry.piece?.arranger.map((t) => t.name) ?? [],
                      ),
                      pieceKeysLabel(draggingEntry.piece) || null,
                    ]}
                  />
                </div>
              )}
              {draggingEntry.description && (
                <div className="line-clamp-2 text-xs text-ink-soft italic">
                  <MarkdownText>{draggingEntry.description}</MarkdownText>
                </div>
              )}
            </div>
            {(draggingEntry.kind === 'piece'
              ? draggingEntry.piece?.duration
              : draggingEntry.customDurationSeconds) != null && (
              <TimeText
                className="mt-0.5 shrink-0 text-xs text-ink-soft"
                text={formatDuration(
                  (draggingEntry.kind === 'piece'
                    ? draggingEntry.piece?.duration
                    : draggingEntry.customDurationSeconds)!,
                )}
              />
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
