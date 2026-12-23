import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IconCalendarPlus, IconPlus, IconSearch, IconX } from '@tabler/icons-react'
import {
  addSetlistEntry,
  listPieceSetlistMemberships,
  listSetlists,
  removeSetlistEntry,
} from '../api/setlists'
import { ApiError } from '../api/client'
import type { Setlist } from '../api/types'
import { formatDateOnly } from '../lib/dateOnly'
import { pickerOpeningList } from '../lib/setlistPickerList'
import { CheckboxMark } from './Checkbox'
import { EditSetlistModal } from './EditSetlistModal'
import { MODAL_TRANSITION_MS } from './Modal'
import { showAlert } from '../lib/dialogs'
import { useAnchoredPanel } from '../hooks/useAnchorRect'
import { useShortcutBlocker } from '../lib/shortcuts'

// Real port of AddToSetlistMockup.tsx's own exported AddToSetlistPicker
// (Setlists design pass, Phase 5 mockup approved; this is Phase 14's real
// build) — the one shared "which setlist?" popover, used from both the
// Library grid/list card context menu (PieceContextMenu.tsx) and Piece
// Details' own toolbar button (PiecePage.tsx). Unlike the mockup (fully
// controlled — allSetlists/setlistIds/onToggle all passed in), this owns
// its own data fetching and mutations, since both real call sites need the
// exact same two queries and would otherwise duplicate them.
//
// Portaled to document.body, not a plain `absolute top-full right-0` child
// of a `relative` wrapper (the mockup's own approach) — found necessary by
// live-testing against the real app: AppShell.tsx's scroll container
// carries `overflow-x-hidden`, which clips ANY `position: absolute`/
// `fixed` descendant that overflows past it regardless of z-index (the
// standing CLAUDE.md gotcha), and a first-column grid card sits close
// enough to that container's own left edge for this popup's fixed 256px
// width to trigger it in practice, not just in a contrived narrow-grid
// test. Same fix TagComboBox.tsx's own dropdown already uses: a portal,
// placed by hooks/useAnchorRect's useAnchoredPanel — centered under its
// button and edge-aware (it slides back inside the screen, 8px from either
// side, when centering would run it off one; on a phone the button sits
// near the left edge).

// "Nov 1" — short month + day, no year, same as the mockup's own
// formatShortDate: this popover only ever shows a setlist's own upcoming
// gig date, never one far enough out that the year would be ambiguous.
function formatShortDate(gigDate: string): string {
  return formatDateOnly(gigDate, { month: 'short', day: 'numeric' })
}

function SetlistToggleRow({
  name,
  date,
  checked,
  pending,
  highlighted,
  onToggle,
  onMouseDown,
}: {
  name: string
  date?: string
  checked: boolean
  pending?: boolean
  highlighted?: boolean
  onToggle: () => void
  onMouseDown?: (event: ReactMouseEvent) => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      onMouseDown={onMouseDown}
      disabled={pending}
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-ink disabled:opacity-60 ${
        highlighted ? 'bg-paper-hover' : 'hover:bg-paper-hover'
      }`}
    >
      <CheckboxMark checked={checked} />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {date && <span className="shrink-0 text-xs text-ink-soft/60">{date}</span>}
    </button>
  )
}

export function AddToSetlistPicker({
  pieceId,
  anchorRef,
  onClose,
}: {
  pieceId: number
  /** The trigger button (or its wrapper) this popover visually anchors
   * under — a live-tracked getBoundingClientRect, not CSS positioning,
   * since this renders through a portal (see this file's own top comment). */
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
}) {
  // Page shortcuts pause while this is open (lib/shortcuts.ts).
  useShortcutBlocker(true)
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  // "New Setlist…" swaps the popover for the real New Setlist modal (the
  // same EditSetlistModal the Setlists Library uses), then adds this piece
  // to whatever it creates. The picker stays mounted until the modal has
  // finished closing ('closing'), since its caller unmounts it on onClose.
  const [creating, setCreating] = useState<'no' | 'open' | 'closing'>('no')
  const queryClient = useQueryClient()

  const position = useAnchoredPanel(anchorRef, true, 'below-center', {
    panelWidth: 256,
    // Opens above its button when there's no room below.
    flipHeight: 360,
  })

  const { data: allSetlists = [], isSuccess: setlistsLoaded } = useQuery({
    queryKey: ['setlists'],
    queryFn: listSetlists,
  })
  const { data: memberships = [], isSuccess: membershipsLoaded } = useQuery({
    queryKey: ['setlist-memberships'],
    queryFn: listPieceSetlistMemberships,
  })
  const myMemberships = useMemo(
    () => memberships.filter((m) => m.pieceId === pieceId),
    [memberships, pieceId],
  )
  const checkedIds = useMemo(() => new Set(myMemberships.map((m) => m.setlistId)), [myMemberships])

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ['setlist-memberships'] })
    queryClient.invalidateQueries({ queryKey: ['setlists'] })
  }
  const addMutation = useMutation({
    mutationFn: (setlistId: number) => addSetlistEntry(setlistId, { pieceId }),
    onSuccess: invalidate,
    onError: (error) => {
      showAlert(
        error instanceof ApiError ? error.message : 'Could not add this piece to the setlist.',
      )
    },
  })
  const removeMutation = useMutation({
    mutationFn: ({ setlistId, entryId }: { setlistId: number; entryId: number }) =>
      removeSetlistEntry(setlistId, entryId),
    onSuccess: invalidate,
    onError: (error) => {
      showAlert(
        error instanceof ApiError ? error.message : 'Could not remove this piece from the setlist.',
      )
    },
  })
  const pending = addMutation.isPending || removeMutation.isPending

  function toggle(setlist: Setlist) {
    if (checkedIds.has(setlist.id)) {
      const membership = myMemberships.find((m) => m.setlistId === setlist.id)
      if (membership) removeMutation.mutate({ setlistId: setlist.id, entryId: membership.entryId })
    } else {
      addMutation.mutate(setlist.id)
    }
  }

  // The piece's own live sets (the ones that turn its button green), then
  // upcoming ones up to 5 (lib/setlistPickerList.ts). Worked out once, when
  // both lists have loaded, and kept while the picker is open, so a set
  // unticked here keeps its row rather than jumping out of the list.
  const [frozenIds, setFrozenIds] = useState<number[] | null>(null)
  if (frozenIds === null && setlistsLoaded && membershipsLoaded) {
    setFrozenIds(
      pickerOpeningList(allSetlists, checkedIds, (s) => s.effectiveArchived).map((s) => s.id),
    )
  }
  const quickList = useMemo(
    () =>
      (frozenIds ?? []).flatMap((id) => {
        const set = allSetlists.find((s) => s.id === id)
        return set ? [set] : []
      }),
    [allSetlists, frozenIds],
  )
  const quickListIds = useMemo(() => new Set(frozenIds), [frozenIds])

  // The search universe is deliberately "everything not already shown in
  // the quick list below" — that's what makes it a search for *unlisted*
  // setlists, not just a second way to reach the same handful.
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    return allSetlists.filter(
      (s) => !quickListIds.has(s.id) && (q === '' || s.name.toLowerCase().includes(q)),
    )
  }, [allSetlists, quickListIds, query])

  // +1 slot for the always-pinned "New Setlist…" row at the end.
  const navigableCount = searchResults.length + 1

  function startCreating() {
    setSearchOpen(false)
    setCreating('open')
  }
  function finishCreating() {
    setCreating('closing')
    setTimeout(onClose, MODAL_TRANSITION_MS)
  }

  useEffect(() => {
    // The modal handles its own dismissal while it's open.
    if (creating !== 'no') return
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose, creating])

  function onInputKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      if (searchOpen) {
        event.preventDefault()
        event.stopPropagation()
        setSearchOpen(false)
      }
      return
    }
    if (!searchOpen) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlighted((h) => (h + 1) % navigableCount)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlighted((h) => (h - 1 + navigableCount) % navigableCount)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (highlighted < searchResults.length) toggle(searchResults[highlighted])
      else startCreating()
    }
  }

  // Prevents the input's onBlur from firing (and closing the dropdown)
  // before a click on one of its own rows registers — the standard
  // mousedown-preventDefault fix for this exact combobox race.
  function keepInputFocused(event: ReactMouseEvent) {
    event.preventDefault()
  }

  if (creating !== 'no') {
    return (
      <EditSetlistModal
        open={creating === 'open'}
        onClose={finishCreating}
        mode="create"
        initialName={query.trim()}
        onCreated={(created) => addMutation.mutate(created.id)}
      />
    )
  }

  if (!position) return null

  return createPortal(
    <div
      ref={ref}
      style={position}
      className="z-20 w-64 overflow-hidden rounded-md border border-border bg-paper-raised py-2 text-left shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between px-3">
        <span className="text-xs font-medium text-ink-soft">Add to Setlist</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="cursor-pointer text-ink-soft hover:text-ink"
        >
          <IconX size={13} />
        </button>
      </div>

      <div className="relative px-3">
        <div className="relative">
          <IconSearch
            size={13}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-soft/60"
          />
          <input
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setSearchOpen(true)
              setHighlighted(0)
            }}
            onFocus={() => {
              setSearchOpen(true)
              setHighlighted(0)
            }}
            onBlur={() => setSearchOpen(false)}
            onKeyDown={onInputKeyDown}
            placeholder="Search setlists…"
            aria-label="Search setlists"
            className="w-full rounded-md border border-border bg-paper py-1.5 pr-2.5 pl-7 text-sm text-ink placeholder:text-ink-soft/60 focus:border-accent focus:outline-none"
          />
        </div>

        {searchOpen && (
          <div className="absolute top-full right-0 left-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-paper-raised py-1 shadow-lg">
            {searchResults.length === 0 && query.trim() !== '' && (
              <p className="px-3 py-1.5 text-xs text-ink-soft/60 italic">No matches</p>
            )}
            {searchResults.map((setlist, i) => (
              <SetlistToggleRow
                key={setlist.id}
                name={setlist.name}
                checked={checkedIds.has(setlist.id)}
                pending={pending}
                highlighted={highlighted === i}
                onMouseDown={keepInputFocused}
                onToggle={() => toggle(setlist)}
              />
            ))}
            <button
              type="button"
              onMouseDown={keepInputFocused}
              onClick={startCreating}
              className={`flex w-full cursor-pointer items-center gap-2 border-t border-border px-3 py-1.5 text-left text-sm text-ink-soft hover:bg-paper-hover hover:text-ink ${
                highlighted === searchResults.length ? 'bg-paper-hover text-ink' : ''
              }`}
            >
              <IconCalendarPlus size={14} />
              New setlist…
            </button>
          </div>
        )}
      </div>

      <div className="mt-2 border-t border-border pt-1">
        {frozenIds === null ? null : quickList.length === 0 ? (
          <p className="px-3 py-3 text-center text-sm text-ink-soft/60 italic">No upcoming sets</p>
        ) : (
          quickList.map((setlist) => (
            <SetlistToggleRow
              key={setlist.id}
              name={setlist.name}
              date={setlist.gigDate ? formatShortDate(setlist.gigDate) : undefined}
              checked={checkedIds.has(setlist.id)}
              pending={pending}
              onToggle={() => toggle(setlist)}
            />
          ))
        )}
      </div>
      {/* Always at the foot, as in Add to Binder, so a new setlist doesn't
          wait on opening the search. */}
      <button
        type="button"
        onClick={startCreating}
        className="mt-1 flex w-full cursor-pointer items-center gap-2 border-t border-border px-3 py-1.5 text-left text-sm text-ink-soft hover:bg-paper-hover hover:text-ink"
      >
        <IconPlus size={14} />
        {query.trim() ? `New setlist “${query.trim()}”…` : 'New setlist…'}
      </button>
    </div>,
    document.body,
  )
}
