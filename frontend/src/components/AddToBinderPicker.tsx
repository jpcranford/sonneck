import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { IconPlus, IconSearch, IconX } from '@tabler/icons-react'
import {
  bindersInSidebarOrder,
  getBinderStandings,
  listBinders,
  setBinderPieceState,
  type Binder,
  type BinderPieceSummary,
  type BinderStanding,
} from '../api/binders'
import { ApiError } from '../api/client'
import { useAnchoredPanel } from '../hooks/useAnchorRect'
import { showAlert } from '../lib/dialogs'
import { refreshAfterBinderChange, toggledPieceState } from '../lib/binderPieceState'
import { useShortcutBlocker } from '../lib/shortcuts'
import { BinderIcon, SmartBinderIcon } from './BinderIcons'
import { CheckboxMark } from './Checkbox'
import { EditBinderModal } from './EditBinderModal'
import { MODAL_TRANSITION_MS } from './Modal'

// Add to Binder (ported from /mockup/add-to-setlist's MockAddToBinder): like
// Add to Setlist, but every row is a checkbox, since a piece can be in any
// number of binders and binders have no order. "Find a binder" narrows the
// list in place; "New Binder…" at the foot makes a manual binder holding this
// piece. A smart binder whose search finds the piece shows ticked, "Found by
// its search"; unticking hides the piece there ("Hidden from this binder"), ticking it
// again shows it. Used from the piece menu and Piece Details' toolbar, both
// hidden without `create`. Portaled and anchored like AddToSetlistPicker.

const PANEL_WIDTH = 288

export function AddToBinderPicker({
  piece,
  anchorRef,
  onClose,
}: {
  /** The piece, named for New Binder's Individually added row. */
  piece: BinderPieceSummary
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
}) {
  useShortcutBlocker(true)
  const queryClient = useQueryClient()
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState<number | null>(null)
  const [pending, setPending] = useState<number | null>(null)
  // New Binder… swaps the popover for the New Binder window (manual), its
  // name taken from the search, and stays mounted while it closes, since
  // its callers unmount it on onClose.
  const [creating, setCreating] = useState<'no' | 'open' | 'closing'>('no')
  const position = useAnchoredPanel(anchorRef, creating === 'no', 'below-center', {
    panelWidth: PANEL_WIDTH,
    // Opens above its row when there's no room below (a row near the
    // bottom of the window).
    flipHeight: 380,
  })

  const { data: binders = [] } = useQuery({ queryKey: ['binders'], queryFn: () => listBinders() })
  const { data: standings = [] } = useQuery({
    queryKey: ['binder-standings', piece.id],
    queryFn: () => getBinderStandings(piece.id),
  })
  const standingOf = (b: Binder): BinderStanding =>
    standings.find((s) => s.binderId === b.id) ?? {
      binderId: b.id,
      standing: 'none',
      matches: false,
      viaBook: false,
    }

  const q = query.trim().toLowerCase()
  const shown = bindersInSidebarOrder(binders).filter((b) => !q || b.name.toLowerCase().includes(q))
  const rows = shown.length + 1

  useEffect(() => {
    if (creating !== 'no') return
    function onDown(event: PointerEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose, creating])

  async function toggle(b: Binder) {
    if (pending !== null) return
    const s = standingOf(b)
    const next = toggledPieceState(s)
    // Shown at once; the server's answer follows.
    const shownStanding: BinderStanding['standing'] =
      next === 'added'
        ? 'added'
        : next === 'hidden'
          ? 'hidden'
          : s.matches
            ? 'matched'
            : s.viaBook
              ? 'viaBook'
              : 'none'
    queryClient.setQueryData<BinderStanding[]>(['binder-standings', piece.id], (old = []) => [
      ...old.filter((x) => x.binderId !== b.id),
      { ...s, standing: shownStanding },
    ])
    setPending(b.id)
    try {
      await setBinderPieceState(b.id, piece.id, next)
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : "Couldn't change the binder.")
    } finally {
      setPending(null)
      refreshAfterBinderChange(queryClient)
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlighted((h) => (h === null ? 0 : (h + 1) % rows))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlighted((h) => (h === null ? rows - 1 : (h - 1 + rows) % rows))
    } else if (event.key === 'Enter' && highlighted !== null) {
      event.preventDefault()
      if (highlighted < shown.length) void toggle(shown[highlighted])
      else setCreating('open')
    } else if (event.key === 'Escape' && query) {
      // The first Escape clears the search; the next closes the picker.
      event.preventDefault()
      event.stopPropagation()
      event.nativeEvent.stopImmediatePropagation()
      setQuery('')
      setHighlighted(null)
    }
  }

  if (creating !== 'no') {
    return (
      <EditBinderModal
        open={creating === 'open'}
        binder={null}
        newKind="manual"
        initialName={query.trim()}
        initialAdded={[piece]}
        onSaved={() => refreshAfterBinderChange(queryClient)}
        onClose={() => {
          setCreating('closing')
          setTimeout(onClose, MODAL_TRANSITION_MS)
        }}
      />
    )
  }

  if (!position) return null

  return createPortal(
    <div
      ref={ref}
      style={position}
      className="z-20 w-72 overflow-hidden rounded-md border border-border bg-paper-raised py-2 text-left shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between px-3">
        <span className="text-xs font-medium text-ink-soft">Add to Binder</span>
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
        <IconSearch
          size={13}
          className="pointer-events-none absolute top-1/2 left-5.5 -translate-y-1/2 text-ink-soft/60"
        />
        <input
          type="text"
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setHighlighted(null)
          }}
          onKeyDown={onKeyDown}
          placeholder="Find a binder"
          aria-label="Find a binder"
          className="w-full rounded-md border border-border bg-paper py-1.5 pr-2.5 pl-7 text-sm text-ink placeholder:text-ink-soft/60 focus:border-accent focus:outline-none"
        />
      </div>
      <div className="mt-2 max-h-64 overflow-y-auto border-t border-border pt-1">
        {shown.length === 0 && (
          <p className="px-3 py-1.5 text-xs text-ink-soft/60 italic">
            {binders.length === 0 ? 'No binders yet' : 'No matches'}
          </p>
        )}
        {shown.map((b, i) => {
          const s = standingOf(b).standing
          const Icon = b.savedQuery !== null ? SmartBinderIcon : BinderIcon
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => void toggle(b)}
              className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-sm text-ink ${
                highlighted === i ? 'bg-paper-hover' : 'hover:bg-paper-hover'
              }`}
            >
              <CheckboxMark checked={s === 'added' || s === 'matched'} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{b.name}</span>
                {s === 'matched' && (
                  <span className="text-xs text-ink-soft">Found by its search</span>
                )}
                {/* In through a book the binder holds: an empty box (4C of
                    https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD); a
                    click adds it individually, and the line goes. */}
                {s === 'viaBook' && (
                  <span className="text-xs text-ink-soft">Added via its book</span>
                )}
                {s === 'hidden' && (
                  <span className="text-xs text-ink-muted">Hidden from this binder</span>
                )}
              </span>
              {/* The kind, faint at the row's end (6A), so the box sits right
                  beside the name, as in Add to Setlist. */}
              <Icon size={15} className="shrink-0 text-ink-faint" />
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => setCreating('open')}
        className={`flex w-full cursor-pointer items-center gap-2 border-t border-border px-3 py-1.5 text-left text-sm text-ink-soft hover:bg-paper-hover hover:text-ink ${
          highlighted === shown.length ? 'bg-paper-hover text-ink' : ''
        }`}
      >
        <IconPlus size={14} />
        {q ? `New binder “${query.trim()}”…` : 'New binder…'}
      </button>
    </div>,
    document.body,
  )
}
