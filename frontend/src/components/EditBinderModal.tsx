import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArrowBackUp,
  IconArrowsExchange,
  IconDots,
  IconEyeOff,
  IconFilter,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { Modal } from './Modal'
import { PieceFilterSections } from './PieceFilterDrawer'
import { BinderIcon, SmartBinderIcon } from './BinderIcons'
import {
  createBinder,
  getBinder,
  previewBinder,
  updateBinder,
  type Binder,
  type BinderBookSummary,
  type BinderPieceSummary,
  type BinderSortDir,
  type BinderSortField,
} from '../api/binders'
import { getPieceFacets, searchPieces } from '../api/pieces'
import { getBookCoverUrl, listBooks } from '../api/books'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { ApiError } from '../api/client'
import { useFreshOnOpen } from '../hooks/useFreshOnOpen'
import { useDismiss } from '../hooks/useDismiss'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { confirmAction } from '../lib/dialogs'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { parseSavedQuery, savedQueryFrom } from '../lib/savedQuery'
import { savedSearchChips } from '../lib/savedSearchChips'
import {
  EMPTY_PIECE_FILTERS,
  pieceFilterApiParams,
  type PieceFilterState,
} from '../lib/pieceFilterState'
import { filterChipClass, filterChipRemoveClass } from '../lib/filterChips'
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'

// Edit Binder, and New Binder when `binder` is null (port of the Binder
// Details mockup's EditBinderWindow, /mockup/binder-details): the name; for a
// smart binder its saved search as the Library's own chips (each with ×) and
// "Edit search and filters…", which opens the search and the Filter Drawer's
// sections in place; "Individually added" — books added whole first (1A of
// https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD), then pieces — with an
// "Add a piece or book" field; the hidden pieces with Show. A removal or a Show waits, struck through with
// Undo, until Save. New Binder starts with a Smart / Manual choice (5A of
// https://claude.ai/artifact/95HDjYDaLumEyZdUM64kHr) that `newKind` presets
// when the split button's caret picked a kind. Nothing is saved until Save
// (or Create); Shift+Enter saves too.
export function EditBinderModal({
  open,
  binder,
  newKind,
  initialName,
  initialAdded,
  initialBooks,
  initialSort,
  onClose,
  onSaved,
  onDelete,
}: {
  open: boolean
  binder: Binder | null
  newKind?: 'smart' | 'manual'
  /** New Binder from Add to Binder: the name typed in its search, and the
   * piece it was opened for (with its title for the row). */
  initialName?: string
  initialAdded?: BinderPieceSummary[]
  /** New Binder from Add to Binder on a book: the book, already added. */
  initialBooks?: BinderBookSummary[]
  /** New Binder: where the binder's page sort starts. */
  initialSort?: { field: BinderSortField; dir: BinderSortDir }
  onClose: () => void
  onSaved?: (binder: Binder) => void
  /** Edit only: the page asks first and deletes. */
  onDelete?: () => void
}) {
  const isNew = binder === null
  const me = useAuth()
  const canCreate = hasPermission(me, 'create')
  const queryClient = useQueryClient()
  const start = parseSavedQuery(binder?.savedQuery ?? null)
  const [kind, setKind] = useState<'smart' | 'manual'>(newKind ?? 'smart')
  const [name, setName] = useState(binder?.name ?? initialName ?? '')
  const [search, setSearch] = useState(start.query)
  const [filters, setFilters] = useState<PieceFilterState>(start.filters)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [added, setAdded] = useState<number[]>(
    binder?.added ?? initialAdded?.map((p) => p.id) ?? [],
  )
  const [hidden, setHidden] = useState<number[]>(binder?.hidden ?? [])
  // Books added whole, and their rows' names and covers.
  const [books, setBooks] = useState<number[]>(
    binder?.books ?? initialBooks?.map((b) => b.id) ?? [],
  )
  const [removingBooks, setRemovingBooks] = useState<number[]>([])
  const [bookNames, setBookNames] = useState<Record<number, BinderBookSummary>>(() =>
    Object.fromEntries(
      [...(binder?.bookList ?? []), ...(initialBooks ?? [])].map((b) => [b.id, b]),
    ),
  )
  const [removing, setRemoving] = useState<number[]>([])
  const [showing, setShowing] = useState<number[]>([])
  // Titles for the rows: the binder's own, plus any piece added here.
  const [names, setNames] = useState<Record<number, BinderPieceSummary>>(() =>
    Object.fromEntries([...(binder?.pieces ?? []), ...(initialAdded ?? [])].map((p) => [p.id, p])),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Edit always starts from the binder as the server has it now.
  const loadingFresh = useFreshOnOpen(
    open && !isNew,
    binder ? ['binder', binder.id] : null,
    () => getBinder(binder!.id),
    (fresh) => {
      const q = parseSavedQuery(fresh.savedQuery)
      setName(fresh.name)
      setSearch(q.query)
      setFilters(q.filters)
      setAdded(fresh.added)
      setHidden(fresh.hidden)
      setBooks(fresh.books)
      setRemovingBooks([])
      setBookNames((n) => ({
        ...n,
        ...Object.fromEntries((fresh.bookList ?? []).map((b) => [b.id, b])),
      }))
      setRemoving([])
      setShowing([])
      setNames((n) => ({ ...n, ...Object.fromEntries((fresh.pieces ?? []).map((p) => [p.id, p])) }))
    },
  )

  const smart = isNew ? kind === 'smart' : binder.savedQuery !== null
  const savedQuery = smart ? savedQueryFrom(search, filters) : null
  const stillHidden = hidden.filter((id) => !showing.includes(id))
  const keptAdded = added.filter((id) => !removing.includes(id))
  const keptBooks = books.filter((id) => !removingBooks.includes(id))
  const draft = useDebouncedValue({
    savedQuery,
    added: keptAdded,
    hidden: stillHidden,
    books: keptBooks,
  })

  // What it would hold if saved now, and which pieces its search finds.
  const { data: preview } = useQuery({
    queryKey: ['binder-preview', draft],
    queryFn: () => previewBinder(draft),
    enabled: open,
    placeholderData: keepPreviousData,
  })
  const matched = preview?.matched ?? []
  // Pieces in through the books it keeps.
  const viaBook = preview?.viaBook ?? []
  const holds = preview?.pieceCount ?? binder?.pieceCount ?? 0
  // Hidden pieces still brought in another way (the search, or a book it
  // keeps); a hidden piece of a book being taken out drops off the list, as
  // saving clears it. Until the preview first loads, all of them.
  const listedHidden = preview
    ? hidden.filter((id) => matched.includes(id) || viaBook.includes(id))
    : hidden
  const keptHidden = listedHidden.filter((id) => !showing.includes(id))
  const holdsNow = binder?.pieceCount ?? 0

  // Counts across the whole library for the panel, and the names its chips
  // show (your tags, sheet types…).
  const debouncedFacetsParams = useDebouncedValue({
    query: search.trim() || undefined,
    ...pieceFilterApiParams(filters),
  })
  const { data: facets } = useQuery({
    queryKey: ['pieceFacets', debouncedFacetsParams],
    queryFn: () => getPieceFacets(debouncedFacetsParams),
    enabled: open && smart,
    placeholderData: keepPreviousData,
  })
  const chips = savedSearchChips(filters, facets)

  function clearChip(field: keyof PieceFilterState, value?: string) {
    setFilters((f) => {
      if (field === 'pages') return { ...f, pages: EMPTY_PIECE_FILTERS.pages }
      if (value === undefined) return { ...f, [field]: 'neutral' }
      const map = { ...(f[field] as Record<string, unknown>) }
      delete map[value]
      return { ...f, [field]: map }
    })
  }

  // Already in the binder, so not offered by the add field. A hidden piece
  // is offered, and adding it shows it again.
  const inBinder = new Set([...keptAdded, ...matched.filter((id) => !stillHidden.includes(id))])
  function addBook(b: BinderBookSummary) {
    setBookNames((n) => ({ ...n, [b.id]: b }))
    if (removingBooks.includes(b.id)) setRemovingBooks((r) => r.filter((x) => x !== b.id))
    else if (!books.includes(b.id)) setBooks((list) => [...list, b.id])
  }
  function addPiece(p: BinderPieceSummary) {
    setNames((n) => ({ ...n, [p.id]: p }))
    if (stillHidden.includes(p.id)) setShowing((s) => [...s, p.id])
    else if (removing.includes(p.id)) setRemoving((r) => r.filter((x) => x !== p.id))
    else if (!added.includes(p.id)) setAdded((a) => [...a, p.id])
  }

  async function save() {
    if (!name.trim() || saving || loadingFresh) return
    setSaving(true)
    setError(null)
    const body = {
      name: name.trim(),
      savedQuery,
      added: keptAdded,
      hidden: keptHidden,
      books: keptBooks,
      ...(isNew ? { sortField: initialSort?.field, sortDir: initialSort?.dir } : {}),
    }
    try {
      const saved = isNew ? await createBinder(body) : await updateBinder(binder.id, body)
      queryClient.setQueryData(['binder', saved.id], saved)
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
      queryClient.invalidateQueries({ queryKey: ['binder-standings'] })
      onSaved?.(saved)
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save the binder.")
    } finally {
      setSaving(false)
    }
  }

  async function convertToManual() {
    if (!binder) return
    const ok = await confirmAction({
      title: `Convert "${name.trim() || binder.name}" to a manual binder?`,
      message:
        "It keeps exactly the pieces it shows now. Its search and filters are dropped, so new matches won't appear on their own. Books it holds stay, and keep following their pieces.",
      confirmLabel: 'Convert',
      destructive: false,
    })
    if (!ok) return
    // The search's matches become individually added; books stay books,
    // and their hidden pieces stay hidden.
    const members = [...new Set([...matched, ...keptAdded])].filter(
      (id) => !keptHidden.includes(id),
    )
    try {
      const saved = await updateBinder(binder.id, {
        name: name.trim() || binder.name,
        savedQuery: null,
        added: members,
        hidden: keptHidden.filter((id) => viaBook.includes(id)),
        books: keptBooks,
      })
      queryClient.setQueryData(['binder', saved.id], saved)
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      onSaved?.(saved)
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't convert the binder.")
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault()
      void save()
    }
  }

  const sectionTitle = 'text-xs font-semibold tracking-wide text-ink-soft uppercase'
  const listRow =
    'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink hover:bg-paper-hover'
  const undo = (onUndo: () => void, label: string) => (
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
  const title = (id: number) => names[id]?.title ?? 'Piece'
  const pieceLabel = (id: number, struck: boolean) => (
    <span className={`min-w-0 flex-1 truncate ${struck ? 'text-ink-muted line-through' : ''}`}>
      {title(id)}
      {names[id]?.composer && (
        <span className={struck ? 'text-ink-muted' : 'text-ink-soft'}> — {names[id].composer}</span>
      )}
    </span>
  )
  // 1A: each book one plain row like a piece's, first — a tiny cover, and
  // its piece count where a piece shows its composer.
  const bookRows = books.map((id) => {
    const book = bookNames[id]
    const bookTitle = book?.title ?? 'Book'
    const gone = removingBooks.includes(id)
    return (
      <div key={`book-${id}`} className={listRow}>
        <BookMiniCover book={book} />
        <span className={`min-w-0 flex-1 truncate ${gone ? 'text-ink-muted line-through' : ''}`}>
          {bookTitle}
          {book && (
            <span className={gone ? 'text-ink-muted' : 'text-ink-soft'}>
              {' '}
              — {book.pieceCount} {book.pieceCount === 1 ? 'piece' : 'pieces'}
            </span>
          )}
        </span>
        {gone ? (
          undo(() => setRemovingBooks((r) => r.filter((x) => x !== id)), `Keep ${bookTitle}`)
        ) : (
          <button
            type="button"
            onClick={() => setRemovingBooks((r) => [...r, id])}
            aria-label={`Take ${bookTitle} out of this binder`}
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
        {pieceLabel(id, gone)}
        {gone ? (
          undo(() => setRemoving((r) => r.filter((x) => x !== id)), `Keep ${title(id)}`)
        ) : (
          <button
            type="button"
            onClick={() => setRemoving((r) => [...r, id])}
            aria-label={`Take ${title(id)} out of this binder`}
            className="cursor-pointer text-ink-faint hover:text-ink"
          >
            <IconX size={16} />
          </button>
        )}
      </div>
    )
  })
  // Adding needs create, as adding to a setlist does: without it the field
  // is left out, though pieces can still be taken out.
  const addField = canCreate ? (
    <AddPieceField
      exclude={inBinder}
      hidden={stillHidden}
      viaBook={viaBook}
      excludeBooks={keptBooks}
      onAdd={addPiece}
      onAddBook={addBook}
    />
  ) : null
  // Books and pieces in one list, books first; the heading counts both.
  const addedSection = (
    <section className="flex flex-col gap-1">
      <h3 className={sectionTitle}>
        Individually added
        {added.length + books.length > 0 ? ` • ${keptBooks.length + keptAdded.length}` : ''}
      </h3>
      {bookRows}
      {addedRows}
      {addField}
    </section>
  )
  const hiddenSection = (
    <section className="flex flex-col gap-1">
      <h3 className={sectionTitle}>Hidden • {keptHidden.length}</h3>
      {listedHidden.map((id) => {
        const shown = showing.includes(id)
        return (
          <div key={id} className={listRow}>
            <IconEyeOff size={16} className="shrink-0 text-ink-faint" />
            {pieceLabel(id, shown)}
            {shown ? (
              undo(() => setShowing((s) => s.filter((x) => x !== id)), `Keep ${title(id)} hidden`)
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
  const disabled = loadingFresh || saving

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
        <div className="flex flex-col gap-2">
          {error && <p className="text-right text-sm text-danger">{error}</p>}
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
                    run: () => void convertToManual(),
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
              // With only Delete to offer, a menu would just hide it.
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
              onClick={() => void save()}
              disabled={!name.trim() || disabled}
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
            disabled={disabled}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-md border border-border bg-paper-raised px-3 py-2 text-ink disabled:opacity-60"
          />
        </div>

        {smart ? (
          <>
            <section className="flex flex-col gap-2">
              <h3 className={sectionTitle}>
                Saved Search • {matched.length} {matched.length === 1 ? 'piece' : 'pieces'}
              </h3>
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
                  {chips.map((c) => {
                    const label = c.excluded ? `Not ${c.label}` : c.label
                    return (
                      <span
                        key={c.key}
                        className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass(c.tone, c.excluded)}`}
                      >
                        {label}
                        <button
                          type="button"
                          onClick={() => clearChip(c.field, c.value)}
                          aria-label={`Remove ${label} filter`}
                          className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass(c.tone, c.excluded)}`}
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
                  <SearchPanel
                    search={search}
                    onSearch={setSearch}
                    facetsReady={!!facets}
                    sections={
                      facets && (
                        <PieceFilterSections
                          facets={facets}
                          filters={filters}
                          onChange={setFilters}
                        />
                      )
                    }
                  />
                )}
              </div>
            </section>
            {addedSection}
            {isNew ? null : listedHidden.length === 0 ? (
              <p className={`${sectionTitle} !text-ink-muted`}>No hidden pieces</p>
            ) : (
              hiddenSection
            )}
          </>
        ) : (
          <>
            {addedSection}
            {/* A manual binder hides only pieces of a book it holds, so it
                shows the list only when something is hidden. */}
            {listedHidden.length > 0 && hiddenSection}
          </>
        )}
      </div>
    </Modal>
  )
}

// The search and the Filter Drawer's sections, in place (counts over the
// whole library, the search included). Its search field takes focus when
// the panel opens.
function SearchPanel({
  search,
  onSearch,
  facetsReady,
  sections,
}: {
  search: string
  onSearch: (v: string) => void
  facetsReady: boolean
  sections: ReactNode
}) {
  const searchId = useId()
  return (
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
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Any title, composer or book"
            className="w-full rounded-md border border-border bg-paper-raised py-2 pr-3 pl-9 text-sm text-ink"
          />
        </div>
      </div>
      {facetsReady ? sections : <p className="py-3 text-sm text-ink-soft">Loading…</p>}
    </div>
  )
}

// The footer's "More" menu: a smart binder's two one-way actions, away from
// Save. Arrow keys move through it; Escape closes the menu first.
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

// Search the library for a piece to add individually: each result shows its
// title and composer, and "Hidden: Show again" for one hidden here (adding
// shows it again). The list sits under the field, inside the window, so its
// edges never clip it; arrow keys move through it, Enter adds and keeps the
// field ready for the next, Escape clears the search first.
function AddPieceField({
  exclude,
  hidden,
  viaBook,
  excludeBooks,
  onAdd,
  onAddBook,
}: {
  exclude: Set<number>
  hidden: number[]
  /** Pieces already in through a book: offered, and marked so. */
  viaBook: number[]
  excludeBooks: number[]
  onAdd: (p: BinderPieceSummary) => void
  onAddBook: (b: BinderBookSummary) => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const debounced = useDebouncedValue(query.trim())
  const listId = useId()
  const { data } = useQuery({
    queryKey: ['pieces', 'binder-add', debounced],
    queryFn: () => searchPieces({ query: debounced, limit: 8 }),
    enabled: debounced !== '',
    placeholderData: keepPreviousData,
  })
  // Books on top (2A of https://claude.ai/artifact/C8dxKce6gUHgRDU33QoAWD):
  // up to two matching books, then pieces, in one list.
  const { data: bookData } = useQuery({
    queryKey: ['books', 'binder-add', debounced],
    queryFn: () => listBooks({ query: debounced, limit: 4 }),
    enabled: debounced !== '',
    placeholderData: keepPreviousData,
  })
  const bookResults: BinderBookSummary[] = (debounced ? (bookData ?? []) : [])
    .filter((b) => !excludeBooks.includes(b.id))
    .slice(0, 2)
    .map((b) => ({
      id: b.id,
      title: b.bookTitle,
      pieceCount: b.pieceCount,
      coverHash: (b.hasCustomCover ? b.coverImageHash : null) ?? b.fileHash ?? '',
    }))
  const pieceResults = (debounced ? (data ?? []) : []).filter((p) => !exclude.has(p.id)).slice(0, 6)
  const results = [
    ...bookResults.map((b) => ({ kind: 'book' as const, book: b })),
    ...pieceResults.map((p) => ({ kind: 'piece' as const, piece: p })),
  ]
  function pick(i: number) {
    const r = results[i]
    if (!r) return
    if (r.kind === 'book') onAddBook(r.book)
    else
      onAdd({
        id: r.piece.id,
        title: r.piece.title,
        composer: r.piece.composer.values[0]?.name ?? '',
      })
    setQuery('')
    setActive(0)
  }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    } else if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault()
      setActive((a) => (a + 1) % results.length)
    } else if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault()
      setActive((a) => (a - 1 + results.length) % results.length)
    } else if (event.key === 'Enter' && !event.shiftKey && results.length) {
      event.preventDefault()
      pick(active)
    }
  }
  return (
    <div className="mt-1 flex flex-col gap-1">
      <div className="relative">
        <IconSearch
          size={16}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
        />
        <input
          type="text"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder="Add a piece or book…"
          aria-label="Add a piece or book"
          className="w-full rounded-md border border-border bg-paper-raised py-2 pr-3 pl-9 text-sm text-ink"
        />
      </div>
      {results.length > 0 && (
        <div id={listId} role="listbox" className="flex flex-col">
          {results.map((r, i) => (
            <button
              key={r.kind === 'book' ? `book-${r.book.id}` : r.piece.id}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(i)}
              className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-ink ${
                i === active ? 'bg-paper-hover' : ''
              }`}
            >
              {r.kind === 'book' ? (
                <>
                  <BookMiniCover book={r.book} />
                  <span className="min-w-0 flex-1 truncate">
                    {r.book.title}
                    <span className="text-ink-soft">
                      {' '}
                      — book • {r.book.pieceCount} {r.book.pieceCount === 1 ? 'piece' : 'pieces'}
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate">
                    {r.piece.title}
                    {r.piece.composer.values[0] && (
                      <span className="text-ink-soft"> — {r.piece.composer.values[0].name}</span>
                    )}
                  </span>
                  {hidden.includes(r.piece.id) ? (
                    <span className="shrink-0 text-xs font-medium text-accent">
                      Hidden: Show again
                    </span>
                  ) : (
                    viaBook.includes(r.piece.id) && (
                      <span className="shrink-0 text-xs text-ink-muted">Added via its book</span>
                    )
                  )}
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// A book's tiny cover in Edit Binder's rows and search results: its own
// cover image, else its first page; a blank page for a book with neither.
function BookMiniCover({ book }: { book: BinderBookSummary | undefined }) {
  const version = useThumbnailVersion()
  if (!book?.coverHash)
    return (
      <span
        aria-hidden="true"
        className="h-5 w-[15px] shrink-0 rounded-[2px] border border-border bg-paper-sunken"
      />
    )
  return (
    <img
      ref={cancelImageOnUnmount}
      src={getBookCoverUrl(book.id, version(book.coverHash))}
      alt=""
      aria-hidden="true"
      className="h-5 w-[15px] shrink-0 rounded-[2px] border border-border object-cover object-top"
    />
  )
}
