import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  IconArrowBackUp,
  IconArrowLeft,
  IconArrowsExchange,
  IconCalendarPlus,
  IconCircleMinus,
  IconDots,
  IconEditFilled,
  IconEyeOff,
  IconFilter,
  IconHeart,
  IconHeartOff,
  IconPinned,
  IconPinnedFilled,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import { useMockupTitle } from '../lib/useMockupTitle'
import { CONTENT_MAX_W } from '../lib/layout'
import { Modal } from '../components/Modal'
import { useDismiss } from '../hooks/useDismiss'
import { confirmAction } from '../lib/dialogs'
import { PHONE_BUTTON, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'
import { filterChipClass, filterChipRemoveClass } from '../lib/filterChips'
import { FilterFacets, MockLibraryView } from './PieceLibrarySample'
import {
  EMPTY_FILTERS,
  clearFilter,
  filterChipEntries,
  mockFilterTone,
  type FilterState,
} from './mockLibraryFilters'
import { PIECES } from './mockLibraryPieces'
import { BinderIcon, SmartBinderIcon, BinderPlusIcon } from './MockBinderIcons'
import {
  BINDERS,
  MOCK_BOOKS,
  addedText,
  bookByKey,
  bookPieceIds,
  bookPiecesText,
  usePinnedBinders,
  binderPieces,
  smartMatches,
  type BinderSort,
  type MockBinder,
  type MockBook,
  type SavedQuery,
} from './mockBinders'

// Binder Details, frame A of https://claude.ai/artifact/HNUhbYS7pg4W8MAmfvvrGR:
// a library view (the Piece Library mockup's own toolbar, chips, cards and
// Filter Drawer, through its MockLibraryView) with the binder's title,
// summary line and actions opening the scrolling area above the cards.

// The saved search as read-only chips (no ×): the binder itself, not filters
// to remove (Your Tags in the green of your own data, as their filter chips are).
function SavedChips({ q }: { q: SavedQuery }) {
  // Solid outlines: having no × is what says they're read-only.
  const chip = 'rounded-full border px-3 py-1 text-xs font-medium'
  return (
    <>
      {q.search.trim() && (
        <span className={`${chip} ${filterChipClass('catalog', false)}`}>“{q.search.trim()}”</span>
      )}
      {filterChipEntries(q.filters).map((e) => {
        const excluded = e.state === 'exclude'
        return (
          <span
            key={e.field + (e.value ?? '')}
            className={`${chip} ${filterChipClass(mockFilterTone(e.field), excluded)}`}
          >
            {excluded ? `Not ${e.label}` : e.label}
          </span>
        )
      })}
    </>
  )
}

function BinderHeader({ binder, count }: { binder: MockBinder; count: number }) {
  const q = binder.smart
  const Icon = q ? SmartBinderIcon : BinderIcon
  const countText = `${count} ${count === 1 ? 'piece' : 'pieces'}`
  return (
    // Layout E of https://claude.ai/artifact/HNUhbYS7pg4W8MAmfvvrGR: no card.
    // Like Setlist Details, the title sits on the page itself, with the
    // summary under it (led by the binder's kind), then the search, Filters,
    // Sort and grid/list row with a rule under it, as the Piece Library's
    // toolbar has; the actions are in the details toolbar above.
    <div className="flex flex-col gap-1.5 pt-1 pb-2">
      <h1 className="min-w-0 font-display text-3xl font-medium break-words text-ink">
        {binder.name}
      </h1>
      {/* S2 of https://claude.ai/artifact/RFV1bwvJwPRWLJfPbBYt1x: the count, then
          the saved search as read-only chips (no ×, no Show), then how many
          are individually added (books counted apart from pieces, in plain
          text) or hidden. A manual binder shows only its count. */}
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-sm text-ink-soft">
        {/* The kind leads the line (A of
            https://claude.ai/artifact/5JNNjZxnu2sfXJDJXDtTV8): its icon and
            name, then what's in it. */}
        <span className="flex items-center gap-1.5">
          <Icon size={15} className="shrink-0" />
          {q ? 'Smart binder' : 'Manual binder'}
        </span>
        <span aria-hidden="true">•</span>
        <span>{countText}</span>
        {q && (
          <>
            <span aria-hidden="true">•</span>
            <SavedChips q={q} />
            {[
              addedText(binder.books?.length ?? 0, binder.added.length),
              binder.hidden.length > 0 && `${binder.hidden.length} hidden`,
            ]
              .filter(Boolean)
              .map((t) => (
                <span key={String(t)} className="text-xs">
                  • {t}
                </span>
              ))}
          </>
        )}
      </div>
    </div>
  )
}

// A small page placeholder for the add field's results (the fixture has no
// real thumbnails), drawn like the library mockup's staff lines.
function MiniPage() {
  return (
    <span
      aria-hidden="true"
      className="score-page h-[25px] w-[34px] shrink-0 rounded-[3px] border border-border bg-white"
      style={{
        backgroundImage:
          'repeating-linear-gradient(180deg, transparent 0 3px, #b9b2a8 3px 4px, transparent 4px 5px)',
        backgroundSize: '78% 100%',
        backgroundPosition: '50% 0',
        backgroundRepeat: 'no-repeat',
      }}
    />
  )
}

// A book's tiny cover in Edit Binder's rows and results (1A of
// https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD): its first page, upright,
// as the Books library shows a book with no cover image of its own.
function MiniCover() {
  return (
    <span
      aria-hidden="true"
      className="score-page h-[20px] w-[15px] shrink-0 rounded-[2px] border border-border bg-white"
      style={{
        backgroundImage:
          'repeating-linear-gradient(180deg, transparent 0 3px, #b9b2a8 3px 4px, transparent 4px 5px)',
        backgroundSize: '70% 100%',
        backgroundPosition: '50% 2px',
        backgroundRepeat: 'no-repeat',
      }}
    />
  )
}

// Search the library for a piece to add by hand (suggestion F of
// https://claude.ai/artifact/ThNwV3vRmY819TddgEr6rp): each result shows its
// first page and where it stands, hidden here (adding shows it again) or
// already in another binder. The list sits under the field, inside the
// window, so its edges never clip it; arrow keys move through it, Enter adds
// and keeps the field ready for the next, Escape clears the search first.
function AddPieceField({
  exclude,
  hidden,
  viaBook,
  excludeBooks,
  otherBinders,
  onAdd,
  onAddBook,
}: {
  exclude: number[]
  hidden: number[]
  /** Pieces already in through an added book: offered, and marked so. */
  viaBook: number[]
  excludeBooks: string[]
  otherBinders: MockBinder[]
  onAdd: (id: number) => void
  onAddBook: (key: string) => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputId = useId()
  const listId = useId()
  const q = query.trim().toLowerCase()
  // Books on top (2A of https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD):
  // up to two matching books, then pieces, in one list.
  type Result = { kind: 'book'; key: string } | { kind: 'piece'; id: number }
  const results: Result[] = q
    ? [
        ...MOCK_BOOKS.filter(
          (b) => !excludeBooks.includes(b.key) && b.title.toLowerCase().includes(q),
        )
          .slice(0, 2)
          .map((b): Result => ({ kind: 'book', key: b.key })),
        ...PIECES.filter(
          (p) =>
            !exclude.includes(p.id) &&
            (p.title.toLowerCase().includes(q) || p.composer.toLowerCase().includes(q)),
        )
          .slice(0, 6)
          .map((p): Result => ({ kind: 'piece', id: p.id })),
      ]
    : []
  const selected = Math.min(active, results.length - 1)
  function pick(r: Result) {
    if (r.kind === 'book') onAddBook(r.key)
    else onAdd(r.id)
    setQuery('')
    setActive(0)
  }
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
      return
    }
    if (results.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((selected + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((selected - 1 + results.length) % results.length)
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      pick(results[selected])
    }
  }
  function standing(id: number): { text: string; green: boolean } | null {
    if (hidden.includes(id)) return { text: 'Hidden: Show again', green: true }
    if (viaBook.includes(id)) return { text: 'Added via its book', green: false }
    const other = otherBinders.find((b) => binderPieces(b).some((p) => p.id === id))
    return other ? { text: `In ${other.name}`, green: false } : null
  }
  return (
    <div className="flex flex-col gap-1 pt-1">
      <label htmlFor={inputId} className="sr-only">
        Add a piece
      </label>
      <div className="relative">
        <IconSearch
          size={16}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
        />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Add a piece or book…"
          className="w-full rounded-md border border-border bg-paper-raised py-2 pr-3 pl-9 text-sm text-ink"
        />
      </div>
      {q && results.length === 0 && (
        <p className="px-2 py-1 text-sm text-ink-muted italic">No matches</p>
      )}
      {results.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="rounded-md border border-border bg-paper-raised py-1"
        >
          {results.map((r, i) => {
            const rowClass = `flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 text-sm text-ink ${
              i === selected ? 'bg-paper-hover' : ''
            }`
            if (r.kind === 'book') {
              const book = bookByKey(r.key)
              return (
                <li
                  key={`book-${r.key}`}
                  role="option"
                  aria-selected={i === selected}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    pick(r)
                  }}
                  className={rowClass}
                >
                  <span className="flex w-[34px] shrink-0 justify-center">
                    <MiniCover />
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {book.title}{' '}
                    <span className="text-ink-soft">— book • {bookPiecesText(book)}</span>
                  </span>
                </li>
              )
            }
            const p = PIECES.find((x) => x.id === r.id)!
            const s = standing(p.id)
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === selected}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(event) => {
                  event.preventDefault()
                  pick(r)
                }}
                className={rowClass}
              >
                <MiniPage />
                <span className="min-w-0 flex-1 truncate">
                  {p.title} <span className="text-ink-soft">— {p.composer}</span>
                </span>
                {s && (
                  <span
                    className={`shrink-0 text-xs whitespace-nowrap ${
                      s.green ? 'font-semibold text-accent' : 'text-ink-muted'
                    }`}
                  >
                    {s.text}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// The footer's "More" menu (suggestion G): the window's two one-way actions,
// away from Save. Arrow keys move through it; Escape closes it first.
function MoreMenu({
  items,
}: {
  items: { label: string; icon: ReactNode; danger?: boolean; run: () => void }[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      ref.current?.querySelector<HTMLButtonElement>('button[aria-haspopup]')?.focus()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const buttons = [
      ...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
    ]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowDown'
        ? (at + 1) % buttons.length
        : (at - 1 + buttons.length) % buttons.length
    buttons[next]?.focus()
  }
  return (
    <div ref={ref} onKeyDown={handleKeyDown} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-paper-raised px-3 py-2 text-sm text-ink hover:border-accent"
      >
        <IconDots size={16} />
        More
      </button>
      {open && (
        <div
          role="menu"
          className="absolute bottom-full left-0 z-10 mb-2 w-60 rounded-lg border border-border bg-paper-raised py-1 shadow-lg"
        >
          {items.map((item, i) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              autoFocus={i === 0}
              onClick={() => {
                setOpen(false)
                item.run()
              }}
              className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-paper-hover focus-visible:bg-paper-hover ${
                item.danger ? 'text-danger' : 'text-ink'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Edit Binder, and New Binder when `binder` is null (5A + 5B of
// https://claude.ai/artifact/95HDjYDaLumEyZdUM64kHr): the same fields, under a
// Smart / Manual choice that `newKind` presets when the split button's caret
// picked a kind.
export function EditBinderWindow({
  open,
  binder,
  newKind,
  onClose,
  onDelete,
  onCreate,
  initialName,
  initialAdded,
  initialBooks,
}: {
  open: boolean
  binder: MockBinder | null
  newKind?: 'smart' | 'manual'
  onClose: () => void
  onDelete?: () => void
  onCreate?: (name: string, smart: boolean) => void
  // New Binder from Add to Binder: the name typed in its search, and the
  // piece it was opened for, already added.
  initialName?: string
  initialAdded?: number[]
  // New Binder from a book's Add to Binder: the book, already added.
  initialBooks?: MockBook[]
}) {
  const isNew = binder === null
  const [kind, setKind] = useState<'smart' | 'manual'>(newKind ?? 'smart')
  const [name, setName] = useState(binder?.name ?? initialName ?? '')
  const [search, setSearch] = useState(binder?.smart?.search ?? '')
  const [filters, setFilters] = useState<FilterState>(binder?.smart?.filters ?? EMPTY_FILTERS)
  // The search and filters panel starts closed, new binder or not; its search
  // field takes focus when it's opened.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [focusSearch, setFocusSearch] = useState(false)
  const [added, setAdded] = useState(binder?.added ?? initialAdded ?? [])
  // Whole books added by hand, listed first among the individually added.
  const [books, setBooks] = useState<MockBook[]>(
    binder?.books?.map(bookByKey) ?? initialBooks ?? [],
  )
  const [removingBooks, setRemovingBooks] = useState<string[]>([])
  const [hidden] = useState(binder?.hidden ?? [])
  // Suggestion E: a removal (×) or a Show waits, struck through with Undo,
  // until Save.
  const [removing, setRemoving] = useState<number[]>([])
  const [showing, setShowing] = useState<number[]>([])
  const searchId = useId()
  const smart = isNew ? kind === 'smart' : binder.smart !== null
  const draft: SavedQuery = { search, filters }
  const chips = filterChipEntries(filters)
  // An empty saved search (a new smart binder before you've set anything)
  // matches nothing, rather than the whole library.
  const searching = search.trim() !== '' || chips.length > 0
  const matching =
    smart && searching ? PIECES.filter((p) => smartMatches(draft, p)).map((p) => p.id) : []
  const byId = (id: number) => PIECES.find((p) => p.id === id)!
  const stillHidden = hidden.filter((id) => !showing.includes(id))
  const keptAdded = added.filter((id) => !removing.includes(id))
  const keptBooks = books.filter((b) => !removingBooks.includes(b.key))
  const viaBook = keptBooks.flatMap((b) => b.pieceIds)
  // The heading's count: books and pieces alike.
  const addedCount = keptBooks.length + keptAdded.length
  // Suggestion A: what it would hold if saved now, against what it holds.
  const holds = new Set(
    [...matching, ...keptAdded, ...viaBook].filter((id) => !stillHidden.includes(id)),
  ).size
  const holdsNow = binder ? binderPieces(binder).length : 0
  // Already in the binder, so not offered by the add field. A hidden piece is
  // offered, and adding it shows it again.
  const inBinder = [...keptAdded, ...matching.filter((id) => !stillHidden.includes(id))]
  function addBook(key: string) {
    if (removingBooks.includes(key)) setRemovingBooks((r) => r.filter((x) => x !== key))
    else setBooks((b) => [...b, bookByKey(key)])
  }
  function addPiece(id: number) {
    if (stillHidden.includes(id)) setShowing((s) => [...s, id])
    else if (removing.includes(id)) setRemoving((r) => r.filter((x) => x !== id))
    else setAdded((a) => [...a, id])
  }
  function save() {
    if (!name.trim()) return
    if (isNew) onCreate?.(name.trim(), smart)
    onClose()
  }
  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      save()
    }
  }
  async function convertToManual() {
    const ok = await confirmAction({
      title: `Convert "${name}" to a manual binder?`,
      message:
        "It keeps exactly the pieces it shows now. Its search and filters are dropped, so new matches won't appear on their own.",
      confirmLabel: 'Convert',
      destructive: false,
    })
    if (ok) onClose()
  }
  const listRow =
    'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-paper-hover'
  const sectionTitle = 'text-xs font-semibold tracking-wide text-ink-soft uppercase'
  const undoButton = (onUndo: () => void, label: string) => (
    <button
      type="button"
      onClick={onUndo}
      aria-label={label}
      className="flex shrink-0 cursor-pointer items-center gap-1 text-sm font-medium text-ink-soft hover:text-ink"
    >
      <IconArrowBackUp size={16} />
      Undo
    </button>
  )
  // 1A: books first, each one plain row like a piece's — its tiny cover, and
  // its piece count where a piece shows its composer.
  const bookRows = books.map((book) => {
    const key = book.key
    const gone = removingBooks.includes(key)
    return (
      <div key={`book-${key}`} className={listRow}>
        <MiniCover />
        <span className={`min-w-0 flex-1 truncate ${gone ? 'text-ink-muted line-through' : ''}`}>
          {book.title}{' '}
          <span className={gone ? 'text-ink-muted' : 'text-ink-soft'}>
            — {bookPiecesText(book)}
          </span>
        </span>
        {gone ? (
          undoButton(
            () => setRemovingBooks((r) => r.filter((x) => x !== key)),
            `Keep ${book.title}`,
          )
        ) : (
          <button
            type="button"
            onClick={() => setRemovingBooks((r) => [...r, key])}
            aria-label={`Take ${book.title} out of this binder`}
            className="cursor-pointer text-ink-faint hover:text-ink"
          >
            <IconX size={16} />
          </button>
        )}
      </div>
    )
  })
  const addedRows = added.map((id) => {
    const gone = removing.includes(id)
    return (
      <div key={id} className={listRow}>
        <span className={`min-w-0 flex-1 truncate ${gone ? 'text-ink-muted line-through' : ''}`}>
          {byId(id).title}{' '}
          <span className={gone ? 'text-ink-muted' : 'text-ink-soft'}>— {byId(id).composer}</span>
        </span>
        {gone ? (
          undoButton(() => setRemoving((r) => r.filter((x) => x !== id)), `Keep ${byId(id).title}`)
        ) : (
          <button
            type="button"
            onClick={() => setRemoving((r) => [...r, id])}
            aria-label={`Take ${byId(id).title} out of this binder`}
            className="cursor-pointer text-ink-faint hover:text-ink"
          >
            <IconX size={16} />
          </button>
        )}
      </div>
    )
  })
  const addField = (
    <AddPieceField
      exclude={inBinder}
      hidden={stillHidden}
      viaBook={viaBook}
      excludeBooks={keptBooks.map((b) => b.key)}
      otherBinders={BINDERS.filter((b) => b.key !== binder?.key)}
      onAdd={addPiece}
      onAddBook={addBook}
    />
  )
  // Hidden pieces still in the binder some other way (its search or a book
  // it keeps); a hidden piece of a book being taken out drops off the list,
  // as saving clears it. An empty section is one quiet line (suggestion B).
  const listedHidden = hidden.filter((id) => matching.includes(id) || viaBook.includes(id))
  const hiddenSection = isNew ? null : listedHidden.length === 0 ? (
    <p className={`${sectionTitle} !text-ink-muted`}>No hidden pieces</p>
  ) : (
    <section className="flex flex-col gap-1">
      <h3 className={sectionTitle}>
        Hidden • {listedHidden.filter((id) => !showing.includes(id)).length}
      </h3>
      {listedHidden.map((id) => {
        const shown = showing.includes(id)
        return (
          <div key={id} className={listRow}>
            <IconEyeOff size={16} className="shrink-0 text-ink-faint" />
            <span
              className={`min-w-0 flex-1 truncate ${shown ? 'text-ink-muted line-through' : ''}`}
            >
              {byId(id).title}{' '}
              <span className={shown ? 'text-ink-muted' : 'text-ink-soft'}>
                — {byId(id).composer}
              </span>
            </span>
            {shown ? (
              undoButton(
                () => setShowing((s) => s.filter((x) => x !== id)),
                `Keep ${byId(id).title} hidden`,
              )
            ) : (
              <button
                type="button"
                onClick={() => setShowing((s) => [...s, id])}
                className="cursor-pointer text-sm font-medium text-accent hover:underline"
              >
                Show
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="edit-binder-title"
      size="md"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="edit-binder-title" className="font-display text-2xl font-medium text-ink">
            {isNew ? 'New binder' : 'Edit binder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="mt-1 shrink-0 cursor-pointer text-ink-soft hover:text-accent"
          >
            <IconX size={22} />
          </button>
        </div>
      }
      footer={
        // The total gets its own line over Cancel and Save, so it never squeezes
        // or wraps them.
        <div className="flex flex-col gap-2">
          <p className="text-right text-sm text-ink-soft" aria-live="polite">
            {isNew ? (
              <>
                Will hold <span className="font-semibold text-ink">{holds}</span>{' '}
                {holds === 1 ? 'piece' : 'pieces'}
              </>
            ) : holds === holdsNow ? (
              <>
                Holds <span className="font-semibold text-ink">{holds}</span>{' '}
                {holds === 1 ? 'piece' : 'pieces'}
              </>
            ) : (
              <>
                Holds {holdsNow} {holdsNow === 1 ? 'piece' : 'pieces'} now,{' '}
                <span className="font-semibold text-ink">{holds}</span> after saving
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            {isNew ? null : smart ? (
              <MoreMenu
                items={[
                  {
                    label: 'Convert to manual binder…',
                    icon: <IconArrowsExchange size={16} className="text-ink-soft" />,
                    run: convertToManual,
                  },
                  {
                    label: 'Delete binder…',
                    icon: <IconTrash size={16} />,
                    danger: true,
                    run: () => onDelete?.(),
                  },
                ]}
              />
            ) : (
              // With only Delete to offer, a menu would just hide it: it
              // stands on its own.
              <button
                type="button"
                onClick={() => onDelete?.()}
                className="flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-2 font-display font-medium text-danger hover:bg-danger-soft"
              >
                <IconTrash size={18} />
                Delete
              </button>
            )}
            <span className="flex-1" />
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!name.trim()}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
            >
              {isNew ? 'Create' : 'Save'}
            </button>
          </div>
        </div>
      }
    >
      <div onKeyDown={handleKeyDown} className="flex flex-col gap-5">
        {isNew && (
          <div role="radiogroup" aria-label="Kind" className="grid grid-cols-2 gap-2.5">
            {(
              [
                [
                  'smart',
                  SmartBinderIcon,
                  'Smart',
                  'Fills itself from a saved search. You can still add or hide pieces.',
                ],
                ['manual', BinderIcon, 'Manual', 'Holds only the pieces you add.'],
              ] as const
            ).map(([value, Icon, label, detail]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-left ${
                  kind === value
                    ? 'border-accent bg-accent-soft ring-1 ring-accent'
                    : 'border-border bg-paper-raised hover:border-accent'
                }`}
              >
                <span className="flex items-center gap-2 font-display font-medium text-ink">
                  <Icon size={18} className={kind === value ? 'text-accent' : 'text-ink-soft'} />
                  {label}
                </span>
                <span className="text-sm text-ink-soft">{detail}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="f-binder-name" className="text-sm text-ink-soft">
            Name
          </label>
          <input
            id="f-binder-name"
            type="text"
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
          />
        </div>

        {smart ? (
          <>
            <section className="flex flex-col gap-2">
              <h3 className={sectionTitle}>
                Saved Search • {matching.length} {matching.length === 1 ? 'piece' : 'pieces'}
              </h3>
              {/* Suggestion C: the search and filters as the library's own
                  chips, each removable, and Edit search and filters…, which in
                  the app opens the Filter Drawer with the search at its top;
                  here it opens the library mockup's drawer sections in place,
                  counting across the whole library. */}
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {search.trim() && (
                    <span
                      className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass('catalog', false)}`}
                    >
                      “{search.trim()}”
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        aria-label="Remove the search"
                        className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass('catalog', false)}`}
                      >
                        <IconX size={11} />
                      </button>
                    </span>
                  )}
                  {chips.length === 0 && !search.trim() && (
                    <span className="mr-1 text-sm text-ink-muted italic">None</span>
                  )}
                  {chips.map((e) => {
                    const excluded = e.state === 'exclude'
                    const tone = mockFilterTone(e.field)
                    const label = excluded ? `Not ${e.label}` : e.label
                    return (
                      <span
                        key={e.field + (e.value ?? '')}
                        className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass(tone, excluded)}`}
                      >
                        {label}
                        <button
                          type="button"
                          onClick={() => setFilters((f) => clearFilter(f, e.field, e.value))}
                          aria-label={`Remove ${label} filter`}
                          className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass(tone, excluded)}`}
                        >
                          <IconX size={11} />
                        </button>
                      </span>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setFocusSearch(true)
                      setFiltersOpen((v) => !v)
                    }}
                    aria-expanded={filtersOpen}
                    className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-paper-raised px-2.5 py-1 font-display text-sm font-medium text-ink hover:border-accent"
                  >
                    <IconFilter size={14} />
                    {filtersOpen ? 'Done' : 'Edit search and filters…'}
                  </button>
                </div>
                {filtersOpen && (
                  <div className="mt-1 max-h-80 overflow-y-auto rounded-md border border-border bg-paper-raised px-3 py-1">
                    <div className="flex flex-col gap-1 border-b border-border py-3">
                      <label
                        htmlFor={searchId}
                        className="text-xs font-semibold tracking-wide text-ink-soft uppercase"
                      >
                        Search
                      </label>
                      <div className="relative">
                        <IconSearch
                          size={16}
                          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
                        />
                        <input
                          id={searchId}
                          type="text"
                          autoFocus={focusSearch}
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                          placeholder="Any title"
                          className="w-full rounded-md border border-border bg-paper-raised py-2 pr-3 pl-9 text-sm text-ink"
                        />
                      </div>
                    </div>
                    <FilterFacets
                      universe={PIECES}
                      filters={filters}
                      query={search}
                      onChange={setFilters}
                    />
                  </div>
                )}
              </div>
            </section>
            <section className="flex flex-col gap-1">
              <h3 className={sectionTitle}>
                Individually added{added.length + books.length > 0 ? ` • ${addedCount}` : ''}
              </h3>
              {bookRows}
              {addedRows}
              {addField}
            </section>
            {hiddenSection}
          </>
        ) : (
          <>
            <section className="flex flex-col gap-1">
              <h3 className={sectionTitle}>
                Individually added{added.length + books.length > 0 ? ` • ${addedCount}` : ''}
              </h3>
              {bookRows}
              {addedRows}
              {addField}
            </section>
            {/* A manual binder hides only pieces of a book it holds, so it
                shows the list only when something is hidden. */}
            {listedHidden.length > 0 && hiddenSection}
          </>
        )}
      </div>
    </Modal>
  )
}

export function BinderDetailsMockup() {
  useMockupTitle('Binder Details')
  const [binderKey, setBinderKey] = useState('recital')
  const [pins, setPins] = usePinnedBinders()
  const [editOpen, setEditOpen] = useState(false)
  // Counts opens, so each one starts the window fresh (Cancel discards).
  const [editOpens, setEditOpens] = useState(0)
  function openEdit() {
    setEditOpens((n) => n + 1)
    setEditOpen(true)
  }
  const [deleted, setDeleted] = useState<string | null>(null)
  // Each binder's last-used sort, kept as you switch between them (the real
  // page saves it to the binder).
  const [sorts, setSorts] = useState<Record<string, BinderSort>>({})
  // Pieces taken out from this page's menu, per binder: one added
  // individually is un-added, one the search found is hidden there.
  const [removed, setRemoved] = useState<Record<string, number[]>>({})
  const [toast, setToast] = useState<{ binderKey: string; pieceId: number; name: string } | null>(
    null,
  )
  const toastTimer = useRef<number | undefined>(undefined)
  const base = BINDERS.find((b) => b.key === binderKey)!
  const gone = removed[base.key] ?? []
  // A removed piece is taken back if being added was its only way in;
  // anything that would still bring it in (the search, or a book the binder
  // holds) means it's hidden there instead.
  const stillIn = (id: number) =>
    (base.smart !== null &&
      smartMatches(
        base.smart,
        PIECES.find((p) => p.id === id)!,
      )) ||
    bookPieceIds(base.books).includes(id)
  const binder: MockBinder = {
    ...base,
    added: base.added.filter((id) => !gone.includes(id)),
    hidden: [...base.hidden, ...gone.filter((id) => stillIn(id) && !base.hidden.includes(id))],
  }
  const universe = binderPieces(binder)
  function removeFromBinder(pieceId: number) {
    setRemoved((r) => ({ ...r, [base.key]: [...(r[base.key] ?? []), pieceId] }))
    setToast({ binderKey: base.key, pieceId, name: base.name })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 6000)
  }
  function undoRemove() {
    if (!toast) return
    const { binderKey: k, pieceId } = toast
    setRemoved((r) => ({ ...r, [k]: (r[k] ?? []).filter((id) => id !== pieceId) }))
    setToast(null)
  }
  const isPinned = pins.includes(binder.key)

  async function deleteBinder() {
    const ok = await confirmAction({
      title: `Delete "${binder.name}"?`,
      message: "Its pieces stay in your library. This can't be undone.",
      confirmLabel: 'Delete binder',
    })
    if (ok) {
      setEditOpen(false)
      setDeleted(binder.name)
    }
  }

  const togglePin = () =>
    setPins((p) =>
      p.includes(binder.key) ? p.filter((k) => k !== binder.key) : [...p, binder.key],
    )

  return (
    <div className="flex flex-1 flex-col">
      <div className={`${CONTENT_MAX_W} flex flex-col gap-4 px-6 pt-6 md:px-8`}>
        {/* The details pages' toolbar (Piece, Book, Person and Setlist Details):
            Back at the left; Delete, a divider, Pin and a labeled Edit Binder at
            the right. */}
        <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
          <Link
            to="/mockup/binders-library"
            className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconArrowLeft size={24} />
            Back to Binders
          </Link>
          <div className="ml-auto flex shrink-0 items-stretch gap-2.5 touch:gap-3">
            <button
              type="button"
              onClick={deleteBinder}
              aria-label="Delete Binder"
              title="Delete Binder"
              className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger ${PHONE_SQUARE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              <IconTrash size={16} />
            </button>
            <span aria-hidden="true" className="h-6 w-px self-center bg-border" />
            <button
              type="button"
              onClick={togglePin}
              aria-label={isPinned ? 'Unpin' : 'Pin to top'}
              aria-pressed={isPinned}
              title={
                isPinned ? 'Unpin from the top of the sidebar' : 'Pin to the top of the sidebar'
              }
              className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              {isPinned ? <IconPinnedFilled size={16} /> : <IconPinned size={16} />}
            </button>
            <button
              type="button"
              onClick={openEdit}
              aria-label="Edit binder"
              title="Edit binder"
              className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-[360px]:w-11 max-[360px]:px-0 ${PHONE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              <IconEditFilled size={16} />
              <span className="max-[360px]:hidden">Edit binder</span>
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
          <p>
            Design mockup — <span className="font-medium text-ink">Binder Details</span>, layout E
            (the details pages' toolbar, the title on the page, the controls over a rule, as the
            Piece Library's toolbar). Search, Filters, Sort and grid/list work on the binder's
            pieces; each binder keeps the sort you last used. A piece's right-click menu ends with
            Remove from the binder (Undo in the toast). Pin, Edit Binder (E) and Delete work too. In
            Edit Binder, Edit search and filters… shows the library mockup's own Filter Drawer
            sections, as the app's Filter Drawer would. Nothing is saved.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span>Binder:</span>
            {BINDERS.map((b) => (
              <button
                key={b.key}
                type="button"
                onClick={() => {
                  setBinderKey(b.key)
                  setDeleted(null)
                }}
                aria-pressed={b.key === binderKey}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${
                  b.key === binderKey
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-paper-raised text-ink hover:border-accent'
                }`}
              >
                {b.name}
                <span className="text-ink-soft">
                  {b.smart ? ' (smart)' : ' (manual)'}
                  {binderPieces(b).length === 0 ? ', empty' : ''}
                </span>
              </button>
            ))}
          </div>
          {deleted && (
            <p className="font-medium text-ink">
              “{deleted}” would be deleted now, and you'd land on the Binders library.
            </p>
          )}
        </div>
      </div>

      <MockLibraryView
        key={`view-${binder.key}`}
        detailsWidth
        universe={universe}
        searchPlaceholder="Search this binder…"
        shortcutTitle="Binder Details"
        extraShortcuts={[
          { key: 'e', label: 'Edit binder', run: openEdit },
          { key: 'p', label: 'Toggle pin', run: togglePin },
        ]}
        header={<BinderHeader binder={binder} count={universe.length} />}
        // Once the title scrolls away (E of
        // https://claude.ai/artifact/MoNLXB71oevDTUUQ4TZ73m): the binder's kind,
        // name and count over the toolbar, with Pin and Edit Binder at hand.
        stuckHeader={
          <>
            {binder.smart ? (
              <SmartBinderIcon size={16} className="shrink-0 text-ink-soft" />
            ) : (
              <BinderIcon size={16} className="shrink-0 text-ink-soft" />
            )}
            <span className="min-w-0 truncate font-display text-base font-medium text-ink">
              {binder.name}
            </span>
            <span className="shrink-0 text-sm text-ink-soft">
              • {universe.length} {universe.length === 1 ? 'piece' : 'pieces'}
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={togglePin}
                aria-label={isPinned ? 'Unpin' : 'Pin to top'}
                aria-pressed={isPinned}
                title={
                  isPinned ? 'Unpin from the top of the sidebar' : 'Pin to the top of the sidebar'
                }
                className="relative flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent"
              >
                <span data-hit aria-hidden="true" className="hit-area" />
                {isPinned ? <IconPinnedFilled size={15} /> : <IconPinned size={15} />}
              </button>
              <button
                type="button"
                onClick={openEdit}
                aria-label="Edit binder"
                title="Edit binder"
                className="relative flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent"
              >
                <span data-hit aria-hidden="true" className="hit-area" />
                <IconEditFilled size={15} />
              </button>
            </span>
          </>
        }
        // The piece menu, as on every piece card, ending with this page's own
        // one item for taking a piece out (first binders artifact, §8).
        cardMenu={(piece) => [
          {
            label: piece.favorite ? 'Remove from Favorites' : 'Add to Favorites',
            icon: piece.favorite ? IconHeartOff : IconHeart,
            onSelect: () => {},
          },
          { label: 'Add to setlist', icon: IconCalendarPlus, onSelect: () => {} },
          { label: 'Add to binder', icon: BinderPlusIcon, onSelect: () => {} },
          {
            label: `Remove from ${binder.name}`,
            icon: IconCircleMinus,
            onSelect: () => removeFromBinder(piece.id),
          },
        ]}
        toolbarInline
        showCountLine={false}
        ofTotal
        initialSort={sorts[binder.key] ?? binder.sort}
        onSortChange={(sort) => setSorts((all) => ({ ...all, [binder.key]: sort }))}
        emptyAll={
          binder.smart
            ? {
                title: 'Nothing matches yet',
                detail: "Pieces matching this binder's search appear here on their own.",
              }
            : {
                title: 'Nothing in this binder yet',
                detail: "Add pieces from any piece's menu, or from Piece Details.",
              }
        }
        noMatch={(query, hasFilters) =>
          query.trim()
            ? {
                title: `No pieces in this binder match “${query.trim()}”`,
                detail: 'Try a shorter search, or clear your filters.',
              }
            : {
                title: 'No pieces in this binder match these filters',
                detail: hasFilters ? 'Try fewer filters.' : undefined,
              }
        }
      />

      {toast && (
        // Dark in both themes, as the app's toasts are.
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-md bg-scrim px-4 py-2.5 text-sm text-white shadow-lg"
        >
          Removed from {toast.name}
          <button
            type="button"
            onClick={undoRemove}
            className="cursor-pointer font-semibold underline underline-offset-2"
          >
            Undo
          </button>
        </div>
      )}

      <EditBinderWindow
        key={`edit-${binder.key}-${editOpens}`}
        open={editOpen}
        binder={binder}
        onClose={() => setEditOpen(false)}
        onDelete={deleteBinder}
      />
    </div>
  )
}
