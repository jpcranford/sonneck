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
  getBookBinderStandings,
  listBinders,
  setBinderBook,
  type Binder,
  type BinderBookSummary,
  type BookBinderStanding,
} from '../api/binders'
import { ApiError } from '../api/client'
import { useAnchoredPanel } from '../hooks/useAnchorRect'
import { refreshAfterBinderChange } from '../lib/binderPieceState'
import { showAlert } from '../lib/dialogs'
import { useShortcutBlocker } from '../lib/shortcuts'
import { BinderIcon, SmartBinderIcon } from './BinderIcons'
import { CheckboxMark } from './Checkbox'
import { EditBinderModal } from './EditBinderModal'
import { MODAL_TRANSITION_MS } from './Modal'
import { plural } from '../lib/localeFormat'

// Add to Binder on a book (3A of https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD;
// ported from the mockups' AddBookToBinderPicker): Book Details' toolbar and
// the Books library's card menu, both hidden without `create`. A box is
// ticked only when the book itself is in that binder, so the box always
// means the book; a binder holding some of its pieces another way says how
// many and stays unticked. Ticking adds the whole book, live: every piece in
// it, now and later. New Binder… makes a manual binder holding the book.
// Portaled and anchored like AddToBinderPicker.

const PANEL_WIDTH = 288

export function AddBookToBinderPicker({
  book,
  anchorRef,
  onClose,
}: {
  /** The book, named for New Binder's Individually added row. */
  book: BinderBookSummary
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
}) {
  useShortcutBlocker(true)
  const queryClient = useQueryClient()
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState<number | null>(null)
  const [pending, setPending] = useState<number | null>(null)
  const [creating, setCreating] = useState<'no' | 'open' | 'closing'>('no')
  const position = useAnchoredPanel(anchorRef, creating === 'no', 'below-center', {
    panelWidth: PANEL_WIDTH,
    // Opens above its trigger when there's no room below.
    flipHeight: 380,
  })

  const { data: binders = [] } = useQuery({ queryKey: ['binders'], queryFn: () => listBinders() })
  const standingsKey = ['book-binder-standings', book.id]
  const { data: standings = [] } = useQuery({
    queryKey: standingsKey,
    queryFn: () => getBookBinderStandings(book.id),
  })
  const standingOf = (b: Binder): BookBinderStanding =>
    standings.find((s) => s.binderId === b.id) ?? { binderId: b.id, added: false, piecesIn: 0 }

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
    const added = !standingOf(b).added
    // Shown at once; the server's answer follows.
    queryClient.setQueryData<BookBinderStanding[]>(standingsKey, (old = []) => [
      ...old.filter((x) => x.binderId !== b.id),
      { ...standingOf(b), added },
    ])
    setPending(b.id)
    try {
      await setBinderBook(b.id, book.id, added)
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : 'Couldn’t change the binder.')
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
        initialBooks={[book]}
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
        <span className="text-xs font-medium text-ink-soft">Add book to binder</span>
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
          className="pointer-events-none absolute top-1/2 left-5.5 -translate-y-1/2 text-ink-faint"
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
          className="w-full rounded-md border border-border bg-paper py-1.5 pr-2.5 pl-7 text-sm text-ink focus:border-accent focus:outline-none"
        />
      </div>
      <div className="mt-2 max-h-64 overflow-y-auto border-t border-border pt-1">
        {shown.length === 0 && (
          <p className="px-3 py-1.5 text-xs text-ink-faint italic">
            {binders.length === 0 ? 'No binders yet' : 'No matches'}
          </p>
        )}
        {shown.map((b, i) => {
          const st = standingOf(b)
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
              <CheckboxMark checked={st.added} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{b.name}</span>
                {!st.added && st.piecesIn > 0 && (
                  <span className="text-xs text-ink-soft">
                    {plural(st.piecesIn, {
                      one: '1 of its pieces is in',
                      other: `${st.piecesIn} of its pieces are in`,
                    })}
                  </span>
                )}
              </span>
              {/* The kind, faint at the row's end (6A). */}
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
