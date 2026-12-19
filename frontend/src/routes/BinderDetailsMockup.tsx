import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  IconArrowBackUp,
  IconArrowsExchange,
  IconDots,
  IconEditFilled,
  IconEyeOff,
  IconFilter,
  IconPin,
  IconPinFilled,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { useMockupTitle } from '../lib/useMockupTitle'
import { Modal } from '../components/Modal'
import { useDismiss } from '../hooks/useDismiss'
import { confirmAction } from '../lib/dialogs'
import { PHONE_BUTTON, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'
import { filterChipClass, filterChipRemoveClass } from '../lib/filterChips'
import {
  FilterFacets,
  MockLibraryView,
  type SortField,
  type SortDirection,
} from './PieceLibrarySample'
import {
  EMPTY_FILTERS,
  clearFilter,
  filterChipEntries,
  mockFilterTone,
  pieceMatches,
  type FilterState,
} from './mockLibraryFilters'
import { PIECES, type MockPiece } from './mockLibraryPieces'

// Binder Details, frame A of https://claude.ai/artifact/HNUhbYS7pg4W8MAmfvvrGR:
// a library view (the Piece Library mockup's own toolbar, chips, cards and
// Filter Drawer, through its MockLibraryView) with the binder's title,
// summary line and actions opening the scrolling area above the cards.

// The two binder icons (Tabler style, drawn for Sonneck): a closed book for a
// binder filled by hand, and the same book with Tabler's bolt for a smart one.
function BinderIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 4v16h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12" />
      <path d="M18 16h-12a2 2 0 0 0 -2 2" />
      <path d="M8 8h6" />
    </svg>
  )
}

function SmartBinderIcon({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 8h6" />
      <path d="M13 20h-7a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2h12v8.5" />
      <path d="M14 16h-8a2 2 0 0 0 -2 2" />
      <path d="M19 16l-2 3h4l-2 3" />
    </svg>
  )
}

// A smart binder's saved search, for the fixture: your tags to include and a
// search. Its sort isn't part of it: every binder keeps the sort last used on
// its page.
interface SavedQuery {
  search: string
  filters: FilterState
}

type BinderSort = { field: SortField; direction: SortDirection }

interface MockBinder {
  key: string
  name: string
  smart: SavedQuery | null
  // The sort last used on its page (a new smart binder starts on the sort the
  // view had when it was saved; a new plain one on the library's default).
  sort: BinderSort
  // Pieces added by hand (a plain binder's whole contents).
  added: number[]
  // Pieces a smart binder's search finds but you've removed.
  hidden: number[]
}

const BINDERS: MockBinder[] = [
  {
    key: 'recital',
    name: 'Recital Rep',
    smart: { search: '', filters: { ...EMPTY_FILTERS, userTags: { Recital: 'include' } } },
    sort: { field: 'Title', direction: 'asc' },
    added: [4, 8],
    hidden: [10],
  },
  {
    key: 'wedding',
    name: 'Wedding Ceremony',
    smart: null,
    sort: { field: 'Date Added', direction: 'desc' },
    added: [7, 2, 4, 8],
    hidden: [],
  },
  {
    key: 'empty',
    name: 'Students, Beginner',
    smart: null,
    sort: { field: 'Date Added', direction: 'desc' },
    added: [],
    hidden: [],
  },
  {
    key: 'nothing',
    name: 'Fake Book Tunes',
    smart: { search: 'fake book', filters: EMPTY_FILTERS },
    sort: { field: 'Title', direction: 'asc' },
    added: [],
    hidden: [],
  },
]

function smartMatches(q: SavedQuery, p: MockPiece): boolean {
  if (!pieceMatches(p, q.filters)) return false
  if (q.search.trim() && !p.title.toLowerCase().includes(q.search.trim().toLowerCase()))
    return false
  return true
}

// What the binder holds: (its search's matches or pieces added by hand), less hidden ones.
function binderPieces(b: MockBinder): MockPiece[] {
  return PIECES.filter(
    (p) =>
      !b.hidden.includes(p.id) &&
      ((b.smart !== null && smartMatches(b.smart, p)) || b.added.includes(p.id)),
  )
}

// The saved search as dashed, read-only chips: the binder itself, not filters
// to remove (Your Tags in the green of your own data, as their filter chips are).
function SavedChips({ q }: { q: SavedQuery }) {
  const chip = 'rounded-full border border-dashed px-3 py-1 text-xs font-medium'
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

function summaryText(q: SavedQuery): string {
  const parts = [
    ...(q.search.trim() ? [`“${q.search.trim()}”`] : []),
    ...filterChipEntries(q.filters).map((e) =>
      e.state === 'exclude' ? `not ${e.label}` : e.label,
    ),
  ]
  return `Smart: ${parts.join(', ')}`
}

function BinderHeader({
  binder,
  count,
  pinned,
  onTogglePin,
  onEdit,
  onDelete,
}: {
  binder: MockBinder
  count: number
  pinned: boolean
  onTogglePin: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const q = binder.smart
  const Icon = q ? SmartBinderIcon : BinderIcon
  const countText = `${count} ${count === 1 ? 'piece' : 'pieces'}`
  return (
    // Header card F of https://claude.ai/artifact/CxxUeQxV3zuy4Yg4u4UnxZ: the
    // icon on a tile, the title and summary, and the actions in one raised card,
    // like Book and Person Details' header cards, so the width between them
    // belongs to the card rather than reading as a gap.
    <div className="mb-5 rounded-2xl border border-border bg-paper-raised shadow-sm">
      {/* items-start: the tile and the buttons stay put when Show opens the
          chips under the summary; the buttons sit 9px down, centered on the
          56px tile. */}
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3 p-5 sm:px-6">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-paper-sunken text-ink-soft">
          <Icon size={30} />
        </span>
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <h1 className="min-w-0 font-display text-2xl font-medium break-words text-ink">
            {binder.name}
          </h1>
          <p className="text-sm text-ink-soft">
            {countText}
            {q && (
              <>
                {' • '}
                {summaryText(q)}{' '}
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  aria-expanded={expanded}
                  className="cursor-pointer font-medium text-accent hover:underline"
                >
                  {expanded ? 'Hide' : 'Show'}
                </button>
              </>
            )}
          </p>
          {q && expanded && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <SavedChips q={q} />
              <span className="ml-1 text-xs text-ink-soft">
                {[
                  binder.added.length > 0 && `${binder.added.length} added by hand`,
                  binder.hidden.length > 0 && `${binder.hidden.length} hidden`,
                ]
                  .filter(Boolean)
                  .map((t) => `• ${t}`)
                  .join(' ')}
              </span>
            </div>
          )}
        </div>
        <div className="ml-auto mt-[9px] flex shrink-0 items-stretch gap-2.5 touch:gap-3">
          <button
            type="button"
            onClick={onDelete}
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
            onClick={onTogglePin}
            aria-label={pinned ? 'Unpin' : 'Pin to top'}
            aria-pressed={pinned}
            title={pinned ? 'Unpin from the top of the sidebar' : 'Pin to the top of the sidebar'}
            className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            {pinned ? <IconPinFilled size={16} /> : <IconPin size={16} />}
          </button>
          <button
            type="button"
            onClick={onEdit}
            aria-label="Edit Binder"
            className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-sm:w-11 max-sm:px-0 ${PHONE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconEditFilled size={16} />
            <span className="max-sm:hidden">Edit Binder</span>
          </button>
        </div>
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

// Search the library for a piece to add by hand (suggestion F of
// https://claude.ai/artifact/ThNwV3vRmY819TddgEr6rp): each result shows its
// first page and where it stands, hidden here (adding shows it again) or
// already in another binder. The list sits under the field, inside the
// window, so its edges never clip it; arrow keys move through it, Enter adds
// and keeps the field ready for the next, Escape clears the search first.
function AddPieceField({
  exclude,
  hidden,
  otherBinders,
  onAdd,
}: {
  exclude: number[]
  hidden: number[]
  otherBinders: MockBinder[]
  onAdd: (id: number) => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputId = useId()
  const listId = useId()
  const q = query.trim().toLowerCase()
  const results = q
    ? PIECES.filter(
        (p) =>
          !exclude.includes(p.id) &&
          (p.title.toLowerCase().includes(q) || p.composer.toLowerCase().includes(q)),
      ).slice(0, 6)
    : []
  const selected = Math.min(active, results.length - 1)
  function pick(id: number) {
    onAdd(id)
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
      pick(results[selected].id)
    }
  }
  function standing(id: number): { text: string; green: boolean } | null {
    if (hidden.includes(id)) return { text: 'Hidden: Show again', green: true }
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
          placeholder="Add a piece…"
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
          {results.map((p, i) => {
            const s = standing(p.id)
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === selected}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(event) => {
                  event.preventDefault()
                  pick(p.id)
                }}
                className={`flex cursor-pointer items-center gap-2.5 px-2.5 py-1.5 text-sm text-ink ${
                  i === selected ? 'bg-paper-hover' : ''
                }`}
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

function EditBinderWindow({
  open,
  binder,
  onClose,
  onDelete,
}: {
  open: boolean
  binder: MockBinder
  onClose: () => void
  onDelete: () => void
}) {
  const [name, setName] = useState(binder.name)
  const [search, setSearch] = useState(binder.smart?.search ?? '')
  const [filters, setFilters] = useState<FilterState>(binder.smart?.filters ?? EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [added, setAdded] = useState(binder.added)
  const [hidden] = useState(binder.hidden)
  // Suggestion E: a removal (×) or a Show waits, struck through with Undo,
  // until Save.
  const [removing, setRemoving] = useState<number[]>([])
  const [showing, setShowing] = useState<number[]>([])
  const searchId = useId()
  const smart = binder.smart !== null
  const draft: SavedQuery = { search, filters }
  const chips = filterChipEntries(filters)
  const matching = smart ? PIECES.filter((p) => smartMatches(draft, p)).map((p) => p.id) : []
  const byId = (id: number) => PIECES.find((p) => p.id === id)!
  const stillHidden = hidden.filter((id) => !showing.includes(id))
  const keptAdded = added.filter((id) => !removing.includes(id))
  // Suggestion A: what it would hold if saved now, against what it holds.
  const holds = new Set([...matching, ...keptAdded].filter((id) => !stillHidden.includes(id))).size
  const holdsNow = binderPieces(binder).length
  // Already in the binder, so not offered by the add field. A hidden piece is
  // offered, and adding it shows it again.
  const inBinder = [...keptAdded, ...matching.filter((id) => !stillHidden.includes(id))]
  function addPiece(id: number) {
    if (stillHidden.includes(id)) setShowing((s) => [...s, id])
    else if (removing.includes(id)) setRemoving((r) => r.filter((x) => x !== id))
    else setAdded((a) => [...a, id])
  }
  function save() {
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
        'It keeps exactly the pieces it shows now. Its search and filters are dropped, so new matches won’t appear on their own.',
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
      otherBinders={BINDERS.filter((b) => b.key !== binder.key)}
      onAdd={addPiece}
    />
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
            Edit Binder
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
            {holds === holdsNow ? (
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
            {smart ? (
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
                    run: onDelete,
                  },
                ]}
              />
            ) : (
              // With only Delete to offer, a menu would just hide it: it
              // stands on its own.
              <button
                type="button"
                onClick={onDelete}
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
              Save
            </button>
          </div>
        </div>
      }
    >
      <div onKeyDown={handleKeyDown} className="flex flex-col gap-5">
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
                    onClick={() => setFiltersOpen((v) => !v)}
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
                          autoFocus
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
                Added by hand{added.length > 0 ? ` • ${keptAdded.length}` : ''}
              </h3>
              {addedRows}
              {addField}
            </section>
            {/* Suggestion B: an empty section is one quiet line. */}
            {hidden.length === 0 ? (
              <p className={`${sectionTitle} !text-ink-muted`}>No hidden pieces</p>
            ) : (
              <section className="flex flex-col gap-1">
                <h3 className={sectionTitle}>Hidden • {stillHidden.length}</h3>
                {hidden.map((id) => {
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
            )}
          </>
        ) : (
          <section className="flex flex-col gap-1">
            <h3 className={sectionTitle}>
              Pieces{added.length > 0 ? ` • ${keptAdded.length}` : ''}
            </h3>
            {addedRows}
            {addField}
          </section>
        )}
      </div>
    </Modal>
  )
}

export function BinderDetailsMockup() {
  useMockupTitle('Binder Details')
  const [binderKey, setBinderKey] = useState('recital')
  const [pinned, setPinned] = useState<Record<string, boolean>>({ recital: true })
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
  const binder = BINDERS.find((b) => b.key === binderKey)!
  const universe = binderPieces(binder)
  const isPinned = !!pinned[binder.key]

  async function deleteBinder() {
    const ok = await confirmAction({
      title: `Delete "${binder.name}"?`,
      message: 'Its pieces stay in your library. This can’t be undone.',
      confirmLabel: 'Delete binder',
    })
    if (ok) {
      setEditOpen(false)
      setDeleted(binder.name)
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="p-4 pb-0">
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
          <p>
            Design mockup — <span className="font-medium text-ink">Binder Details</span>, frame A (a
            library view with a title). Search, Filters, Sort and grid/list work on the binder’s
            pieces; each binder keeps the sort you last used. Pin, Edit Binder (E) and Delete work
            too. In Edit Binder, Edit search and filters… shows the library mockup’s own Filter
            Drawer sections, as the app’s Filter Drawer would. Nothing is saved.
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
                  {b.smart ? ' (smart)' : ' (by hand)'}
                  {binderPieces(b).length === 0 ? ', empty' : ''}
                </span>
              </button>
            ))}
          </div>
          {deleted && (
            <p className="font-medium text-ink">
              “{deleted}” would be deleted now, and you’d land on the Binders library.
            </p>
          )}
        </div>
      </div>

      <MockLibraryView
        key={`view-${binder.key}`}
        universe={universe}
        searchPlaceholder="Search this binder…"
        shortcutTitle="Binder Details"
        extraShortcuts={[
          { key: 'e', label: 'Edit Binder', run: openEdit },
          {
            key: 'p',
            label: 'Toggle pin',
            run: () => setPinned((p) => ({ ...p, [binder.key]: !p[binder.key] })),
          },
        ]}
        header={
          <BinderHeader
            binder={binder}
            count={universe.length}
            pinned={isPinned}
            onTogglePin={() => setPinned((p) => ({ ...p, [binder.key]: !p[binder.key] }))}
            onEdit={openEdit}
            onDelete={deleteBinder}
          />
        }
        showCountLine={false}
        ofTotal
        initialSort={sorts[binder.key] ?? binder.sort}
        onSortChange={(sort) => setSorts((all) => ({ ...all, [binder.key]: sort }))}
        emptyAll={
          binder.smart
            ? {
                title: 'Nothing matches yet',
                detail: 'Pieces matching this binder’s search appear here on their own.',
              }
            : {
                title: 'Nothing in this binder yet',
                detail: 'Add pieces from any piece’s menu, or from Piece Details.',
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
