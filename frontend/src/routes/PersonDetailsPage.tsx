import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'
import { HitArea } from '../components/HitArea'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArrowLeft,
  IconArrowsSplit2,
  IconCamera,
  IconCameraFilled,
  IconCameraX,
  IconEditFilled,
  IconHeartFilled,
  IconMusic,
  IconTrash,
} from '@tabler/icons-react'
import { listBooks } from '../api/books'
import {
  deletePerson,
  getPerson,
  listPeople,
  removePersonPortrait,
  splitPerson,
} from '../api/people'
import { getPieceThumbnailUrl, searchPieces } from '../api/pieces'
import { ApiError } from '../api/client'
import type { Person, Piece, Tag } from '../api/types'
import { EditPersonModal } from '../components/EditPersonModal'
import { PersonAvatar } from '../components/PersonAvatar'
import { UploadPortraitModal } from '../components/UploadPortraitModal'
import { ContextMenu } from '../components/ContextMenu'
import { ClickableCard } from '../components/ClickableCard'
import { PieceContextMenu } from '../components/PieceContextMenu'
import { MarkdownText } from '../components/MarkdownText'
import { Modal } from '../components/Modal'
import { TagComboBox } from '../components/TagComboBox'
import { TagPills } from '../components/TagPills'
import { joinNames, personCreditPart } from '../lib/joinNames'
import { CONTENT_MAX_W } from '../lib/layout'
import { PALETTE } from '../lib/pieceSplitLogic'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { usePageTitle } from '../lib/usePageTitle'
import { useViewPreference } from '../lib/useViewPreference'
import { yearWrittenSource } from '../lib/yearWrittenSource'
import { confirmAction, showAlert } from '../lib/dialogs'
import { ViewModeToggle } from '../components/ViewModeToggle'
import { EmptyState } from '../components/EmptyState'
import { EDIT_WINDOW_KEYS, useShortcuts } from '../lib/shortcuts'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { PHONE_BUTTON, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'

// The real Person Details page (/people/:id) — composer/arranger overhaul,
// Stage B. Real build of PersonDetailsSample.tsx (/mockup/person-details,
// kept as a standing design reference) — same header card (oval portrait,
// bio, direct book-credit chips) and works grid/list mirroring Book
// Details' own PieceList, wired to the real API instead of one fixture
// person (Chopin).
//
// Upload Portrait is simplified from the mockup's own three-screen flow
// (device/Wikipedia search, then a drag-to-pan/zoom-slider adjust step) to
// a plain file picker — same "no redundant triggers, straight upload, no
// server-side crop" treatment Book Details' own cover image already uses
// (BookDetailsPage.tsx's coverFileInputRef). Neither a cropping endpoint
// nor a Wikipedia image-search endpoint exists on the backend yet (Stage
// A only built Person CRUD/portrait-upload/split) — building either is
// real backend work beyond porting an approved mockup, left for later.

function formatLifespan(person: Person): string | null {
  if (person.birthYear && person.deathYear) return `${person.birthYear}–${person.deathYear}`
  if (person.deathYear) return `d. ${person.deathYear}`
  if (person.birthYear) return `b. ${person.birthYear}`
  return null
}

function workTitle(piece: Piece): string {
  return piece.workOpusNumber.value ? `${piece.title} (${piece.workOpusNumber.value})` : piece.title
}
function pagesLabel(piece: Piece): string {
  return `${piece.pageCount} ${piece.pageCount === 1 ? 'page' : 'pages'}`
}
// The work's own full composer/arranger credit (not just this person's
// role), fused with page count and its source book — mirrors
// BookDetailsPage.tsx's own pieceMetaLine, plus the book credit appended
// at the end (this page's own addition, since a work's book isn't shown
// anywhere else on this screen the way it is on Book Details itself).
function workMetaLine(piece: Piece): string {
  const composerPart = personCreditPart(
    piece.composer.values.map((p) => p.name),
    piece.arranger.values.map((p) => p.name),
  )
  return [composerPart, pagesLabel(piece), piece.sourceBookTitle]
    .filter((part): part is string => !!part)
    .join(' • ')
}
// Which role this specific person plays on this specific work — a piece
// can credit the same person as neither, one, or (in principle) both; this
// checks composer first, same "Composer is the expected/default credit"
// reasoning the mockup's own RoleBadge established.
function roleFor(piece: Piece, personId: number): 'Composer' | 'Arranger' {
  return piece.composer.values.some((p) => p.id === personId) ? 'Composer' : 'Arranger'
}
// Display label for a work's year: bare value when it's the piece's own
// Year Written, "{year} (pub.)" only when piece.yearWritten.inherited is
// true *and* the source is genuinely the book's Year Published field
// (repo/effective.go's resolveYearWritten, three-level fallback: piece's
// own Year Written, else piece's own Copyright Year, else book's Year
// Published — see lib/yearWrittenSource.ts, the same helper
// EditPieceModal.tsx already uses to label its own InheritedNote). A
// piece with its own Copyright Year set but no Year Written also has
// `inherited: true` on this field (a deliberate simplification in
// resolveYearWritten — it reuses the same Inherited flag rather than
// adding a third UI state), but that value isn't actually "published"
// anything — it's the piece's own explicit data on a different field,
// just borrowed here. Labeling it "(pub.)" the same as a genuinely
// book-inherited year misrepresented one fact as another, and could
// visually break this page's own year, opus, Publisher ID, title sort ordering
// for a set of
// same-opus pieces sharing one book — a piece with a stray own Copyright
// Year jumps to a completely different year tier than its siblings, who
// all correctly show the book's own Year Published, with nothing here to
// explain why. The "(pub.)" suffix is still display-only either way,
// never reaching workYearSortKey below, which already reads .value
// directly — nothing to change there.
function yearWrittenLabel(piece: Piece): string {
  if (!piece.yearWritten.value) return '—'
  if (!piece.yearWritten.inherited) return piece.yearWritten.value
  return yearWrittenSource(piece) === 'book'
    ? `${piece.yearWritten.value} (pub.)`
    : piece.yearWritten.value
}

// yearWritten can be a range ("1830–1832") — sorts on the first number
// found; a work with no year sorts last (this app's usual
// direction-invariant blank-field-last convention).
function workYearSortKey(piece: Piece): number {
  const match = piece.yearWritten.value.match(/\d+/)
  return match ? Number(match[0]) : Number.POSITIVE_INFINITY
}
// Compares the piece's own effective opus number (workOpusNumber, a
// book-inheritable EffectiveField same as yearWritten above — resolved
// server-side by repo.ResolveEffective, this just reads .value). Real dev
// data surfaced a case the initial mockup fixture didn't: a set of pieces
// sharing one base opus ("Op. 12 No. 1".."Op. 12 No. 10") needs its
// trailing number compared too, not just the first one found, or the whole
// set falls through to a plain alphabetical title tiebreak instead of
// piece-number order. `localeCompare`'s built-in `numeric: true` mode
// handles this in one line — it compares embedded digit runs
// numerically wherever they appear in the string, so "No. 2" sorts before
// "No. 10" — rather than a hand-rolled multi-number array comparison. A
// piece with no opus at all sorts last.
function compareOpus(a: Piece, b: Piece): number {
  const av = a.workOpusNumber.value
  const bv = b.workOpusNumber.value
  if (!av && !bv) return 0
  if (!av) return 1
  if (!bv) return -1
  return av.localeCompare(bv, undefined, { numeric: true })
}
// The piece's own Publisher ID, only when set on the piece itself — one
// inherited from its book is the same for every sibling, so it can't order
// them. Same numeric comparison as opus ("No. 2" before "No. 10"); a piece
// without its own sorts last.
function compareOwnPublisherId(a: Piece, b: Piece): number {
  const av = a.publisherId.inherited ? '' : a.publisherId.value
  const bv = b.publisherId.inherited ? '' : b.publisherId.value
  if (!av && !bv) return 0
  if (!av) return 1
  if (!bv) return -1
  return av.localeCompare(bv, undefined, { numeric: true })
}
// Same "ignore a leading A/An/The" library-catalog convention the
// backend's own title sort already applies everywhere else (CLAUDE.md >
// Frontend, articleStrippedSQL) — ported client-side here since this page
// sorts its works list itself rather than through the backend's own sort
// param (personId doesn't paginate, see CLAUDE.md's own note on that, so
// the whole list is already in hand to sort locally).
function titleSortKey(title: string): string {
  return title.replace(/^(a|an|the)\s+/i, '').toLowerCase()
}
// Year written first, then opus number, then the piece's own Publisher ID,
// then title A→Z as the final tiebreaker. A work missing any of the first
// three sorts last within its tier, then alphabetically among itself.
function sortWorks(pieces: Piece[]): Piece[] {
  return [...pieces].sort((a, b) => {
    const yearDiff = workYearSortKey(a) - workYearSortKey(b)
    if (yearDiff !== 0) return yearDiff
    const opusDiff = compareOpus(a, b)
    if (opusDiff !== 0) return opusDiff
    const publisherIdDiff = compareOwnPublisherId(a, b)
    if (publisherIdDiff !== 0) return publisherIdDiff
    return titleSortKey(a.title).localeCompare(titleSortKey(b.title))
  })
}

// Only the Arranger role is called out — Composer is the expected/default
// credit on a composer's own Details page, so "as Composer" on every row
// would just be noise; only the exception is worth a badge.
function RoleBadge({ role }: { role: 'Composer' | 'Arranger' }) {
  if (role !== 'Arranger') return null
  return (
    <span className="shrink-0 rounded-full bg-badge px-2 py-0.5 font-sans text-[0.65rem] font-medium text-ink-soft">
      as Arranger
    </span>
  )
}

const THUMB_HIDE_CLASS = 'max-[501px]:hidden'
const ROW_COLLAPSE_CLASS = 'max-[501px]:grid-cols-[72px_1fr]'

function WorkThumbnail({ piece, className }: { piece: Piece; className: string }) {
  const thumbVersion = useThumbnailVersion()
  return (
    <div className={`relative overflow-hidden border border-border ${className}`}>
      <img
        src={getPieceThumbnailUrl(piece.id, piece.thumbnailPage, thumbVersion(piece.fileHash))}
        alt=""
        loading="lazy"
        ref={cancelImageOnUnmount}
        className="score-page h-full w-full object-cover object-top"
      />
    </div>
  )
}

// Right-click/long-press menu: shares PieceContextMenu with the Piece
// Library's own cards and Book Details' own PieceGrid/PieceList (see that
// file's own comment on the same pattern) rather than a separate copy —
// same favorite/edit/delete items, same hideTriggerButton convention (no
// visible "⋯" trigger; touch users get ContextMenu's built-in long-press
// instead, same as every other card using this component).
function WorkGrid({ pieces, personId }: { pieces: Piece[]; personId: number }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-3">
      {pieces.map((piece) => (
        <PieceContextMenu key={piece.id} piece={piece} hideTriggerButton siblingPieces={pieces}>
          <ClickableCard
            to={`/pieces/${piece.id}`}
            state={{ backLabel: 'Person' }}
            className="flex flex-col overflow-hidden rounded-lg border border-border bg-paper-raised text-left"
          >
            <WorkThumbnail
              piece={piece}
              className="aspect-[180/132] rounded-none border-0 border-b"
            />
            <div className="flex flex-col gap-0.5 px-2 py-1.5">
              <p className="flex min-w-0 items-center gap-1 font-display text-xs font-medium text-ink">
                <span className="truncate">{workTitle(piece)}</span>
                {piece.favorite && (
                  <span className="shrink-0 text-accent" title="Favorite">
                    <IconHeartFilled size={13} />
                  </span>
                )}
              </p>
              <p className="text-[0.65rem] text-ink-soft/80">
                {yearWrittenLabel(piece)}
                {roleFor(piece, personId) === 'Arranger' && ' • as Arranger'}
              </p>
            </div>
          </ClickableCard>
        </PieceContextMenu>
      ))}
    </div>
  )
}

function WorkList({ pieces, personId }: { pieces: Piece[]; personId: number }) {
  return (
    // Capped and centered like the libraries' list columns (768px), so a
    // short title isn't stranded across the page from its thumbnail.
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <div className="grid grid-cols-[96px_1fr_56px] gap-3 px-1.5 pb-2.5 text-xs font-medium tracking-wide text-ink-soft uppercase">
        <div className="text-center">Year</div>
        <div>Title</div>
        <div className={THUMB_HIDE_CLASS} />
      </div>
      <div>
        {pieces.map((piece) => (
          <div key={piece.id} className="border-t border-border">
            {/* The line is the wrapper's; the row reaches past it, so its hover fill covers the lines and keeps its corners. */}
            <PieceContextMenu piece={piece} hideTriggerButton siblingPieces={pieces}>
              <ClickableCard
                to={`/pieces/${piece.id}`}
                state={{ backLabel: 'Person' }}
                className={`grid grid-cols-[96px_1fr_56px] items-center gap-3 relative -mx-1.5 -my-px px-3 py-2.75 rounded-md text-left hover:bg-paper-hover ${ROW_COLLAPSE_CLASS}`}
              >
                <div className="text-center text-sm font-medium tabular-nums text-ink">
                  {yearWrittenLabel(piece)}
                </div>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 font-display text-sm font-medium text-ink">
                    {workTitle(piece)}
                    {piece.favorite && (
                      <span className="text-accent" title="Favorite">
                        <IconHeartFilled size={13} />
                      </span>
                    )}
                    <RoleBadge role={roleFor(piece, personId)} />
                  </p>
                  <p className="mt-0.5 text-xs text-ink-soft">{workMetaLine(piece)}</p>
                  {/* Effective values, inherited from the book included — unlike
                    Book Details, where every row shares that book and its
                    inherited pills would just repeat it. Here the pieces come
                    from many books (or none). */}
                  <TagPills
                    practiceStatus={piece.practiceStatus}
                    keys={piece.keys}
                    sheetType={piece.sheetType.value}
                    instruments={piece.instruments.values}
                    userTags={piece.userTags}
                    className="mt-1.5"
                  />
                </div>
                <WorkThumbnail
                  piece={piece}
                  className={`h-[42px] w-14 rounded-md ${THUMB_HIDE_CLASS}`}
                />
              </ClickableCard>
            </PieceContextMenu>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Split People — reuses the real, shared TagComboBox (pillStyle="paper",
// multiple) as its ordered replacement-picker, wired to POST
// /api/people/{id}/split.
// ---------------------------------------------------------------------

function SplitPeopleModal({
  open,
  onClose,
  person,
  otherPeople,
  workCount,
  onConfirm,
  isSubmitting,
}: {
  open: boolean
  onClose: () => void
  person: Person
  otherPeople: Tag[]
  workCount: number
  onConfirm: (names: string[]) => void
  isSubmitting: boolean
}) {
  const [replacements, setReplacements] = useState<Tag[]>([])

  function handleClose() {
    setReplacements([])
    onClose()
  }
  function handleConfirm() {
    onConfirm(replacements.map((r) => r.name))
  }

  const names = replacements.map((r) => r.name)
  const previewLine =
    names.length === 0
      ? null
      : names.length === 1
        ? `This will rename "${person.name}" to "${names[0]}" — every piece and book credit stays exactly where it is.`
        : `This will replace "${person.name}"'s ${workCount} credits with ${joinNames(names)}, in that order.`

  return (
    <Modal
      open={open}
      onClose={handleClose}
      labelledBy="split-people-title"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={replacements.length === 0 || isSubmitting}
            className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90 disabled:opacity-50"
          >
            {isSubmitting ? 'Splitting…' : 'Split person'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <h2 id="split-people-title" className="font-display text-2xl font-medium text-ink">
            Split "{person.name}"
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            Reassign every one of this person's current piece and book credits to one or more
            replacement people, in order. "{person.name}" isn't deleted — they're just left with
            zero credits afterward.
          </p>
        </div>

        <TagComboBox
          label="Replace with"
          options={otherPeople}
          selected={replacements}
          multiple
          pillStyle="paper"
          newOptionLabel="New person"
          onChange={setReplacements}
        />

        {previewLine && (
          <div className="rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-3 py-2 text-sm text-ink-soft">
            {previewLine}
          </div>
        )}
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------

export function PersonDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const personId = Number(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useAuth()
  const canEdit = hasPermission(me, 'edit')
  const canDelete = hasPermission(me, 'delete')

  const [workViewMode, setWorkViewMode] = useViewPreference('person-details-works', 'list')
  const [editOpen, setEditOpen] = useState(false)
  const [splitOpen, setSplitOpen] = useState(false)
  const [uploadPortraitOpen, setUploadPortraitOpen] = useState(false)

  const {
    data: person,
    isLoading: personLoading,
    isError: personIsError,
    error: personError,
  } = useQuery({
    queryKey: ['person', personId],
    queryFn: () => getPerson(personId),
  })

  const { data: works, isLoading: worksLoading } = useQuery({
    queryKey: ['pieces', { personId }],
    queryFn: () => searchPieces({ personId }),
    enabled: !!person,
  })

  usePageTitle(person?.name)

  const { data: bookCredits } = useQuery({
    queryKey: ['books', { personId }],
    queryFn: () => listBooks({ personId }),
    enabled: !!person,
  })

  // Split People's replacement picker — every other real person in the
  // catalog, same GET /api/people source EditPieceModal.tsx/
  // EditBookModal.tsx's own composer/arranger TagComboBox fields use
  // (Stage C), reused unpaginated.
  const { data: allPeople = [] } = useQuery({
    queryKey: ['people'],
    queryFn: () => listPeople(),
    enabled: splitOpen,
  })
  const otherPeople: Tag[] = allPeople
    .filter((p) => p.id !== personId)
    .map((p) => ({ id: p.id, name: p.name }))

  // Keyboard shortcut (lib/shortcuts.ts — ignored while typing or with a
  // window open): E edits, like the header button.
  useShortcuts(
    person
      ? [
          { key: 'e', label: 'Edit person', enabled: canEdit, run: () => setEditOpen(true) },
          {
            key: 'v',
            label: 'Toggle grid / list view',
            run: () => setWorkViewMode(workViewMode === 'grid' ? 'list' : 'grid'),
          },
        ]
      : [],
    {
      title: 'Person Details',
      reference: canEdit ? { title: 'In Edit Person', rows: EDIT_WINDOW_KEYS } : undefined,
    },
  )

  const removePortraitMutation = useMutation({
    mutationFn: () => removePersonPortrait(personId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['person', personId], updated)
      queryClient.invalidateQueries({ queryKey: ['people'] })
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not remove this portrait.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deletePerson(personId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['people'] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['piece'] })
      queryClient.invalidateQueries({ queryKey: ['books'] })
      navigate('/people')
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not delete this person.')
    },
  })

  const splitMutation = useMutation({
    mutationFn: (names: string[]) => splitPerson(personId, { replacementNames: names }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['people'] })
      queryClient.invalidateQueries({ queryKey: ['person', personId] })
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['piece'] })
      queryClient.invalidateQueries({ queryKey: ['books'] })
      setSplitOpen(false)
    },
    onError: (error) => {
      showAlert(error instanceof ApiError ? error.message : 'Could not split this person.')
    },
  })

  async function handleDelete() {
    if (!person) return
    const confirmed = await confirmAction({
      title: `Delete "${person.name}"?`,
      message: "This can't be undone.",
      confirmLabel: 'Delete person',
    })
    if (confirmed) deleteMutation.mutate()
  }

  const notFound = personError instanceof ApiError && personError.code === 'NOT_FOUND'
  const sortedWorks = works ? sortWorks(works) : []

  // Both need `edit` — without it the menu is empty, and ContextMenu stays
  // out of the way.
  const avatarContextMenuItems =
    person && canEdit
      ? [
          {
            label: 'Change portrait…',
            icon: IconCamera,
            onSelect: () => setUploadPortraitOpen(true),
          },
          ...(person.hasCustomPortrait
            ? [
                {
                  label: 'Remove portrait',
                  icon: IconCameraX,
                  onSelect: () => removePortraitMutation.mutate(),
                  destructive: true,
                },
              ]
            : []),
        ]
      : []

  return (
    <div className={`${CONTENT_MAX_W} flex flex-1 flex-col gap-6 p-6 md:px-8`}>
      <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        <Link
          to="/people"
          className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
        >
          <HitArea />
          <IconArrowLeft size={24} />
          Back to People
        </Link>
        {person && (
          <div className="ml-auto flex shrink-0 items-stretch gap-2.5 touch:gap-3">
            {/* Hidden, divider and all, without `delete`; the divider
                also goes when there's nothing after it. */}
            {canDelete && (
              <>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleteMutation.isPending}
                  aria-label="Delete Person"
                  title="Delete Person"
                  className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger disabled:opacity-50 ${PHONE_SQUARE_BUTTON}`}
                >
                  <HitArea />
                  <IconTrash size={16} />
                </button>
                {canEdit && <span aria-hidden="true" className="h-6 w-px self-center bg-border" />}
              </>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setSplitOpen(true)}
                  className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent ${PHONE_BUTTON}`}
                >
                  <HitArea />
                  <IconArrowsSplit2 size={16} />
                  <span className="max-[420px]:hidden">Split People</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  aria-label="Edit person"
                  className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-[360px]:w-11 max-[360px]:px-0 ${PHONE_BUTTON}`}
                >
                  <HitArea />
                  <IconEditFilled size={16} />
                  <span className="max-[360px]:hidden">Edit person</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {personLoading && <p className="text-ink-soft">Loading…</p>}

      {personIsError && notFound && (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <h1 className="font-display text-3xl font-medium text-ink">Person not found</h1>
          <p className="text-ink-soft">They may have been deleted.</p>
        </div>
      )}

      {personIsError && !notFound && (
        <p className="text-ink-soft">
          {personError instanceof ApiError ? personError.message : 'Could not load this person.'}
        </p>
      )}

      {person && (
        <>
          <div className="@container overflow-hidden rounded-2xl border border-border bg-paper-raised shadow-sm">
            {/* Stacked until the card itself is 520px wide, then side by
                side — the same container query as Book Details' header
                (see its comment); narrower, the name and credit chips have
                no room beside the 150px avatar. items-start applies to the
                side-by-side row only, so a taller info column can't stretch
                the avatar. */}
            <div className="flex flex-col gap-6 p-7 @min-[520px]:flex-row @min-[520px]:items-start">
              {/* Camera badge is the only visible edit trigger on the
                  portrait itself — no separate always-visible toolbar
                  button, mirroring Book Details' own "no redundant
                  triggers" cover treatment. Right-click/long-press still
                  works too, same ContextMenu component Book Details uses
                  for its own cover image. */}
              <ContextMenu items={avatarContextMenuItems} hideTriggerButton>
                <div className="relative w-[150px] shrink-0">
                  <PersonAvatar person={person} className="w-full shadow-sm" />
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setUploadPortraitOpen(true)}
                      aria-label="Change portrait"
                      title="Change portrait"
                      className="absolute right-1.5 bottom-1.5 flex size-8 cursor-pointer items-center justify-center rounded-full border-2 border-paper-raised bg-scrim text-white shadow-md hover:bg-scrim/85"
                    >
                      <IconCameraFilled size={14} />
                    </button>
                  )}
                </div>
              </ContextMenu>

              <div className="min-w-0 flex-1">
                <div className="mb-2">
                  <h1 className="font-display text-2xl font-medium text-ink">{person.name}</h1>
                  {formatLifespan(person) && (
                    <p className="text-base text-ink-soft">{formatLifespan(person)}</p>
                  )}
                </div>

                {person.bio && (
                  <div className="max-w-[60ch] text-sm text-ink-soft">
                    <MarkdownText>{person.bio}</MarkdownText>
                  </div>
                )}

                {bookCredits && bookCredits.length > 0 && (
                  <div className="mt-3.5">
                    <dt className="mb-1.5 text-xs tracking-wide text-ink-soft uppercase">
                      Also credited directly on {bookCredits.length}{' '}
                      {bookCredits.length === 1 ? 'book' : 'books'}
                    </dt>
                    <dd className="flex flex-wrap gap-2">
                      {bookCredits.map((book, index) => (
                        <Link
                          key={book.id}
                          to={`/books/${book.id}`}
                          className="flex items-start gap-2 rounded-[18px] border border-border bg-paper-sunken py-[7px] pr-4 pl-[9px] text-xs text-ink hover:border-accent"
                        >
                          <span
                            className="flex size-5 shrink-0 items-center justify-center rounded-full text-white"
                            style={{
                              backgroundColor: PALETTE[index % PALETTE.length],
                            }}
                          >
                            <IconMusic size={10} />
                          </span>
                          {/* One text run, so on a narrow screen the role wraps
                              on after the title like a sentence instead of the
                              two splitting into side-by-side columns. leading-5
                              matches the 20px icon, so a one-line chip stays
                              centred; 18px corners keep it a pill. */}
                          <span className="min-w-0 leading-5">
                            <span className="font-medium">{book.bookTitle}</span>{' '}
                            <span className="text-ink-soft">
                              as{' '}
                              {book.composer.some((p) => p.id === personId)
                                ? 'Composer'
                                : 'Arranger'}
                            </span>
                          </span>
                        </Link>
                      ))}
                    </dd>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="bg-paper">
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 pb-4">
              <h2 className="font-display text-base font-bold text-ink-soft">
                {works
                  ? `${works.length} ${works.length === 1 ? 'piece' : 'pieces'} in your library`
                  : '…'}
              </h2>
              <ViewModeToggle value={workViewMode} onChange={setWorkViewMode} />
            </div>
            <div className="px-6 pb-5">
              {worksLoading && <p className="text-ink-soft">Loading…</p>}
              {works && works.length === 0 && (
                <EmptyState
                  title="No pieces yet"
                  detail="Pieces and books crediting this person will appear here."
                  className="py-6"
                />
              )}
              {works &&
                works.length > 0 &&
                (workViewMode === 'grid' ? (
                  <WorkGrid pieces={sortedWorks} personId={personId} />
                ) : (
                  <WorkList pieces={sortedWorks} personId={personId} />
                ))}
            </div>
          </div>

          <EditPersonModal person={person} open={editOpen} onClose={() => setEditOpen(false)} />
          <UploadPortraitModal
            open={uploadPortraitOpen}
            onClose={() => setUploadPortraitOpen(false)}
            personId={person.id}
            personName={person.name}
          />
          <SplitPeopleModal
            open={splitOpen}
            onClose={() => setSplitOpen(false)}
            person={person}
            otherPeople={otherPeople}
            workCount={(works?.length ?? 0) + (bookCredits?.length ?? 0)}
            onConfirm={(names) => splitMutation.mutate(names)}
            isSubmitting={splitMutation.isPending}
          />
        </>
      )}
    </div>
  )
}
