import { useEffect, useRef, useState } from 'react'
import { personInitials } from '../lib/personInitials'
import { useForm } from 'react-hook-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IconMinus, IconPlus, IconSlash, IconX } from '@tabler/icons-react'
import { createPerson, getPersonPortraitUrl, listPeople } from '../api/people'
import { ApiError } from '../api/client'
import type { Person, PersonCreateRequest } from '../api/types'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { afterMinDuration } from '../lib/minDuration'
import { PALETTE } from '../lib/pieceSplitLogic'
import { ClickableCard } from '../components/ClickableCard'
import { Modal } from '../components/Modal'
import { PersonContextMenu } from '../components/PersonContextMenu'
import { type SortDirection, type SortFieldOption } from '../components/SortControl'
import { MatchCount } from '../components/MatchCount'
import { LibraryToolbar } from '../components/LibraryToolbar'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { WIDE_CONTENT_MAX_W } from '../lib/layout'
import { usePageTitle } from '../lib/usePageTitle'
import { useViewPreference } from '../lib/useViewPreference'
import { showAlert } from '../lib/dialogs'
import { FILTERS_KEY } from '../lib/shortcuts'
import { useEscapeToClose } from '../hooks/useEscapeToClose'
import { bioExcerpt, personRoleLabel } from '../lib/personCredits'
import { MarkdownText } from '../components/MarkdownText'
import { EmptyState } from '../components/EmptyState'
import { noMatchMessage } from '../lib/emptyMessages'
import { filterChipClass, filterChipRemoveClass } from '../lib/filterChips'
import { counted } from '../lib/localeFormat'
import { PieceCountSlider } from '../components/PieceCountSlider'
import { ANY_PIECE_COUNT, peopleResting, pieceCountPick, pieceCountText } from '../lib/pieceCount'
import { inRange, type CountRange } from '../lib/rangeStops'
import { DESCRIPTION_TEXT } from '../lib/descriptionText'

// The real People Library (/people) — composer/arranger overhaul, Stage B.
// Real build of PeopleLibrarySample.tsx (/mockup/people-library, kept as a
// standing design reference) — same toolbar/grid/list/Filter Drawer/Sort
// shell as the Piece/Books Library, wired to the real /api/people endpoint
// instead of 17 fixture people. If the two ever look different, that's
// either a bug or a change that needs porting to both.
//
// Unlike the mockup's fixture people (which carry a hand-picked
// avatarKind: 'initials' | 'bust' for visual variety), a real Person has
// no such field — every avatar is either a real uploaded portrait
// (Person Details' own camera badge, Stage B/PersonDetailsPage.tsx) or
// plain initials, never the hand-authored bust silhouette. paletteIndex
// is derived from the person's own id (stable across reloads/re-sorts,
// unlike an array-index-based color which would shift with sort order),
// not tracked as its own field.

function formatLifespan(person: Person): string | null {
  if (person.birthYear && person.deathYear) return `${person.birthYear}–${person.deathYear}`
  if (person.deathYear) return `d. ${person.deathYear}`
  if (person.birthYear) return `b. ${person.birthYear}`
  return null
}

function piecesLabel(person: Person): string {
  return counted(person.pieceCount, 'piece')
}

// Oval — aspect-[3/4] + rounded-[50%] (a true percentage border-radius,
// computed independently per axis), not rounded-full (a fixed huge pixel
// radius that clips a non-square box to a stadium shape, not an ellipse).
// See PeopleLibrarySample.tsx's own comment for the real bug this fixed.
function PersonAvatar({ person, className }: { person: Person; className: string }) {
  const color = PALETTE[person.id % PALETTE.length]
  return (
    <div
      className={`relative aspect-[3/4] overflow-hidden rounded-[50%] border border-border [container-type:inline-size] ${className}`}
      style={{ backgroundColor: color }}
    >
      {person.hasCustomPortrait ? (
        <img
          src={getPersonPortraitUrl(person.id, person.portraitImageHash)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-display font-medium text-white text-[26cqw]">
          {personInitials(person.name)}
        </div>
      )}
    </div>
  )
}

function PersonGridCard({ person }: { person: Person }) {
  const lifespan = formatLifespan(person)
  return (
    <PersonContextMenu person={person} hideTriggerButton>
      {/* Centered under the portrait — a name/dates lockup under a
          portrait reads as a caption, not a list item, same reasoning a
          museum placard or contact card centers its own text under a
          photo. */}
      <ClickableCard
        to={`/people/${person.id}`}
        state={{ backLabel: 'People' }}
        className="flex flex-col items-center gap-2 text-center"
      >
        <PersonAvatar
          person={person}
          className="w-full shadow-sm transition-shadow hover:shadow-lg"
        />
        <div className="flex flex-col gap-0.5">
          <p className="line-clamp-2 font-display text-sm font-medium text-ink">{person.name}</p>
          {lifespan && <p className="truncate text-xs text-ink-soft">{lifespan}</p>}
          <p className="truncate text-xs text-ink-soft">{piecesLabel(person)}</p>
        </div>
      </ClickableCard>
    </PersonContextMenu>
  )
}

// Design B ("Bio excerpt", picked from a side-by-side): a larger portrait,
// the bio's first two lines, and chips for era, role, pieces and books.
// Without a bio the chips sit right under the name and the row is shorter.
function PersonListRow({ person }: { person: Person }) {
  const lifespan = formatLifespan(person)
  const chips = [
    getEra(person),
    personRoleLabel(person.composerCount, person.arrangerCount),
    piecesLabel(person),
    person.bookCount > 0 ? counted(person.bookCount, 'book') : null,
  ].filter((c): c is string => !!c)
  return (
    <PersonContextMenu person={person} hideTriggerButton>
      <ClickableCard
        to={`/people/${person.id}`}
        state={{ backLabel: 'People' }}
        className="flex items-start gap-4 rounded-md px-2 py-2.5 text-left hover:bg-accent-soft"
      >
        <PersonAvatar person={person} className="w-20 shrink-0" />
        <div className="min-w-0 flex-1 pt-1">
          <p className="truncate font-display text-base font-medium text-ink">
            {person.name}
            {lifespan && (
              <span className="ml-2 font-sans text-sm font-normal text-ink-muted">{lifespan}</span>
            )}
          </p>
          {person.bio && (
            <MarkdownText className={`mt-0.5 line-clamp-2 text-ink-soft ${DESCRIPTION_TEXT}`}>
              {bioExcerpt(person.bio)}
            </MarkdownText>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-border bg-paper px-2 py-px text-xs text-ink-soft"
              >
                {chip}
              </span>
            ))}
          </div>
        </div>
      </ClickableCard>
    </PersonContextMenu>
  )
}

// ---------------------------------------------------------------------
// Filter drawer — same "Show only" + Musical Era + Century sections as
// the mockup. Era/Century are computed client-side (no backend
// facet endpoint for either — a Person's own dataset is small, same
// assumption Key/Instrument's fixed-list lookups already make), directly
// porting PeopleLibrarySample.tsx's own getEra/getCenturies/ordinal logic.
// ---------------------------------------------------------------------

// Three-way segmented control, mirroring PeopleLibrarySample.tsx's own
// mockup — see PieceLibrarySample.tsx's own TriState/dimensionState/
// setDimensionState comment for the full reasoning, unchanged here.
// Era/Century both get
// it. Century keys are stored as
// strings purely so this can reuse the same dimensionState/
// setDimensionState helpers Piece/Books already use — converted back with
// Number(v) only where century-specific math (ordinal()) needs one. No
// backend involvement either way — Era/Century have always been a purely
// client-side filter over the already-fetched people list (no server-side
// facet, per this file's own established "Person's own dataset is small"
// assumption), so this is a frontend-only change.
type TriState = 'exclude' | 'neutral' | 'include'

function dimensionState(map: Record<string, TriState>, value: string): TriState {
  return map[value] ?? 'neutral'
}
function setDimensionState(
  map: Record<string, TriState>,
  value: string,
  next: TriState,
): Record<string, TriState> {
  if (next === 'neutral') {
    return Object.fromEntries(Object.entries(map).filter(([k]) => k !== value))
  }
  return { ...map, [value]: next }
}

interface PersonFilterState {
  /** The Piece count slider once it's been moved; null while it rests
   * (peopleResting), on 3 or more or, in a search or filter, on everyone. */
  pieces: CountRange | null
  era: Record<string, TriState>
  centuries: Record<string, TriState>
}
const EMPTY_PERSON_FILTERS: PersonFilterState = { pieces: null, era: {}, centuries: {} }

const ERA_ORDER = [
  'Renaissance & Earlier',
  'Baroque',
  'Classical',
  'Romantic',
  'Modern',
  'Contemporary',
] as const
type Era = (typeof ERA_ORDER)[number]

function getEra(person: Person): Era | null {
  const year =
    person.birthYear && person.deathYear
      ? Math.round((person.birthYear + person.deathYear) / 2)
      : (person.birthYear ?? person.deathYear)
  if (year === null) return null
  if (year < 1600) return 'Renaissance & Earlier'
  if (year < 1750) return 'Baroque'
  if (year < 1820) return 'Classical'
  if (year < 1900) return 'Romantic'
  if (year < 2000) return 'Modern'
  return 'Contemporary'
}

function century(year: number): number {
  return Math.ceil(year / 100)
}
function getCenturies(person: Person): number[] {
  if (person.birthYear && person.deathYear) {
    const first = century(person.birthYear)
    const last = century(person.deathYear)
    return Array.from({ length: last - first + 1 }, (_, i) => first + i)
  }
  const only = person.birthYear ?? person.deathYear
  return only ? [century(only)] : []
}
function ordinal(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`
}

function passesEra(p: Person, f: PersonFilterState): boolean {
  const era = getEra(p)
  const entries = Object.entries(f.era)
  if (era !== null && entries.some(([v, s]) => s === 'exclude' && v === era)) return false
  const included = entries.filter(([, s]) => s === 'include').map(([v]) => v)
  return included.length === 0 || (era !== null && included.includes(era))
}
function passesCentury(p: Person, f: PersonFilterState): boolean {
  const personCenturies = getCenturies(p).map(String)
  const entries = Object.entries(f.centuries)
  if (entries.some(([v, s]) => s === 'exclude' && personCenturies.includes(v))) return false
  const included = entries.filter(([, s]) => s === 'include').map(([v]) => v)
  return included.length === 0 || included.some((c) => personCenturies.includes(c))
}
// Everyone passing each filter but `exclude`'s own (the search has already
// narrowed `people`, on the server), so a count beside a value is what
// picking it gives. Piece count is left out while the slider rests, since
// picking anything opens it to everyone.
function peopleMatchExcept(
  people: Person[],
  f: PersonFilterState,
  exclude: keyof PersonFilterState,
): Person[] {
  return people.filter(
    (p) =>
      (exclude === 'era' || passesEra(p, f)) &&
      (exclude === 'centuries' || passesCentury(p, f)) &&
      (exclude === 'pieces' || f.pieces === null || inRange(p.pieceCount, f.pieces)),
  )
}

// Whether a search, era or century is on: what opens the resting slider up.
function isNarrowed(f: PersonFilterState, query: string): boolean {
  return query.trim() !== '' || Object.keys(f.era).length + Object.keys(f.centuries).length > 0
}

function activePersonFilterCount(f: PersonFilterState): number {
  return (f.pieces ? 1 : 0) + Object.keys(f.era).length + Object.keys(f.centuries).length
}

function FacetSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border py-3 last:border-b-0">
      <p className="mb-1.5 text-xs font-semibold tracking-wide text-ink-soft uppercase">{title}</p>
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

function PersonFilterDrawer({
  open,
  people,
  filters,
  query,
  onChange,
  onClose,
}: {
  open: boolean
  /** Everyone the search finds. */
  people: Person[]
  filters: PersonFilterState
  /** The search those people are for. */
  query: string
  onChange: (next: PersonFilterState) => void
  onClose: () => void
}) {
  useEscapeToClose(open, onClose, FILTERS_KEY)
  const eras = ERA_ORDER.filter((era) => people.some((p) => getEra(p) === era))
  const centuries = [...new Set(people.flatMap(getCenturies))].sort((a, b) => a - b)
  const resting = peopleResting(isNarrowed(filters, query))
  const pieces = filters.pieces ?? resting
  const setPieces = (next: CountRange) =>
    onChange({ ...filters, pieces: pieceCountPick(next, resting) })
  const inEra = peopleMatchExcept(people, filters, 'era')
  const inCentury = peopleMatchExcept(people, filters, 'centuries')

  return (
    <>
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
          <span className="font-medium text-ink">or</span> — checking two eras, for example, matches
          people from either. Different sections, and any excluded option, must all match.
        </p>

        <div className="flex-1 overflow-y-auto px-4 py-2">
          {/* P4 of a side-by-side: one control for who shows at first and for
              narrowing by piece count. */}
          <FacetSection title="Piece count">
            <PieceCountSlider
              value={pieces}
              onChange={setPieces}
              count={
                peopleMatchExcept(people, filters, 'pieces').filter((p) =>
                  inRange(p.pieceCount, pieces),
                ).length
              }
              of="person"
            />
            <p className="mt-2 text-xs text-ink-muted italic">
              Starts at 3, so one-off names don’t crowd the list. Searching or filtering includes
              everyone.
            </p>
            {pieceCountPick(pieces, ANY_PIECE_COUNT) && (
              <button
                type="button"
                onClick={() => setPieces(ANY_PIECE_COUNT)}
                className="mt-1.5 self-start text-xs text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink"
              >
                Show everyone
              </button>
            )}
          </FacetSection>

          <FacetSection title="Musical era">
            {eras.map((era) => (
              <FacetRow
                key={era}
                label={era}
                count={inEra.filter((p) => getEra(p) === era).length}
                state={dimensionState(filters.era, era)}
                onChange={(next) =>
                  onChange({ ...filters, era: setDimensionState(filters.era, era, next) })
                }
              />
            ))}
          </FacetSection>

          <FacetSection title="Century">
            {centuries.map((c) => (
              <FacetRow
                key={c}
                label={`${ordinal(c)} century`}
                count={inCentury.filter((p) => getCenturies(p).includes(c)).length}
                state={dimensionState(filters.centuries, String(c))}
                onChange={(next) =>
                  onChange({
                    ...filters,
                    centuries: setDimensionState(filters.centuries, String(c), next),
                  })
                }
              />
            ))}
          </FacetSection>
        </div>
      </aside>
    </>
  )
}

// ---------------------------------------------------------------------
// Sort — now driving real sort/dir query params against GET /api/people
// through the shared components/SortControl.tsx (this page used to carry
// its own local PersonSortControl duplicate, keyed by display label
// rather than a machine key — consolidated so People matches how
// Piece/Books already share this component).
// ---------------------------------------------------------------------

type PersonSortField = 'name' | 'pieceCount' | 'birthYear' | 'deathYear' | 'dateAdded'

const SORT_FIELDS: SortFieldOption<PersonSortField>[] = [
  { value: 'name', label: 'Name' },
  { value: 'pieceCount', label: 'Piece count' },
  { value: 'birthYear', label: 'Birth year' },
  { value: 'deathYear', label: 'Death year' },
  { value: 'dateAdded', label: 'Date added' },
]
const DIRECTION_LABEL: Record<PersonSortField, Record<SortDirection, string>> = {
  name: { asc: 'A to Z', desc: 'Z to A' },
  pieceCount: { asc: 'Fewest first', desc: 'Most first' },
  birthYear: { asc: 'Earliest first', desc: 'Latest first' },
  deathYear: { asc: 'Earliest first', desc: 'Latest first' },
  dateAdded: { asc: 'Oldest first', desc: 'Newest first' },
}

// ---------------------------------------------------------------------
// New Person — deliberately minimal, same reasoning as NewBookModal.tsx:
// just Name (required) and the two year fields. Bio/portrait belong to
// the Edit Person modal / Person Details' camera badge, not creation.
// ---------------------------------------------------------------------

interface NewPersonFormValues {
  name: string
  birthYear: string
  deathYear: string
}

function NewPersonModal({
  open,
  onClose,
  onCreate,
  isCreating,
}: {
  open: boolean
  onClose: () => void
  onCreate: (values: NewPersonFormValues) => void
  isCreating: boolean
}) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NewPersonFormValues>({ defaultValues: { name: '', birthYear: '', deathYear: '' } })

  // Real bug fix: a successful create used to leave every field showing
  // what was just submitted — this modal's own `onSubmit` only ever
  // handed the data up to the parent's mutation, and nothing ever called
  // `reset()` on that path (only Cancel/X did, directly). Can't just
  // reset unconditionally inside `onSubmit` either
  // (unlike PeopleLibrarySample.tsx's own fixture version, which has no
  // real async request to fail) — a real failed create leaves this modal
  // open with an error dialog (showAlert) and the typed values intentionally preserved for
  // an immediate retry, so resetting there would wipe a name mid-retry
  // before the user even knows whether it succeeded. Watching `open`
  // itself is the one signal both paths actually share: the parent only
  // flips it back to false once the mutation has genuinely succeeded (see
  // its own onSuccess), never on error — so resetting exactly when `open`
  // goes false covers Cancel/X *and* a real successful create, and still
  // leaves values alone through a failed one.
  useEffect(() => {
    if (!open) reset()
  }, [open, reset])

  function onSubmit(data: NewPersonFormValues) {
    onCreate(data)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="new-person-title"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="new-person-title" className="font-display text-2xl font-medium text-ink">
            New person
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
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isCreating}
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="new-person-form"
            disabled={isCreating}
            className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
          >
            {isCreating ? 'Creating…' : 'Create'}
          </button>
        </div>
      }
    >
      <form id="new-person-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="np-name" className="text-sm text-ink-soft">
            Name <span className="text-ink-faint italic">(Required)</span>
          </label>
          <input
            id="np-name"
            autoFocus
            className="rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
            {...register('name', { required: 'Name is required.', maxLength: 255 })}
          />
          {errors.name && <p className="text-sm text-danger">{errors.name.message}</p>}
        </div>
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor="np-birth" className="text-sm text-ink-soft">
              Birth year
            </label>
            <input
              id="np-birth"
              inputMode="numeric"
              className="rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
              {...register('birthYear')}
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor="np-death" className="text-sm text-ink-soft">
              Death year
            </label>
            <input
              id="np-death"
              inputMode="numeric"
              className="rounded-md border border-border bg-paper-raised px-3 py-2 text-ink"
              {...register('deathYear')}
            />
          </div>
        </div>
      </form>
    </Modal>
  )
}

function toIntOrNull(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function PeopleLibraryPage() {
  usePageTitle('People')
  const canEdit = hasPermission(useAuth(), 'edit')
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebouncedValue(query, 250)
  const [viewMode, setViewMode] = useViewPreference('people')
  const [newPersonOpen, setNewPersonOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [filters, setFilters] = useState<PersonFilterState>(EMPTY_PERSON_FILTERS)
  const [sortField, setSortField] = useState<PersonSortField>('name')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  // A freshly created person has no credits yet, so they'd otherwise be
  // immediately invisible under the default >2-piece "Show only" filter —
  // the exact same problem PeopleLibrarySample.tsx's own fixture data
  // solved with a `p.id >= 1000` marker for session-created entries. Real
  // ids have no such reserved range, so this tracks "created this
  // session" explicitly instead — same exemption, real mechanism. Found
  // live: a just-created person disappeared the instant the modal closed.
  const [justCreatedIds, setJustCreatedIds] = useState<Set<number>>(new Set())

  const { data: people = [], isLoading } = useQuery({
    queryKey: ['people', { query: debouncedQuery, sort: sortField, dir: sortDirection }],
    queryFn: () =>
      listPeople({
        query: debouncedQuery || undefined,
        sort: sortField,
        dir: sortDirection,
      }),
  })

  const createStartedAtRef = useRef(0)
  const [isCreating, setIsCreating] = useState(false)
  const createMutation = useMutation({
    // See lib/minDuration.ts — this app's mutations round-trip in ~1-15ms
    // against the local SQLite backend, faster than a browser paint, so
    // the Date.now() capture lives here (mutationFn), not the onCreate
    // handler passed into NewPersonModal's own handleSubmit(), which the
    // react-hooks/purity lint rule can't statically prove doesn't run
    // during render.
    mutationFn: (values: NewPersonFormValues) => {
      createStartedAtRef.current = Date.now()
      const req: PersonCreateRequest = {
        name: values.name,
        birthYear: toIntOrNull(values.birthYear),
        deathYear: toIntOrNull(values.deathYear),
      }
      return createPerson(req)
    },
    onSuccess: (created) => {
      setJustCreatedIds((prev) => new Set(prev).add(created.id))
      queryClient.invalidateQueries({ queryKey: ['people'] })
      afterMinDuration(createStartedAtRef.current, () => {
        setIsCreating(false)
        setNewPersonOpen(false)
      })
    },
    onError: (error) => {
      setIsCreating(false)
      showAlert(error instanceof ApiError ? error.message : 'Could not create this person.')
    },
  })

  // Until the slider is moved it rests: on 3 or more, or on everyone once
  // there's a search or another filter. Someone just added here (no pieces
  // yet) shows either way.
  const narrowed = isNarrowed(filters, debouncedQuery)
  const pieces = filters.pieces ?? peopleResting(narrowed)
  const filtered = peopleMatchExcept(people, filters, 'pieces').filter(
    (p) => inRange(p.pieceCount, pieces) || (filters.pieces === null && justCreatedIds.has(p.id)),
  )
  // Who the resting slider leaves out, for the line above the list.
  const hiddenCount = narrowed || filters.pieces ? 0 : people.length - filtered.length
  const activeFilterCount = activePersonFilterCount(filters)
  const peopleEmpty =
    !debouncedQuery && people.length === 0
      ? {
          title: 'No people yet',
          detail: 'Add someone with New person, or credit them on a piece.',
        }
      : hiddenCount > 0
        ? {
            title: 'Everyone is hidden',
            detail: 'Only people with 3 or more pieces show at first. See Filters.',
          }
        : noMatchMessage('people', debouncedQuery, activeFilterCount > 0)

  function clearFilterPill(field: 'era' | 'centuries', value: string) {
    setFilters((f) => ({ ...f, [field]: setDimensionState(f[field], value, 'neutral') }))
  }
  const pillEntries: {
    field: 'era' | 'centuries'
    value: string
    label: string
    state: TriState
  }[] = [
    ...Object.entries(filters.era).map(([v, state]) => ({
      field: 'era' as const,
      value: v,
      label: v,
      state,
    })),
    ...Object.entries(filters.centuries).map(([v, state]) => ({
      field: 'centuries' as const,
      value: v,
      label: `${ordinal(Number(v))} century`,
      state,
    })),
  ]

  const showFilterRow = activeFilterCount > 0 || debouncedQuery.trim() !== ''

  return (
    <div className="flex flex-1 flex-col">
      <LibraryToolbar
        shortcutTitle="People"
        query={query}
        onQueryChange={setQuery}
        searchPlaceholder="Search your people…"
        activeFilterCount={activeFilterCount}
        onOpenFilters={() => setDrawerOpen(true)}
        sortFields={SORT_FIELDS}
        sortField={sortField}
        sortDirection={sortDirection}
        onSortFieldChange={setSortField}
        onSortDirectionToggle={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
        sortDirectionLabel={DIRECTION_LABEL[sortField][sortDirection]}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        newButton={
          canEdit ? { label: 'New person', onClick: () => setNewPersonOpen(true) } : undefined
        }
      >
        {/* Shown while any filter or a search is active, opening with the
            people count that otherwise sits above the list; the whole list
            is loaded, so it's counted here. */}
        {showFilterRow && (
          <div className="flex flex-wrap items-center gap-1.5">
            {!isLoading && <MatchCount count={filtered.length} noun="person" />}
            {pillEntries.map((entry) => {
              const excluded = entry.state === 'exclude'
              return (
                <span
                  key={entry.field + entry.value}
                  className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass('catalog', excluded)}`}
                >
                  {excluded ? `Not ${entry.label}` : entry.label}
                  <button
                    type="button"
                    onClick={() => clearFilterPill(entry.field, entry.value)}
                    aria-label={`Remove ${excluded ? 'not ' : ''}${entry.label} filter`}
                    className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass('catalog', excluded)}`}
                  >
                    <IconX size={11} />
                  </button>
                </span>
              )
            })}
            {filters.pieces && (
              <span
                className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium ${filterChipClass('catalog', false)}`}
              >
                {pieceCountText(filters.pieces, 'Everyone')}
                <button
                  type="button"
                  onClick={() => setFilters((f) => ({ ...f, pieces: null }))}
                  aria-label="Remove piece count filter"
                  className={`flex size-4 cursor-pointer items-center justify-center rounded-full opacity-75 hover:opacity-100 ${filterChipRemoveClass('catalog', false)}`}
                >
                  <IconX size={11} />
                </button>
              </span>
            )}
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => setFilters(EMPTY_PERSON_FILTERS)}
                className="cursor-pointer text-xs text-ink-soft underline decoration-dotted underline-offset-2 hover:text-ink"
              >
                Clear all
              </button>
            )}
          </div>
        )}
      </LibraryToolbar>

      <div className={`${WIDE_CONTENT_MAX_W} flex-1 p-4`}>
        {isLoading && <p className="text-ink-soft">Loading…</p>}

        {!isLoading && !showFilterRow && (
          <p className="mb-3 text-xs text-ink-soft tabular-nums">
            {counted(filtered.length, 'person')}
            {hiddenCount > 0 && ` • ${hiddenCount} hidden (see Filters)`}
          </p>
        )}

        {!isLoading && filtered.length === 0 && <EmptyState {...peopleEmpty} />}

        {filtered.length > 0 && viewMode === 'grid' && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 gap-y-6">
            {filtered.map((person) => (
              <PersonGridCard key={person.id} person={person} />
            ))}
          </div>
        )}

        {filtered.length > 0 && viewMode === 'list' && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(576px,100%),768px))] justify-center gap-x-6">
            {/* Capped like the Piece library's list (PieceBrowseView.tsx):
                columns 576–768px, a second once there's room, centered. */}
            {filtered.map((person) => (
              <div key={person.id} className="border-b border-border last:border-b-0">
                <PersonListRow person={person} />
              </div>
            ))}
          </div>
        )}
      </div>

      <NewPersonModal
        open={newPersonOpen}
        onClose={() => setNewPersonOpen(false)}
        onCreate={(values) => {
          setIsCreating(true)
          createMutation.mutate(values)
        }}
        isCreating={isCreating}
      />

      <PersonFilterDrawer
        open={drawerOpen}
        people={people}
        filters={filters}
        query={debouncedQuery}
        onChange={setFilters}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  )
}
