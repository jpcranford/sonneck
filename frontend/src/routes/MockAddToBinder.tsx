import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { IconPlus, IconSearch, IconX } from '@tabler/icons-react'
import { CheckboxMark } from '../components/Checkbox'
import { MODAL_TRANSITION_MS } from '../components/Modal'
import { useShortcutBlocker } from '../lib/shortcuts'
import { BinderIcon, SmartBinderIcon } from './MockBinderIcons'
import { EditBinderWindow } from './BinderDetailsMockup'
import { binderPieces, type BinderStanding, type MockBinder, type MockBook } from './mockBinders'
import { plural } from '../lib/localeFormat'

// Add to Binder (first binders artifact, §8): like Add to Setlist, but every
// row is a checkbox, since a piece can be in any number of binders and
// binders have no order. A "Find a binder" field narrows the list in place;
// "New Binder…" at the foot makes a manual binder holding this piece. A smart
// binder whose saved search finds the piece shows ticked, "Found by its
// search"; unticking it hides the piece there ("Hidden from this binder"), ticking it
// again shows it.
export function AddToBinderPicker({
  binders,
  standings,
  onToggle,
  onClose,
  pieceId,
}: {
  // In the sidebar's order (pins, then last opened).
  binders: MockBinder[]
  standings: Record<string, BinderStanding>
  onToggle: (key: string) => void
  onClose: () => void
  // The shared fixture's id for this piece, so New Binder starts with it.
  pieceId: number
}) {
  useShortcutBlocker(true)
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState<number | null>(null)
  // New Binder… swaps the popover for the New Binder window (manual), its
  // name taken from the search, and stays mounted while it closes.
  const [creating, setCreating] = useState<'no' | 'open' | 'closing'>('no')
  const q = query.trim().toLowerCase()
  const shown = binders.filter((b) => !q || b.name.toLowerCase().includes(q))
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

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlighted((h) => (h === null ? 0 : (h + 1) % rows))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlighted((h) => (h === null ? rows - 1 : (h - 1 + rows) % rows))
    } else if (event.key === 'Enter' && highlighted !== null) {
      event.preventDefault()
      if (highlighted < shown.length) onToggle(shown[highlighted].key)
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
      <EditBinderWindow
        open={creating === 'open'}
        binder={null}
        newKind="manual"
        initialName={query.trim()}
        initialAdded={[pieceId]}
        onClose={() => {
          setCreating('closing')
          setTimeout(onClose, MODAL_TRANSITION_MS)
        }}
      />
    )
  }

  return (
    <div
      ref={ref}
      className="absolute top-full left-1/2 z-20 mt-1 w-72 -translate-x-1/2 overflow-hidden rounded-md border border-border bg-paper-raised py-2 text-left shadow-lg"
    >
      <div className="mb-2 flex items-center justify-between px-3">
        <span className="text-xs font-medium text-ink-soft">Add to binder</span>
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
          const s = standings[b.key] ?? 'none'
          const Icon = b.smart ? SmartBinderIcon : BinderIcon
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => onToggle(b.key)}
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
                {s === 'hidden' && (
                  <span className="text-xs text-ink-muted">Hidden from this binder</span>
                )}
                {s === 'viaBook' && (
                  <span className="text-xs text-ink-soft">Added via its book</span>
                )}
              </span>
              {/* The kind, faint at the row's end (6A of
                  https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD), so the box sits
                  right beside the name as in Add to Setlist. */}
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
    </div>
  )
}

// Add to Binder on a book (3A of https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD):
// Book Details' toolbar and the Books library's card menu. A box is ticked
// only when the book itself is in that binder, so the box always means the
// book; a binder holding some of its pieces another way says how many, and
// stays unticked. Ticking adds the whole book, live: every piece in it, now
// and later. New Binder… makes a manual binder holding the book.
export function AddBookToBinderPicker({
  book,
  binders,
  bookIn,
  onToggle,
  onClose,
  align = 'right',
}: {
  book: MockBook
  // In the sidebar's order (pins, then last opened).
  binders: MockBinder[]
  // Keys of the binders the book itself is added to.
  bookIn: string[]
  onToggle: (key: string) => void
  onClose: () => void
  // Which edge of its trigger the popover lines up with.
  align?: 'right' | 'left'
}) {
  useShortcutBlocker(true)
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState<number | null>(null)
  const [creating, setCreating] = useState<'no' | 'open' | 'closing'>('no')
  const q = query.trim().toLowerCase()
  const shown = binders.filter((b) => !q || b.name.toLowerCase().includes(q))
  const rows = shown.length + 1
  // How many of the book's pieces a binder holds without the book itself.
  const someIn = (b: MockBinder) =>
    binderPieces(b).filter((p) => book.pieceIds.includes(p.id)).length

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

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlighted((h) => (h === null ? 0 : (h + 1) % rows))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlighted((h) => (h === null ? rows - 1 : (h - 1 + rows) % rows))
    } else if (event.key === 'Enter' && highlighted !== null) {
      event.preventDefault()
      if (highlighted < shown.length) onToggle(shown[highlighted].key)
      else setCreating('open')
    } else if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      event.nativeEvent.stopImmediatePropagation()
      setQuery('')
      setHighlighted(null)
    }
  }

  if (creating !== 'no') {
    return (
      <EditBinderWindow
        open={creating === 'open'}
        binder={null}
        newKind="manual"
        initialName={query.trim()}
        initialBooks={[book]}
        onClose={() => {
          setCreating('closing')
          setTimeout(onClose, MODAL_TRANSITION_MS)
        }}
      />
    )
  }

  return (
    <div
      ref={ref}
      className={`absolute top-full z-20 mt-1 w-72 overflow-hidden rounded-md border border-border bg-paper-raised py-2 text-left shadow-lg ${
        align === 'right' ? 'right-0' : 'left-0'
      }`}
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
          const added = bookIn.includes(b.key)
          const some = added ? 0 : someIn(b)
          const Icon = b.smart ? SmartBinderIcon : BinderIcon
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => onToggle(b.key)}
              className={`flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-sm text-ink ${
                highlighted === i ? 'bg-paper-hover' : 'hover:bg-paper-hover'
              }`}
            >
              <CheckboxMark checked={added} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{b.name}</span>
                {some > 0 && (
                  <span className="text-xs text-ink-soft">
                    {plural(some, {
                      one: '1 of its pieces is in',
                      other: `${some} of its pieces are in`,
                    })}
                  </span>
                )}
              </span>
              {/* The kind, faint at the row's end (6A of
                  https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD), so the box sits
                  right beside the name as in Add to Setlist. */}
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
    </div>
  )
}
