import { useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import {
  IconFilter,
  IconFilterFilled,
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconHeartFilled,
  IconLayoutGrid,
  IconLayoutGridFilled,
  IconLayoutList,
  IconLayoutListFilled,
  IconMinus,
  IconMusic,
  IconPlus,
  IconSearch,
  IconSlash,
  IconX,
} from '@tabler/icons-react'
import { useMockupTitle } from '../lib/useMockupTitle'
import { PracticeStatusIcon } from '../components/PracticeStatusIcon'
import { WIDE_CONTENT_MAX_W } from '../lib/layout'
import { PageToolbarPortal } from '../components/PageToolbarSlot'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { EmptyState } from '../components/EmptyState'
import { noMatchMessage, type EmptyMessage } from '../lib/emptyMessages'
import { useShortcutBlocker, useShortcuts, FILTERS_KEY, type Shortcut } from '../lib/shortcuts'
import { filterChipClass, filterChipRemoveClass } from '../lib/filterChips'
import { PageRangeSlider } from '../components/PageRangeSlider'
import { PIECES, type MockPiece } from './mockLibraryPieces'
import {
  mockFilterTone,
  KEY_OPTIONS,
  INSTRUMENT_OPTIONS,
  SHEET_TYPE_OPTIONS,
  USER_TAG_OPTIONS,
  STATUS_OPTIONS,
  matchesFiltersExcept,
  countMatching,
  countTag,
  countStatus,
  countFavorite,
  countBookless,
  countHasAnnotations,
  countHasImslp,
  dimensionState,
  setDimensionState,
  EMPTY_FILTERS,
  activeFilterCount,
  pieceMatches,
  filterChipEntries,
  clearFilter,
  type TriState,
  type FilterState,
} from './mockLibraryFilters'
import { inPageRange } from '../lib/pageRange'

// ---------------------------------------------------------------------
// DESIGN MOCKUP — Piece Library sort/filter (Option B, "Filter Drawer",
// picked from a 4-option comparison — the option that ages best once
// more facets show up later, e.g. a future custom-fields feature, design
// doc §13, without ever crowding the toolbar).
// Not wired to the API — the piece list below is a fixed local fixture,
// and cards aren't real links (same convention as BooksLibrarySample.tsx).
//
// The real Piece Library toolbar (components/PieceBrowseView.tsx) has
// since been built out to match this mockup's own Filters button + drawer
// + Sort control, via the shared LibraryToolbar/PieceFilterDrawer/
// SortControl components — kept as a standing design reference now that
// the real page mirrors it.
//
// Facet counts are live/faceted, matching the real backend
// (internal/handlers/facets.go): matchesFiltersExcept below is the
// mockup's own client-side port of the real backend's combineClauses
// "every OTHER active filter, never your own selection" rule, kept
// behaviorally in sync per this app's standing mockup-parity convention
// even though this fixture has no real backend to call.
// ---------------------------------------------------------------------

// Stands in for a real page thumbnail (getPieceThumbnailUrl) — same
// landscape 180:132 staff-line placeholder convention as
// BookDetailsSample.tsx's SheetThumb, just proportioned to match
// PieceGridCard's own aspect-[180/132] instead of a book cover's 2:3.
function PieceThumb({ seed }: { seed: number }) {
  const staffYs = [22, 40, 58, 76]
  const hue = (seed * 47) % 360
  return (
    <svg
      viewBox="0 0 180 132"
      preserveAspectRatio="none"
      className="h-full w-full"
      aria-hidden="true"
    >
      <rect width="180" height="132" fill={`hsl(${hue} 22% 94%)`} />
      {staffYs.map((y) => (
        <g key={y}>
          {Array.from({ length: 5 }, (_, i) => (
            <line
              key={i}
              x1="14"
              y1={y + i * 3.4}
              x2="166"
              y2={y + i * 3.4}
              stroke="#3a342c"
              strokeWidth="0.8"
              opacity="0.55"
            />
          ))}
        </g>
      ))}
    </svg>
  )
}

// Field and direction as two separate controls (chosen from a 4-option
// comparison — this one over two adjacent dropdowns or one
// combined "Title A–Z"/"Title Z–A" list: most compact, and a single
// icon toggle for a binary choice fits this app's device-aware "buttons
// over menus" convention better than a second dropdown would).
const SORT_FIELDS = ['Date Added', 'Title', 'Composer', 'Year Written'] as const
export type SortField = (typeof SORT_FIELDS)[number]
export type SortDirection = 'asc' | 'desc'

// What each direction actually means depends on the field — "ascending"
// on a title is A→Z, but on Date Added it's oldest-first. Centralized
// here so the toggle button's label/aria-text and the sort comparator
// below can't drift apart on what "ascending" is supposed to mean for a
// given field. Year Written uses "Earliest/Latest first" rather than
// "Oldest/Newest first" — that pair is reserved for Date Added, which is
// about when the piece was added to the library, not when it was
// composed — matching the real page's own DIRECTION_LABEL
// (PieceBrowseView.tsx) and BooksPage.tsx's existing yearWritten wording.
const DIRECTION_LABEL: Record<SortField, Record<SortDirection, string>> = {
  'Date Added': { asc: 'Oldest first', desc: 'Newest first' },
  Title: { asc: 'A to Z', desc: 'Z to A' },
  Composer: { asc: 'A to Z', desc: 'Z to A' },
  'Year Written': { asc: 'Earliest first', desc: 'Latest first' },
}

// One fused, segmented button — same shared-pill
// structure as Piece Details' own Download PDF split button
// (PiecePage.tsx: a div.flex.overflow-hidden.rounded-md wrapping two
// segments joined by a border-l divider, with the dropdown panel
// positioned off a separate outer `relative` wrapper so overflow-hidden
// on the inner pill can't clip it — see that file's own comment on why
// the positioning context has to live one level up). Roles are the
// reverse of Download PDF's: there, the text
// segment is the primary action (a real download link) and the icon
// segment opens a menu of alternatives. Here, the text segment (the
// field name) is what opens the menu — field is the choice with more
// than two options, the one that actually needs a listbox — while the
// icon segment is a plain, no-menu toggle button, since direction is
// only ever two states.
function SortControl({
  field,
  direction,
  onFieldChange,
  onDirectionToggle,
  triggerRef,
}: {
  field: SortField
  direction: SortDirection
  onFieldChange: (v: SortField) => void
  onDirectionToggle: () => void
  triggerRef?: Ref<HTMLButtonElement>
}) {
  const [open, setOpen] = useState(false)
  useShortcutBlocker(open)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const directionLabel = DIRECTION_LABEL[field][direction]

  function openMenu() {
    const i = SORT_FIELDS.indexOf(field)
    setHighlightedIndex(i >= 0 ? i : 0)
    setOpen(true)
  }
  function select(opt: SortField) {
    onFieldChange(opt)
    setOpen(false)
  }
  // Field segment's own keyboard nav — same pattern as SingleSelect.tsx
  // (ArrowUp/Down opens seeded at the current value or cycles the
  // highlighted row with wrap, Enter/Space picks it), per this app's
  // standing dropdown-keyboard-nav rule (CLAUDE.md > Frontend). The
  // direction segment doesn't need an equivalent — it's a plain <button>,
  // which already gets Space/Enter activation for free, the same reason
  // a real listbox needs this handling and a binary toggle doesn't.
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) openMenu()
      else setHighlightedIndex((i) => (i + 1) % SORT_FIELDS.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openMenu()
      else setHighlightedIndex((i) => (i - 1 + SORT_FIELDS.length) % SORT_FIELDS.length)
    } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === ' ') {
      if (open) {
        event.preventDefault()
        select(SORT_FIELDS[highlightedIndex])
      }
    } else if (event.key === 'Escape' && open) {
      setOpen(false)
    }
  }

  return (
    // min-w-0 down the chain, as SortControl.tsx: the name shortens with an
    // ellipsis on the narrowest phones instead of overflowing.
    <div className="relative min-w-0">
      <div className="flex overflow-hidden rounded-md border border-border bg-paper-raised">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => (open ? setOpen(false) : openMenu())}
          onKeyDown={handleKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="flex min-w-0 cursor-pointer items-center gap-1.5 px-3 py-2 text-sm text-ink hover:bg-paper-hover"
        >
          <span className="truncate">{field}</span>
          <IconChevronDown size={14} className="shrink-0 text-ink-faint" />
        </button>
        <button
          type="button"
          onClick={onDirectionToggle}
          aria-label={`Sort direction: ${directionLabel}. Click to reverse.`}
          title={directionLabel}
          className="flex shrink-0 cursor-pointer items-center justify-center border-l border-border px-2.5 py-2 text-ink hover:bg-paper-hover"
        >
          {direction === 'asc' ? <IconArrowUp size={16} /> : <IconArrowDown size={16} />}
        </button>
      </div>
      {open && (
        <div className="absolute right-0 z-10 mt-1 w-full min-w-[150px] overflow-hidden rounded-md border border-border bg-paper-raised py-1 shadow-lg">
          {SORT_FIELDS.map((opt, index) => (
            <button
              key={opt}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(opt)}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover ${
                index === highlightedIndex ? 'bg-paper-hover' : ''
              }`}
            >
              {opt}
              {opt === field && (
                <IconCheck size={14} stroke={2.5} className="shrink-0 text-accent" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// The Filter Drawer's sections (Show only, Your Tags, Practice Status, Sheet
// Type, Instrument, Pages, Key), with their exclude/include controls and live
// counts over `universe`. The drawer shows them; so does the Binder Details
// mockup's Edit Binder, for a smart binder's filters.
export function FilterFacets({
  universe,
  filters,
  query,
  onChange,
}: {
  universe: MockPiece[]
  filters: FilterState
  query: string
  onChange: (next: FilterState) => void
}) {
  return (
    <>
      {/* Moved to the top — these two are whole-library
          toggles, not a facet you narrow down within, so they read
          better as the first thing you see rather than buried after
          five scrollable option lists. Rendered as FacetRows (with
          live counts) rather than the plain checkbox+label Favorites
          used before, for the same reason every other option in this
          drawer shows a count — "Bookless pieces (3)" tells you
          whether it's worth checking before you check it. */}
      <FacetSection title="Show only">
        <FacetRow
          label="Favorites"
          count={countFavorite(universe, filters, query)}
          state={filters.favorite}
          onChange={(next) => onChange({ ...filters, favorite: next })}
        />
        <FacetRow
          label="Bookless pieces"
          count={countBookless(universe, filters, query)}
          state={filters.bookless}
          onChange={(next) => onChange({ ...filters, bookless: next })}
        />
        <FacetRow
          label="Has IMSLP number"
          count={countHasImslp(universe, filters, query)}
          state={filters.hasImslpNumber}
          onChange={(next) => onChange({ ...filters, hasImslpNumber: next })}
        />
        <FacetRow
          label="Has annotations"
          count={countHasAnnotations(universe, filters, query)}
          state={filters.hasAnnotations}
          onChange={(next) => onChange({ ...filters, hasAnnotations: next })}
        />
      </FacetSection>

      <FacetSection title="Your Tags">
        {USER_TAG_OPTIONS.map((v) => (
          <FacetRow
            key={v}
            label={v}
            count={countTag(universe, v, filters, query)}
            state={dimensionState(filters.userTags, v)}
            onChange={(next) =>
              onChange({ ...filters, userTags: setDimensionState(filters.userTags, v, next) })
            }
          />
        ))}
      </FacetSection>

      <FacetSection title="Practice Status">
        {STATUS_OPTIONS.map((v) => (
          <FacetRow
            key={v}
            label={v}
            count={countStatus(universe, v, filters, query)}
            state={dimensionState(filters.status, v)}
            onChange={(next) =>
              onChange({ ...filters, status: setDimensionState(filters.status, v, next) })
            }
          />
        ))}
      </FacetSection>

      <FacetSection title="Sheet Type">
        {SHEET_TYPE_OPTIONS.map((v) => (
          <FacetRow
            key={v}
            label={v}
            count={countMatching(universe, 'sheetType', v, filters, query)}
            state={dimensionState(filters.sheetType, v)}
            onChange={(next) =>
              onChange({ ...filters, sheetType: setDimensionState(filters.sheetType, v, next) })
            }
          />
        ))}
      </FacetSection>

      <FacetSection title="Instrument">
        {INSTRUMENT_OPTIONS.map((v) => (
          <FacetRow
            key={v}
            label={v}
            count={countMatching(universe, 'instrument', v, filters, query)}
            state={dimensionState(filters.instrument, v)}
            onChange={(next) =>
              onChange({
                ...filters,
                instrument: setDimensionState(filters.instrument, v, next),
              })
            }
          />
        ))}
      </FacetSection>

      {/* Pages (design A of https://claude.ai/artifact/2uohZcztpi3ajke7bsZCrP):
          shown pages, 1 to 12+, with how many pieces the range holds
          under every other filter. */}
      <FacetSection title="Pages">
        <PageRangeSlider
          value={filters.pages}
          onChange={(pages) => onChange({ ...filters, pages })}
          count={
            universe.filter(
              (p) =>
                inPageRange(p.pageCount, filters.pages) &&
                matchesFiltersExcept(p, filters, 'pages', query),
            ).length
          }
        />
      </FacetSection>

      <FacetSection title="Key">
        {KEY_OPTIONS.map((k) => (
          <FacetRow
            key={k}
            label={k}
            count={countMatching(universe, 'key', k, filters, query)}
            state={dimensionState(filters.key, k)}
            onChange={(next) =>
              onChange({ ...filters, key: setDimensionState(filters.key, k, next) })
            }
          />
        ))}
      </FacetSection>
    </>
  )
}

function FilterDrawer({
  universe,
  open,
  filters,
  query,
  onChange,
  onClose,
  onClear,
}: {
  universe: MockPiece[]
  open: boolean
  filters: FilterState
  query: string
  onChange: (next: FilterState) => void
  onClose: () => void
  onClear: () => void
}) {
  useEscapeToClose(open, onClose, FILTERS_KEY)
  return (
    <>
      {/* Same backdrop/slide mechanics as MobileNavDrawer (components/
          MobileNav.tsx), mirrored to the right edge instead of the left —
          fixed inset-0 backdrop with an opacity transition, fixed aside
          with a translate-x transition, so this reads as the same drawer
          language the app already has for its mobile nav, not a new one. */}
      <div
        aria-hidden={!open}
        className={`fixed inset-0 z-40 bg-scrim/40 backdrop-blur-[1px] transition-[opacity,visibility] duration-200 ${
          open ? 'opacity-100' : 'pointer-events-none invisible opacity-0'
        }`}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-label="Filters"
        className={`fixed inset-y-0 right-0 z-50 flex w-80 max-w-[88vw] flex-col border-l border-border bg-paper-raised shadow-xl transition-[translate,visibility] duration-200 ${
          open ? 'translate-x-0' : 'invisible translate-x-full'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3.5">
          <h2 className="font-display text-base font-medium text-ink">Filters</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="flex size-8 cursor-pointer items-center justify-center rounded-md text-ink-soft hover:bg-paper-hover hover:text-ink"
          >
            <IconX size={18} />
          </button>
        </div>

        <p className="shrink-0 border-b border-border px-4 py-2.5 text-xs leading-snug text-ink-soft">
          Included options within a section combine with{' '}
          <span className="font-medium text-ink">or</span> — checking two keys, for example, matches
          pieces in either. Different sections, and any excluded option, must all match.
        </p>

        <div className="flex-1 overflow-y-auto px-4 py-2">
          <FilterFacets universe={universe} filters={filters} query={query} onChange={onChange} />
        </div>

        {/* Just Clear now — live update means there's no
            "commit" step left for an Apply/Show-results button to do;
            results already reflect every checkbox the instant it's
            clicked. Clear stays because it's still a real time-saver over
            unchecking everything one at a time. */}
        <div className="flex shrink-0 items-center border-t border-border px-4 py-3.5">
          <button
            type="button"
            onClick={onClear}
            className="w-full cursor-pointer rounded-md border border-border bg-paper-raised px-3 py-2 text-sm font-medium text-ink hover:bg-paper-hover"
          >
            Clear all filters
          </button>
        </div>
      </aside>
    </>
  )
}

function FacetSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border py-3 last:border-b-0">
      {title && (
        <p className="mb-1.5 text-xs font-semibold tracking-wide text-ink-soft uppercase">
          {title}
        </p>
      )}
      <div className="flex flex-col">{children}</div>
    </div>
  )
}

function FacetRow({
  label,
  count,
  state,
  onChange,
}: {
  label: string
  count: number
  state: TriState
  onChange: (next: TriState) => void
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-md px-1 py-1.5 text-sm text-ink">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="text-xs text-ink-soft tabular-nums">{count}</span>
      <TriStateControl state={state} onChange={onChange} label={label} />
    </div>
  )
}

// Three real buttons, not one cycling toggle — a segmented control always
// shows all its own options at once (unlike the grid/list view toggle,
// which only ever needs 2), so a state is always one click away regardless
// of which of the other two is currently active, not buried behind however
// many clicks a cycle puts between them. Same bordered-pill shell the
// grid/list view toggle and SortControl.tsx already use (rounded-md border
// p-0.5, each segment its own rounded button), sized down (size-6/14px
// icons vs. their size-8/16px) to stay compact repeated down a long facet
// list. Exclude's red is the same text-danger this app already uses for
// every other destructive/negative affordance (delete buttons, validation
// errors) — extended here to "removes results" rather than "removes data,"
// which reads as the same family of action (this option makes something
// go away) even though nothing is actually deleted.
function TriStateControl({
  state,
  onChange,
  label,
}: {
  state: TriState
  onChange: (next: TriState) => void
  label: string
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-border p-0.5">
      <button
        type="button"
        onClick={() => onChange('exclude')}
        aria-label={`Exclude ${label}`}
        aria-pressed={state === 'exclude'}
        className={`flex size-6 cursor-pointer items-center justify-center rounded ${
          state === 'exclude'
            ? 'bg-danger-soft text-danger'
            : 'text-ink-soft hover:bg-paper-hover hover:text-ink'
        }`}
      >
        <IconMinus size={14} />
      </button>
      <button
        type="button"
        onClick={() => onChange('neutral')}
        aria-label={`Clear ${label} filter`}
        aria-pressed={state === 'neutral'}
        className={`flex size-6 cursor-pointer items-center justify-center rounded ${
          state === 'neutral'
            ? 'bg-paper-hover text-ink'
            : 'text-ink-soft hover:bg-paper-hover hover:text-ink'
        }`}
      >
        <IconSlash size={14} />
      </button>
      <button
        type="button"
        onClick={() => onChange('include')}
        aria-label={`Include ${label}`}
        aria-pressed={state === 'include'}
        className={`flex size-6 cursor-pointer items-center justify-center rounded ${
          state === 'include'
            ? 'bg-accent-soft text-accent'
            : 'text-ink-soft hover:bg-paper-hover hover:text-ink'
        }`}
      >
        <IconPlus size={14} />
      </button>
    </div>
  )
}

// id doubles as a stand-in for "date added" — this fixture has no real
// timestamp field, and PIECES is already in insertion order, so a higher
// id is a later addition, same as a real piece's own id would be.
function sortPieces(pieces: MockPiece[], field: SortField, direction: SortDirection): MockPiece[] {
  const sorted = [...pieces]
  if (field === 'Title') sorted.sort((a, b) => a.title.localeCompare(b.title))
  else if (field === 'Composer') sorted.sort((a, b) => a.composer.localeCompare(b.composer))
  else if (field === 'Year Written') {
    // Blank years always trail, regardless of direction — the real
    // backend's own pieceSortColumns (internal/handlers/search.go) applies
    // this same direction-invariant rule so a year-less piece doesn't jump
    // to the front of an ascending sort.
    const withYear = sorted.filter((p) => p.yearWritten !== '')
    const withoutYear = sorted.filter((p) => p.yearWritten === '')
    withYear.sort((a, b) => Number(a.yearWritten) - Number(b.yearWritten))
    if (direction === 'desc') withYear.reverse()
    return [...withYear, ...withoutYear]
  } else sorted.sort((a, b) => a.id - b.id)
  if (direction === 'desc') sorted.reverse()
  return sorted
}

// Real TagPills.tsx order/content, ported by hand (no shared import —
// every mockup route in this codebase is deliberately self-contained,
// same convention BookDetailsSample.tsx's own port of this component
// follows). Adapted for this fixture's singular key/instrument fields
// (MockPiece has one key and one instrument, not the real Piece's
// many-to-many arrays) — still renders through the same merged-pill-with-
// music-icon treatment a real single-key piece would get.
function MockTagPills({ piece }: { piece: MockPiece }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <span className="flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
        <PracticeStatusIcon status={piece.practiceStatus} size={11} className="shrink-0" />
        {piece.practiceStatus}
      </span>
      {piece.userTags.map((tag) => (
        <span
          key={tag}
          className="rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent"
        >
          {tag}
        </span>
      ))}
      <span className="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-soft">
        <IconMusic size={11} className="shrink-0" />
        <span className="truncate">{piece.key}</span>
      </span>
      <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-ink-soft">
        {piece.sheetType}
      </span>
      <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-ink-soft">
        {piece.instrument}
      </span>
    </div>
  )
}

// Real PageCycleControl.tsx, ported by hand — same "renders nothing at
// pageCount <= 1" rule (the common single-page-upload case), same
// disabled-not-wrapping behavior at the first/last page.
function MockPageCycleControl({
  page,
  pageCount,
  onChange,
}: {
  page: number
  pageCount: number
  onChange: (page: number) => void
}) {
  if (pageCount <= 1) return null
  return (
    <div className="flex items-center gap-1 text-ink-soft">
      <button
        type="button"
        onClick={() => page > 1 && onChange(page - 1)}
        disabled={page <= 1}
        aria-label="Previous page"
        className="flex size-6 cursor-pointer items-center justify-center rounded hover:bg-accent-soft hover:text-accent disabled:opacity-30"
      >
        <IconChevronLeft size={16} />
      </button>
      <span className="text-xs tabular-nums">
        {page} / {pageCount}
      </span>
      <button
        type="button"
        onClick={() => page < pageCount && onChange(page + 1)}
        disabled={page >= pageCount}
        aria-label="Next page"
        className="flex size-6 cursor-pointer items-center justify-center rounded hover:bg-accent-soft hover:text-accent disabled:opacity-30"
      >
        <IconChevronRight size={16} />
      </button>
    </div>
  )
}

// One row = one piece of local state (the currently-shown page), same
// reason PieceListCard.tsx is its own component and not inlined in a
// .map() — a hook can't live inside a loop callback.
function PieceListRow({ piece }: { piece: MockPiece }) {
  const [page, setPage] = useState(1)
  return (
    <div className="flex w-full cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-paper-raised p-3 text-left transition-colors hover:border-accent">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex min-w-0 items-center gap-1.5 font-display text-lg font-medium text-ink">
            <span className="truncate">{piece.title}</span>
            {piece.favorite && (
              <span className="shrink-0 text-accent">
                <IconHeartFilled size={13} />
              </span>
            )}
          </p>
          <p className="text-sm text-ink-soft">{piece.composer}</p>
        </div>
        {/* 134×84 box, matching PieceListCard's real <img> sizing exactly
            (h-[84px] w-auto, object-contain — no forced crop) — the
            placeholder SVG's own 180:132 ratio at 84px tall computes to
            ~114.5px wide, so the box is sized to that rather than the
            full 134px column, same as a real narrower-than-180:132 scan
            wouldn't fill the column either. */}
        <div className="flex w-[134px] shrink-0 justify-center">
          <div className="h-[84px] w-[114.5px] overflow-hidden rounded-md border border-border">
            <PieceThumb seed={piece.id} />
          </div>
        </div>
      </div>
      <div className="mt-2 flex items-center border-t border-border pt-2">
        <MockTagPills piece={piece} />
        <div className="ml-auto flex w-[134px] shrink-0 justify-center">
          <MockPageCycleControl page={page} pageCount={piece.pageCount} onChange={setPage} />
        </div>
      </div>
    </div>
  )
}

type ViewMode = 'grid' | 'list'

// The library view itself (toolbar, chips, cards, Filter Drawer), shared by
// this mockup and the Binder Details mockup, which passes its binder's pieces,
// a header for above the cards and its own empty and no-match wording.
export function MockLibraryView({
  universe = PIECES,
  searchPlaceholder = 'Search your library…',
  shortcutTitle = 'Library',
  extraShortcuts = [],
  header,
  emptyAll,
  noMatch,
  ofTotal = false,
  showCountLine = true,
  initialSort = { field: 'Date Added', direction: 'desc' },
  onSortChange,
}: {
  universe?: MockPiece[]
  searchPlaceholder?: string
  shortcutTitle?: string
  extraShortcuts?: Shortcut[]
  // Rendered at the top of the scrolling area, above the cards.
  header?: ReactNode
  // Shown when `universe` itself is empty.
  emptyAll?: EmptyMessage
  // Overrides the no-match message for a search or filter that finds nothing.
  noMatch?: (query: string, hasFilters: boolean) => EmptyMessage
  // The chip row's count reads "12 of 48 pieces".
  ofTotal?: boolean
  showCountLine?: boolean
  initialSort?: { field: SortField; direction: SortDirection }
  // Told every sort change, so a page can remember it (Binder Details does, per binder).
  onSortChange?: (sort: { field: SortField; direction: SortDirection }) => void
}) {
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [sortField, setSortField] = useState<SortField>(initialSort.field)
  const [sortDirection, setSortDirection] = useState<SortDirection>(initialSort.direction)
  function changeSortField(field: SortField) {
    setSortField(field)
    onSortChange?.({ field, direction: sortDirection })
  }
  function reverseSort() {
    const direction = sortDirection === 'asc' ? 'desc' : 'asc'
    setSortDirection(direction)
    onSortChange?.({ field: sortField, direction })
  }
  const [drawerOpen, setDrawerOpen] = useState(false)
  // Same keyboard shortcuts as the real LibraryToolbar.tsx (lib/shortcuts.ts).
  const searchRef = useRef<HTMLInputElement>(null)
  const sortTriggerRef = useRef<HTMLButtonElement>(null)
  useShortcuts(
    [
      { key: '/', label: 'Search (tap)', run: () => searchRef.current?.focus() },
      {
        key: 'v',
        label: 'Toggle grid / list view',
        run: () => setViewMode((m) => (m === 'grid' ? 'list' : 'grid')),
      },
      { key: FILTERS_KEY, label: 'Filters', run: () => setDrawerOpen(true) },
      {
        key: 'o',
        label: 'Sort by…',
        run: () => {
          sortTriggerRef.current?.focus()
          sortTriggerRef.current?.click()
        },
      },
      {
        key: 'r',
        label: 'Reverse the sort',
        run: reverseSort,
      },
      ...extraShortcuts,
    ],
    { title: shortcutTitle },
  )
  // Live update, not draft-then-"Show results". Every checkbox writes straight to
  // appliedFilters, no separate draft state — results, the pill row, and
  // the Filters badge count all update the instant a box is checked,
  // matching the app's existing "no Apply button" search-as-you-type
  // convention. One real cost worth remembering once this is wired to
  // the real backend: search-as-you-type debounces its query (design doc
  // §11), and this should too — toggling several boxes in quick
  // succession would otherwise fire a real request per click.
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS)

  const filtered = universe.filter(
    (p) =>
      pieceMatches(p, appliedFilters) &&
      (!query.trim() || p.title.toLowerCase().includes(query.trim().toLowerCase())),
  )
  const pieces = sortPieces(filtered, sortField, sortDirection)
  const activeCount = activeFilterCount(appliedFilters)

  const pillEntries = filterChipEntries(appliedFilters)
  function clearAppliedFilter(field: keyof FilterState, value?: string) {
    setAppliedFilters((f) => clearFilter(f, field, value))
  }

  return (
    <>
      {/* z-20, matching the real PieceBrowseView.tsx fix — the
          grid's practice-status badge is z-10 with no positioned ancestor
          of its own, so it ties with (and DOM-order-wins over) a z-10
          toolbar during scroll. */}
      <PageToolbarPortal>
        <div className="border-b border-border bg-paper">
          {/* Capped to the same width as the content grid below, not
            full-bleed — view toggle / search / Filters+Sort would
            otherwise spread across the full remaining width, drifting
            away from the (already-capped) card grid underneath.
            Left–center–right via a real grid, not flex: the left and
            right groups are different widths (toggle vs. Filters+Sort),
            so flex's justify-between would leave Search off-center.

            Column sizing, current state: toggle is `auto` (simple
            icon-pair content, sizes accurately) and Filters+Sort is an
            exact directly-measured px value per label-visibility tier
            (`211px`/`255px`, "Filters" being icon-only vs. full-text) —
            both non-flexible, deliberately. Only Search's own column is
            `1fr`, absorbing 100% of any leftover row width; its wrapper's
            own `max-w-xl` caps how wide it actually renders, and
            `justify-self-center` centers it within its (possibly much
            wider) track once leftover space exceeds that cap. This
            specific split (one real `1fr` column, two rigid ones) is
            deliberate, not incidental — an earlier version gave
            Filters+Sort its own `minmax(Npx,1fr)` too, which let it claim
            leftover space independently of the toggle's own `1fr` share
            rather than the two splitting it evenly, silently drifting
            Filters rightward as the viewport widened (measured directly:
            the gap before Filters grew from 22px to 367px while the gap
            after the toggle stayed a flat 12px the whole time — a real
            bug, not intended). The two fixed floor
            values are the *exact* measured content width (plus ~1px),
            not a padded guess — an earlier ~10px safety margin was
            itself the source of a small constant (not growing) gap in
            front of Filters even below Search's cap, where the row's
            uniform gap-3 should be the only spacing.

            This design's growing-but-symmetric gap around Search (once
            it's at its 576px cap and the bar has more room than the
            toolbar's content needs) is the intended behavior, not a bug:
            the toolbar stays capped+centered as a
            whole (matching the content grid), Search likewise centers
            within it, and toggle/Filters+Sort stay pinned to their own
            sides. `searchWidth` grows continuously as the viewport
            widens (reaching 576 by ~1200px and holding), never jumping
            at a breakpoint — confirmed via a full 640–1920px sweep.

            The icon-only Filters button carries an explicit `h-[38px]`
            rather than padding-driven auto-height — that's the real
            shared height every neighbor in this row renders at (toggle
            and Sort control both wrap their inner buttons in their own
            bordered shell, adding 2px beyond the 36px those inner buttons
            report on their own), measured directly rather than assumed
            from the padding recipe alone.

            Below `sm:`, 2 explicit grid rows instead of a plain
            single-column stack — toggle and Filters+Sort
            share the first row (still left/right-aligned), Search alone
            spans both columns below. "Filters" shows its full text label
            here too (this row has no Search competing for its space, and
            a real sweep down to 350px confirmed the full label fits at
            every real target width down to the 375px phone minimum) —
            hidden again only in the squeezed `sm:`–`2xl:` band where
            Search *does* share the row, and back once `2xl:` gives
            everything room again. `2xl:` (1536px) stands in for this
            app's actual measured ~1400px problem threshold — a custom
            `min-[1400px]:` arbitrary breakpoint was tried first, but
            doesn't reliably sort against a *named* one (`sm:`) in this
            project's Tailwind build (verified in the compiled
            stylesheet: the arbitrary rule landed *before* `sm:`'s in
            source order, so `sm:` silently won past both thresholds).
            Two real named breakpoints don't have that problem. */}
          <div className={`${WIDE_CONTENT_MAX_W} flex flex-col gap-3 p-4`}>
            {/* Option 2 (under review): Search centered on the toolbar itself.
                The middle track holds Search up to its 36rem cap and is
                filled first; the side tracks split what's left equally,
                each at least its own content (toggle; Filters + Sort). So
                on a wide window Search sits at the toolbar's true center
                whatever the sort label or filter badge, and a short label
                like "Title" leaves its spare room beside Filters only. */}
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(max-content,1fr)_minmax(0,36rem)_minmax(max-content,1fr)]">
              {/* Grid/list switch, design D — copy of components/ViewModeToggle.tsx. */}
              <div className="flex h-[38px] shrink-0 items-center gap-0.5 rounded-md border border-border bg-paper-raised p-[3px] col-start-1 row-start-1 justify-self-start sm:col-start-auto sm:row-start-auto">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`flex h-full w-8 cursor-pointer items-center justify-center rounded ${
                    viewMode === 'grid'
                      ? 'bg-paper-hover text-ink'
                      : 'text-ink-faint hover:text-ink'
                  }`}
                >
                  {viewMode === 'grid' ? (
                    <IconLayoutGridFilled size={16} />
                  ) : (
                    <IconLayoutGrid size={16} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  aria-pressed={viewMode === 'list'}
                  className={`flex h-full w-8 cursor-pointer items-center justify-center rounded ${
                    viewMode === 'list'
                      ? 'bg-paper-hover text-ink'
                      : 'text-ink-faint hover:text-ink'
                  }`}
                >
                  {viewMode === 'list' ? (
                    <IconLayoutListFilled size={16} />
                  ) : (
                    <IconLayoutList size={16} />
                  )}
                </button>
              </div>

              <div className="col-span-2 row-start-2 relative w-full justify-self-center sm:col-span-1 sm:row-start-auto sm:max-w-xl">
                <IconSearch
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft"
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full rounded-md border border-border bg-paper-raised py-2 pr-3 pl-9 text-sm text-ink"
                />
              </div>

              <div className="col-start-2 row-start-1 flex max-w-full min-w-0 items-center justify-self-end gap-3 sm:col-start-auto sm:row-start-auto">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Filters"
                  className={`flex h-[38px] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm ${
                    activeCount > 0
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-paper-raised text-ink hover:bg-paper-hover'
                  }`}
                >
                  {/* Solid while any filter is on, outline otherwise. */}
                  {activeCount > 0 ? <IconFilterFilled size={16} /> : <IconFilter size={16} />}
                  <span className="inline max-[389px]:hidden sm:hidden 2xl:inline">Filters</span>
                  {activeCount > 0 && (
                    <span className="flex size-4 items-center justify-center rounded-full bg-accent-fill text-[0.65rem] font-semibold text-white">
                      {activeCount}
                    </span>
                  )}
                </button>

                <SortControl
                  triggerRef={sortTriggerRef}
                  field={sortField}
                  direction={sortDirection}
                  onFieldChange={changeSortField}
                  onDirectionToggle={reverseSort}
                />
              </div>
            </div>

            {/* Shown while any filter or a search is active, opening with
                how many pieces match (PieceBrowseView.tsx asks the server;
                here it's the sample list's own length). */}
            {(pillEntries.length > 0 || query.trim() !== '') && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-medium tabular-nums text-ink-soft">
                  {ofTotal
                    ? `${pieces.length.toLocaleString()} of ${universe.length.toLocaleString()} ${universe.length === 1 ? 'piece' : 'pieces'}`
                    : `${pieces.length.toLocaleString()} ${pieces.length === 1 ? 'piece' : 'pieces'}`}
                </span>
                {pillEntries.map((entry) => {
                  const excluded = entry.state === 'exclude'
                  return (
                    <span
                      key={entry.field + (entry.value ?? '')}
                      className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass(mockFilterTone(entry.field), excluded)}`}
                    >
                      {excluded ? `Not ${entry.label}` : entry.label}
                      <button
                        type="button"
                        onClick={() => clearAppliedFilter(entry.field, entry.value)}
                        aria-label={`Remove ${excluded ? 'not ' : ''}${entry.label} filter`}
                        className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass(mockFilterTone(entry.field), excluded)}`}
                      >
                        <IconX size={11} />
                      </button>
                    </span>
                  )
                })}
                {pillEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAppliedFilters(EMPTY_FILTERS)}
                    className="cursor-pointer text-xs text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink"
                  >
                    Clear all
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </PageToolbarPortal>

      <div className={`${WIDE_CONTENT_MAX_W} flex-1 p-4`}>
        {header}

        {showCountLine && (
          <p className="mb-3 text-xs text-ink-soft tabular-nums">
            {pieces.length} {pieces.length === 1 ? 'piece' : 'pieces'}
          </p>
        )}

        {universe.length === 0 && emptyAll && <EmptyState {...emptyAll} />}
        {universe.length > 0 && pieces.length === 0 && (
          <EmptyState
            {...(noMatch
              ? noMatch(query, activeCount > 0)
              : noMatchMessage('pieces', query, activeCount > 0))}
          />
        )}

        {pieces.length > 0 && viewMode === 'grid' && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]">
            {pieces.map((piece) => (
              <div
                key={piece.id}
                className="flex cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-paper-raised text-left transition-colors hover:border-accent"
              >
                <div className="relative aspect-[180/132] w-full overflow-hidden border-b border-border bg-border">
                  <PieceThumb seed={piece.id} />
                  <span className="absolute bottom-2 left-2 z-10 flex max-w-[calc(100%-3rem)] items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
                    <PracticeStatusIcon
                      status={piece.practiceStatus}
                      size={11}
                      className="shrink-0"
                    />
                    <span className="truncate">{piece.practiceStatus}</span>
                  </span>
                </div>
                <div className="flex flex-col gap-1 p-3">
                  <p className="flex min-w-0 items-center gap-1.5 font-display text-sm font-medium text-ink">
                    <span className="truncate">{piece.title}</span>
                    {piece.favorite && (
                      <span className="shrink-0 text-accent">
                        <IconHeartFilled size={13} />
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-ink-soft">{piece.composer}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {pieces.length > 0 && viewMode === 'list' && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(576px,100%),768px))] justify-center gap-3">
            {pieces.map((piece) => (
              <PieceListRow key={piece.id} piece={piece} />
            ))}
          </div>
        )}

        {/* Spacing-only match for PieceBrowseView.tsx's own infinite-scroll
            sentinel — this mockup's fixture has no pagination to
            actually intersection-observe,
            but the real page's p-4 sentinel div still occupies this much
            space below the grid even at rest/empty, and skipping it left
            this mockup sitting noticeably tighter against the footer than
            the real page does). */}
        {pieces.length > 0 && <div className="p-4" />}
      </div>

      <FilterDrawer
        universe={universe}
        open={drawerOpen}
        filters={appliedFilters}
        query={query}
        onChange={setAppliedFilters}
        onClose={() => setDrawerOpen(false)}
        onClear={() => setAppliedFilters(EMPTY_FILTERS)}
      />
    </>
  )
}

export function PieceLibrarySample() {
  useMockupTitle('Piece Library')
  return (
    <div className="flex flex-1 flex-col">
      <div className="p-4 pb-0">
        <div className="rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
          Design mockup — <span className="font-medium text-ink">Piece Library sort/filter</span>.
          Option B (Filter Drawer) from the sort/filter comparison. Search, Filters, Sort, and the
          grid/list toggle are all genuinely interactive against the 10 fixture pieces below; cards
          aren't real links.
        </div>
      </div>

      <MockLibraryView />
    </div>
  )
}
