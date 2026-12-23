import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ANY_PAGES, isAnyPages, pageRangeText } from '../lib/pageRange'
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { IconX } from '@tabler/icons-react'
import { countPieces, getPieceFacets, searchPieces, type SearchPiecesParams } from '../api/pieces'
import { ApiError } from '../api/client'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { PieceGridCard } from './PieceGridCard'
import { PieceListCard } from './PieceListCard'
import type { ContextMenuItem } from './ContextMenu'
import { SaveAsBinderModal } from './SaveAsBinderModal'
import { SmartBinderIcon } from './BinderIcons'
import { savedQueryFrom } from '../lib/savedQuery'
import type { Piece, PracticeStatusItem } from '../api/types'
import { listPracticeStatuses } from '../api/lookups'
import { statusNamesForKeys } from '../lib/practiceStatusLink'
import { type SortDirection, type SortFieldOption } from './SortControl'
import { MatchCount } from './MatchCount'
import { LibraryToolbar } from './LibraryToolbar'
import type { Shortcut } from '../lib/shortcuts'
import { PieceFilterDrawer } from './PieceFilterDrawer'
import {
  EMPTY_PIECE_FILTERS,
  activePieceFilterCount,
  pieceFilterApiParams,
  setDimensionState,
  type PieceFilterState,
  type TriState,
} from '../lib/pieceFilterState'
import { useStuck } from '../hooks/useStuck'
import { CONTENT_MAX_W, WIDE_CONTENT_MAX_W } from '../lib/layout'
import { usePageTitle } from '../lib/usePageTitle'
import { useViewPreference } from '../lib/useViewPreference'
import { EmptyState } from './EmptyState'
import { noMatchMessage, type EmptyMessage } from '../lib/emptyMessages'
import { filterChipClass, filterChipRemoveClass, pieceFilterTone } from '../lib/filterChips'

// Matches the backend's own default (internal/handlers/search.go) — passed
// explicitly here rather than relying on that default, since this is also
// the page size `getNextPageParam` below uses to detect the last page.
const PAGE_SIZE = 50

type SortField = 'dateAdded' | 'title' | 'composer' | 'yearWritten'

const SORT_FIELDS: SortFieldOption<SortField>[] = [
  { value: 'dateAdded', label: 'Date added' },
  { value: 'title', label: 'Title' },
  { value: 'composer', label: 'Composer' },
  { value: 'yearWritten', label: 'Year written' },
]

// What each direction actually means depends on the field — "ascending" on
// a title is A→Z, but on Date Added it's oldest-first. Same convention as
// PieceLibrarySample.tsx's own DIRECTION_LABEL and BooksPage.tsx's own
// yearWritten wording ("Earliest/Latest first" rather than "Oldest/Newest
// first" — that pair is reserved for Date Added, which is about when the
// piece was added to the library, not when it was composed).
const DIRECTION_LABEL: Record<SortField, Record<SortDirection, string>> = {
  dateAdded: { asc: 'Oldest first', desc: 'Newest first' },
  title: { asc: 'A to Z', desc: 'Z to A' },
  composer: { asc: 'A to Z', desc: 'Z to A' },
  yearWritten: { asc: 'Earliest first', desc: 'Latest first' },
}

interface PieceBrowseViewProps {
  /** The fixed filter for this view (e.g. `{ favorite: true }`) — combined
   * with the live search box query on every request. Omit for the
   * unfiltered library. Also used to hide the corresponding Filter Drawer
   * row (see PieceFilterDrawer's hideFavorite/hidePracticeStatus props) —
   * a page that always sends favorite=true has nothing useful for that
   * checkbox to add. */
  filters?: Omit<SearchPiecesParams, 'query'>
  searchPlaceholder?: string
  /** Shown when the view has nothing at all (no search, no filters). */
  empty: EmptyMessage
  /** What the view lists, for its no-match message ("No pieces match …"). */
  noMatchNoun?: string
  /** Grid-view card size — 'compact' for the main Library (slightly
   * smaller, filtered views unchanged) vs. the original size everywhere
   * else. A literal class per size rather
   * than an interpolated width: Tailwind's build-time scanner only picks
   * up arbitrary-value classes that appear as literal strings in source,
   * so a runtime-computed `minmax(${n}px,1fr)` wouldn't actually generate
   * the CSS. */
  gridCardSize?: 'default' | 'compact'
  /** Extra items for each piece's menu (Binder Details' Remove from
   * <binder>). */
  pieceMenuItems?: (piece: Piece) => ContextMenuItem[]
  /** Offers "Save as binder" at the end of the filter-chip row while a
   * search or filter is on (the Library, with `create`). */
  canSaveAsBinder?: boolean
  /** The details pages' width and padding (CONTENT_MAX_W) instead of the
   * libraries' wide one — Binder Details. */
  detailsWidth?: boolean
  /** This view's own nav label (e.g. "Library", "Favorites") — forwarded
   * to every card so Piece Details' Back control can say "Back to X"
   * once navigated to from here. */
  backLabel: string
  /** The tab title, when it isn't backLabel. */
  pageTitle?: string
  /** Which grid/list choice this view remembers, when it isn't backLabel
   * (every binder shares one, not one per binder name). */
  viewKey?: string
  /** Rendered above the pieces, in the scrolling area (Binder Details'
   * title and summary). */
  header?: ReactNode
  /** With toolbarInline, the toolbar sticks to the top as the page scrolls
   * (its rule under it, as the libraries' toolbar), and this row shows above
   * it once it has (Binder Details' mini header). */
  stuckHeader?: ReactNode
  /** The search, Filters, Sort and grid/list row sits in the page under
   * `header` instead of pinned at the top (Binder Details, layout E). */
  toolbarInline?: boolean
  /** Where the sort starts, and told every change (a binder keeps the sort
   * last used on its page). */
  initialSort?: { field: SortField; direction: SortDirection }
  onSortChange?: (sort: { field: SortField; direction: SortDirection }) => void
  /** The filter row's count reads "12 of 48 pieces" against this total. */
  ofTotal?: number
  /** The page's own keys, beside the toolbar's (Binder Details' E and P). */
  extraShortcuts?: Shortcut[]
}

// Mobile-first: the bare (unprefixed) value applies below sm:, the sm:
// values take over at 640px and up. 150px was tuned empirically (live
// Playwright screenshot at 375px) to fit 2 columns on a phone without the
// cards feeling cramped, so both sizes share it there.
//
// From sm: up, 'compact' (the main Library) fills rows with 176px-minimum
// cards, and 'default' (Favorites and the practice views) runs one column
// fewer at the same width, so its cards are a step larger — except where
// compact has only 2 columns: there both show 2 (one card per row would be
// ~500px wide, a portrait page ~700px tall). Two plain auto-fill minimums (176px vs. 200px) landed on the
// same column count across about half of all widths. The thresholds are
// where compact gains a column: 192k − 16 (176px card + the 16px gap-4,
// less one gap), read from the grid's own width via the @container wrapper
// around it, since the sidebar changes how wide that is at a given window.
const GRID_COLS_CLASS: Record<'default' | 'compact', string> = {
  default:
    'grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:grid-cols-1 sm:@min-[368px]:grid-cols-2 sm:@min-[752px]:grid-cols-3 sm:@min-[944px]:grid-cols-4 sm:@min-[1136px]:grid-cols-5 sm:@min-[1328px]:grid-cols-6 sm:@min-[1520px]:grid-cols-7 sm:@min-[1712px]:grid-cols-8',
  compact:
    'grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(176px,1fr))]',
}

// Shared by LibraryPage (no filters — the whole collection), FavoritesPage
// (favorite: true), and Binder Details (binderId):
// the same search box + grid/list toggle + loading/error/empty states +
// card rendering, previously duplicated only in LibraryPage before the
// other two filtered views existed. One implementation now rather than
// three hand-synced copies of this exact structure. Real build of
// PieceLibrarySample.tsx's mockup (Option B Filter Drawer) —
// Filters/Sort/drawer added on top of the pre-existing search+grid/list
// toolbar.
export function PieceBrowseView({
  filters,
  searchPlaceholder = 'Search your library…',
  empty,
  noMatchNoun = 'pieces',
  gridCardSize = 'default',
  pieceMenuItems,
  canSaveAsBinder = false,
  detailsWidth = false,
  backLabel,
  pageTitle,
  viewKey,
  header,
  stuckHeader,
  toolbarInline = false,
  initialSort,
  onSortChange,
  ofTotal,
  extraShortcuts,
}: PieceBrowseViewProps) {
  const [stuckMarker, stuck] = useStuck<HTMLDivElement>()
  // backLabel already carries this view's own display name ("Library",
  // "Favorites", "Want to Learn", "Currently Practicing", "Learned") for
  // its "back to X" purpose elsewhere — reused as-is for the tab title
  // rather than adding a second, redundant prop every call site would
  // need to keep in sync with it.
  usePageTitle(pageTitle ?? backLabel)
  const [query, setQuery] = useState('')
  // Keyed by backLabel so each of this component's callers (Library,
  // Favorites, Want to Learn, Currently Practicing, Learned) remembers its
  // own grid/list choice independently, not one shared toggle across all
  // five.
  const [viewMode, setViewMode] = useViewPreference(`pieces:${viewKey ?? backLabel}`)
  const [sortField, setSortField] = useState<SortField>(initialSort?.field ?? 'dateAdded')
  const [sortDirection, setSortDirection] = useState<SortDirection>(
    initialSort?.direction ?? 'desc',
  )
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
  const [searchParams, setSearchParams] = useSearchParams()
  // Seeded from the URL on first render only (a lazy useState initializer
  // — never re-read after mount): Piece Details' tag and practice-status
  // pills link here this way (`/?userTagId=5`, `/?practiceStatus=Learning`),
  // and the Practice Dashboard's See all links and the old practice-status
  // view addresses by status key (`/?practiceStatusKey=learning,stalled`,
  // lib/practiceStatusLink.ts), so a renamed status can't break them: the
  // keys become the viewer's current names, at once when the statuses are
  // already loaded (they are, coming from the dashboard), else when they
  // arrive. `practiceStatus` takes a comma-separated list too. Every other
  // filter starts empty — this is "arrived via a link," not a general
  // bookmarkable-filter-state feature.
  const queryClient = useQueryClient()
  const [pendingStatusKeys, setPendingStatusKeys] = useState<string | null>(() =>
    searchParams.get('practiceStatusKey'),
  )
  const [drawerFilters, setDrawerFilters] = useState<PieceFilterState>(() => {
    const userTagId = searchParams.get('userTagId')
    const names = (searchParams.get('practiceStatus') ?? '').split(',').filter(Boolean)
    const keys = searchParams.get('practiceStatusKey')
    const cached = queryClient.getQueryData<PracticeStatusItem[]>(['practice-statuses'])
    if (keys && cached) names.push(...statusNamesForKeys(keys, cached))
    return {
      ...EMPTY_PIECE_FILTERS,
      userTagId: userTagId ? { [userTagId]: 'include' } : {},
      practiceStatus: Object.fromEntries(names.map((n) => [n, 'include' as const])),
    }
  })
  const { data: practiceStatuses } = useQuery({
    queryKey: ['practice-statuses'],
    queryFn: listPracticeStatuses,
    enabled: pendingStatusKeys !== null,
  })
  // Keys that couldn't be named at mount (statuses not loaded yet) are named
  // once they load, then dropped; already named from the cache, they're
  // simply dropped.
  if (
    pendingStatusKeys !== null &&
    (practiceStatuses || queryClient.getQueryData(['practice-statuses']))
  ) {
    const list =
      practiceStatuses ?? queryClient.getQueryData<PracticeStatusItem[]>(['practice-statuses'])!
    const names = statusNamesForKeys(pendingStatusKeys, list)
    setPendingStatusKeys(null)
    if (names.some((n) => !(n in drawerFilters.practiceStatus)))
      setDrawerFilters((prev) => ({
        ...prev,
        practiceStatus: {
          ...prev.practiceStatus,
          ...Object.fromEntries(names.map((n) => [n, 'include' as const])),
        },
      }))
  }
  // Clears the seed params right after the initial read above, so the URL
  // doesn't keep showing them once the filter's been applied. Deliberately
  // an empty dependency array: this must run only once, using whatever was
  // in the URL at mount time, not re-fire in response to its own
  // setSearchParams call below.
  useEffect(() => {
    if (
      searchParams.has('userTagId') ||
      searchParams.has('practiceStatus') ||
      searchParams.has('practiceStatusKey')
    ) {
      setSearchParams({}, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const debouncedQuery = useDebouncedValue(query)
  // Toggling several drawer checkboxes in quick succession would otherwise
  // fire one request per click (design doc §11's debounce reasoning,
  // applied here the same way the search box already debounces its own
  // query) — this is a plain object, but useDebouncedValue's effect resets
  // on every new object identity regardless of shape, which is exactly the
  // "settle after N ms of no further changes" behavior wanted here.
  const debouncedDrawerFilters = useDebouncedValue(drawerFilters)

  // Facets are live/faceted (see internal/handlers/facets.go's own doc
  // comment for the full design): each option's count
  // reflects every OTHER active filter and the current search box text,
  // never self-narrowing against its own selection. Keyed/fetched with the
  // exact same debounced query+filters+page-fixed-filters the pieces list
  // itself uses (queryFn below spreads `filters` last, same "a page's own
  // fixed filter always wins" rule as the pieces query), so a facet count
  // only ever reflects filters actually reachable from this view. Fetching
  // unconditionally on mount (not gated on drawerOpen) keeps the Filters
  // button's own active-count badge and the drawer's first paint both
  // correct without a loading flash — this part is unchanged from before.
  const { data: facets } = useQuery({
    // `filters` last in the key too, as in the queryFn — the drawer's own
    // state carries a `favorite` field ('neutral' by default) that would
    // otherwise overwrite Favorites' favorite: true here, giving Favorites
    // and Library the same key and so the same cached results.
    queryKey: ['pieceFacets', { query: debouncedQuery, ...debouncedDrawerFilters, ...filters }],
    queryFn: () =>
      getPieceFacets({
        query: debouncedQuery || undefined,
        ...pieceFilterApiParams(debouncedDrawerFilters),
        ...filters,
      }),
    // The drawer draws its sections only once counts exist: keep the last
    // counts up while a change loads, or the drawer emptied and scrolled
    // back to its top on every change (a Pages slider drag on a phone).
    placeholderData: keepPreviousData,
  })

  const { data, isLoading, isError, error, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: [
        'pieces',
        // `filters` last, as in queryFn (see the facets key above).
        { query: debouncedQuery, ...debouncedDrawerFilters, ...filters, sortField, sortDirection },
      ],
      queryFn: ({ pageParam }) =>
        searchPieces({
          query: debouncedQuery || undefined,
          ...pieceFilterApiParams(debouncedDrawerFilters),
          sort: sortField,
          dir: sortDirection,
          // Spread last: a page's own fixed filter (e.g. Favorites'
          // favorite:true, Practicing's practiceStatusSlot) always wins over
          // whatever the drawer independently has set for that same field.
          ...filters,
          limit: PAGE_SIZE,
          offset: pageParam,
        }),
      initialPageParam: 0,
      // The backend returns a bare array, no total count — a page shorter
      // than PAGE_SIZE is the only signal that it was the last one.
      getNextPageParam: (lastPage, allPages) =>
        lastPage.length === PAGE_SIZE ? allPages.length * PAGE_SIZE : undefined,
    })
  const pieces = data?.pages.flat()

  // Fires fetchNextPage once the sentinel below the results scrolls near
  // into view — rootMargin gives it a head start so the next page is
  // already loading before the user hits the literal bottom, not a
  // visible pause once they do. Default root (the browser viewport, not
  // AppShell's own scroll container) still works here: the sentinel's
  // position relative to the viewport changes as AppShell's container
  // scrolls its content past it, same as it would for window-level scroll.
  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel || !hasNextPage) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isFetchingNextPage) fetchNextPage()
      },
      { rootMargin: '400px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const activeCount = activePieceFilterCount(drawerFilters)

  function clearDrawerFilter(field: keyof PieceFilterState, value?: string) {
    if (
      field === 'favorite' ||
      field === 'bookless' ||
      field === 'hasImslpNumber' ||
      field === 'hasAnnotations'
    ) {
      setDrawerFilters((f) => ({ ...f, [field]: 'neutral' }))
      return
    }
    if (field === 'pages') {
      setDrawerFilters((f) => ({ ...f, pages: ANY_PAGES }))
      return
    }
    setDrawerFilters((f) => ({ ...f, [field]: setDimensionState(f[field], value!, 'neutral') }))
  }

  const pillEntries: {
    field: keyof PieceFilterState
    value?: string
    label: string
    state: TriState
  }[] = [
    ...(drawerFilters.favorite !== 'neutral'
      ? [{ field: 'favorite' as const, label: 'Favorites', state: drawerFilters.favorite }]
      : []),
    ...(drawerFilters.bookless !== 'neutral'
      ? [{ field: 'bookless' as const, label: 'Bookless pieces', state: drawerFilters.bookless }]
      : []),
    ...(drawerFilters.hasImslpNumber !== 'neutral'
      ? [
          {
            field: 'hasImslpNumber' as const,
            label: 'Has IMSLP number',
            state: drawerFilters.hasImslpNumber,
          },
        ]
      : []),
    ...(drawerFilters.hasAnnotations !== 'neutral'
      ? [
          {
            field: 'hasAnnotations' as const,
            label: 'Has annotations',
            state: drawerFilters.hasAnnotations,
          },
        ]
      : []),
    // One gray chip for the Pages range ("3–8 pages").
    ...(isAnyPages(drawerFilters.pages)
      ? []
      : [
          {
            field: 'pages' as const,
            label: pageRangeText(drawerFilters.pages),
            state: 'include' as TriState,
          },
        ]),
    ...Object.entries(drawerFilters.keyId).map(([id, state]) => ({
      field: 'keyId' as const,
      value: id,
      label: facets?.keys.find((k) => k.id === Number(id))?.name ?? id,
      state,
    })),
    ...Object.entries(drawerFilters.instrumentId).map(([id, state]) => ({
      field: 'instrumentId' as const,
      value: id,
      label: facets?.instruments.find((v) => v.id === Number(id))?.name ?? id,
      state,
    })),
    ...Object.entries(drawerFilters.sheetTypeId).map(([id, state]) => ({
      field: 'sheetTypeId' as const,
      value: id,
      label: facets?.sheetTypes.find((v) => v.id === Number(id))?.name ?? id,
      state,
    })),
    ...Object.entries(drawerFilters.userTagId).map(([id, state]) => ({
      field: 'userTagId' as const,
      value: id,
      label: facets?.userTags.find((v) => v.id === Number(id))?.name ?? id,
      state,
    })),
    ...Object.entries(drawerFilters.practiceStatus).map(([status, state]) => ({
      field: 'practiceStatus' as const,
      value: status,
      label: status,
      state,
    })),
  ]

  // The filter row shows while any filter or a search is active, opening
  // with how many pieces match: every match, not just the pages loaded so
  // far (GET /api/pieces/count runs the list's own query). Under 'pieces',
  // so a save that refreshes the list refreshes the count too; the last
  // number stays up while a new one loads.
  const showFilterRow = pillEntries.length > 0 || debouncedQuery.trim() !== ''
  // Save as binder: the search and filters as the server stores them. Once
  // saved, the row says so with a link, until the search or filters change.
  const savedQuery = savedQueryFrom(debouncedQuery, debouncedDrawerFilters)
  const [saveOpen, setSaveOpen] = useState(false)
  const [saveOpens, setSaveOpens] = useState(0)
  const [savedAs, setSavedAs] = useState<{ query: string; id: number; name: string } | null>(null)
  const { data: matchCount } = useQuery({
    queryKey: ['pieces', 'count', { query: debouncedQuery, ...debouncedDrawerFilters, ...filters }],
    queryFn: () =>
      countPieces({
        query: debouncedQuery || undefined,
        ...pieceFilterApiParams(debouncedDrawerFilters),
        ...filters,
      }),
    enabled: showFilterRow,
    placeholderData: keepPreviousData,
  })

  const toolbar = (
    <LibraryToolbar
      inline={toolbarInline}
      extraShortcuts={extraShortcuts}
      shortcutTitle={backLabel}
      query={query}
      onQueryChange={setQuery}
      searchPlaceholder={searchPlaceholder}
      activeFilterCount={activeCount}
      onOpenFilters={() => setDrawerOpen(true)}
      sortFields={SORT_FIELDS}
      sortField={sortField}
      sortDirection={sortDirection}
      onSortFieldChange={changeSortField}
      onSortDirectionToggle={reverseSort}
      sortDirectionLabel={DIRECTION_LABEL[sortField][sortDirection]}
      viewMode={viewMode}
      onViewModeChange={setViewMode}
    >
      {showFilterRow && (
        <div className="flex flex-wrap items-center gap-1.5">
          {matchCount !== undefined &&
            (ofTotal !== undefined ? (
              <span className="mr-1 text-xs font-medium tabular-nums text-ink-soft">
                {matchCount.toLocaleString()} of {ofTotal.toLocaleString()}{' '}
                {ofTotal === 1 ? 'piece' : 'pieces'}
              </span>
            ) : (
              <MatchCount count={matchCount} singular="piece" plural="pieces" />
            ))}
          {pillEntries.map((entry) => {
            const excluded = entry.state === 'exclude'
            return (
              <span
                key={entry.field + String(entry.value ?? '')}
                className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass(pieceFilterTone(entry.field), excluded)}`}
              >
                {excluded ? `Not ${entry.label}` : entry.label}
                <button
                  type="button"
                  onClick={() => clearDrawerFilter(entry.field, entry.value)}
                  aria-label={`Remove ${excluded ? 'not ' : ''}${entry.label} filter`}
                  className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass(pieceFilterTone(entry.field), excluded)}`}
                >
                  <IconX size={11} />
                </button>
              </span>
            )
          })}
          {pillEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setDrawerFilters(EMPTY_PIECE_FILTERS)}
              className="cursor-pointer text-xs text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink"
            >
              Clear all
            </button>
          )}
          {canSaveAsBinder &&
            (savedAs?.query === savedQuery ? (
              <span className="ml-1 text-xs text-ink-soft">
                Saved as{' '}
                <Link
                  to={`/binders/${savedAs.id}`}
                  className="font-semibold text-accent hover:underline"
                >
                  {savedAs.name}
                </Link>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSaveOpens((n) => n + 1)
                  setSaveOpen(true)
                }}
                className="ml-1 flex cursor-pointer items-center gap-1 text-xs font-semibold text-accent hover:underline"
              >
                <SmartBinderIcon size={14} />
                Save as binder
              </button>
            ))}
        </div>
      )}
      {canSaveAsBinder && (
        <SaveAsBinderModal
          key={`save-${saveOpens}`}
          open={saveOpen}
          search={debouncedQuery}
          savedQuery={savedQuery}
          chips={pillEntries.map((e) => ({
            key: e.field + String(e.value ?? ''),
            label: e.label,
            excluded: e.state === 'exclude',
            tone: pieceFilterTone(e.field),
          }))}
          count={matchCount}
          sort={{ field: sortField, dir: sortDirection }}
          onClose={() => setSaveOpen(false)}
          onSaved={(b) => {
            setSavedAs({ query: savedQuery, id: b.id, name: b.name })
            setSaveOpen(false)
          }}
        />
      )}
    </LibraryToolbar>
  )

  return (
    <div className="flex flex-1 flex-col">
      {!toolbarInline && toolbar}

      <div
        className={
          detailsWidth ? `${CONTENT_MAX_W} flex-1 p-6 md:px-8` : `${WIDE_CONTENT_MAX_W} flex-1 p-4`
        }
      >
        {header}
        {toolbarInline && (
          <>
            <div ref={stuckMarker} aria-hidden="true" />
            <div
              // The rule under it and 16px above and below the controls, as
              // the libraries' own toolbar has.
              className="sticky top-0 z-20 -mx-6 mb-4 border-b border-border bg-paper px-6 py-4 md:-mx-8 md:px-8"
            >
              {stuck && stuckHeader && (
                <div className="mb-3 flex min-w-0 items-center gap-2.5">{stuckHeader}</div>
              )}
              {toolbar}
            </div>
          </>
        )}
        {isLoading && <p className="p-8 text-center text-ink-soft">Loading…</p>}

        {isError && (
          <p className="p-8 text-center text-ink-soft">
            {error instanceof ApiError ? error.message : 'Could not load these pieces.'}
          </p>
        )}

        {pieces && pieces.length === 0 && (
          <EmptyState
            {...(debouncedQuery || activeCount > 0
              ? noMatchMessage(noMatchNoun, debouncedQuery, activeCount > 0)
              : empty)}
          />
        )}

        {pieces && pieces.length > 0 && viewMode === 'grid' && (
          <div className="@container">
            <div className={`grid gap-4 ${GRID_COLS_CLASS[gridCardSize]}`}>
              {pieces.map((piece) => (
                <PieceGridCard
                  key={piece.id}
                  piece={piece}
                  backLabel={backLabel}
                  siblingPieces={pieces}
                  extraMenuItems={pieceMenuItems?.(piece)}
                />
              ))}
            </div>
          </div>
        )}

        {pieces && pieces.length > 0 && viewMode === 'list' && (
          // Capped-width, multi-column-when-there's-room, centered-when-
          // there-isn't — replaces the old flex-col full-width-row stack,
          // which stretched a single row edge-to-edge on an ultrawide
          // monitor. 768px cap matches max-w-3xl (revised down from an
          // initial 896px/max-w-4xl, still a ballpark not a firm number —
          // reuses an existing Tailwind scale value rather than an
          // arbitrary one-off).
          //
          // minmax(min(576px,100%), 768px), not minmax(0, 768px): a plain
          // 0 floor meant a column had to shrink all the way down to a
          // single ~1552px-wide container before a second one would even
          // appear — the 2-up shift needed to kick in much earlier, around
          // 550-800px. 576px (matches max-w-xl) is
          // the real per-column minimum auto-fit now sizes against, so 2
          // columns appear once the container's roughly 2×576px+gap or
          // wider; the `min(576px,100%)` wrapper (not a bare 576px) is what
          // keeps a *single* column safely shrinking to fit a narrow
          // (phone-width) container instead of overflowing it, since 100%
          // there resolves smaller than 576px and wins. justify-center
          // turns any leftover container width into centering margin
          // rather than leaving it flush to one side.
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(576px,100%),768px))] justify-center gap-3">
            {pieces.map((piece) => (
              <PieceListCard
                key={piece.id}
                piece={piece}
                backLabel={backLabel}
                siblingPieces={pieces}
                extraMenuItems={pieceMenuItems?.(piece)}
              />
            ))}
          </div>
        )}

        {pieces && pieces.length > 0 && (
          <div ref={sentinelRef} className="p-4 text-center text-sm text-ink-soft">
            {isFetchingNextPage && 'Loading more…'}
          </div>
        )}
      </div>

      <PieceFilterDrawer
        open={drawerOpen}
        facets={facets}
        filters={drawerFilters}
        onChange={setDrawerFilters}
        onClose={() => setDrawerOpen(false)}
        onClear={() => setDrawerFilters(EMPTY_PIECE_FILTERS)}
        hideFavorite={filters?.favorite !== undefined}
        hideBookless={filters?.bookless !== undefined}
        hideHasImslpNumber={filters?.hasImslpNumber !== undefined}
        hideHasAnnotations={filters?.hasAnnotations !== undefined}
        hidePracticeStatus={
          filters?.practiceStatus !== undefined || filters?.practiceStatusSlot !== undefined
        }
      />
    </div>
  )
}
