import { useState, Fragment } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowLeft, IconPlus } from '@tabler/icons-react'
import { ClickableCard } from '../components/ClickableCard'
import { ContextMenu } from '../components/ContextMenu'
import { Modal } from '../components/Modal'
import { CONTENT_MAX_W } from '../lib/layout'
import { formatRelativeWeeks } from '../lib/relativeWeeks'
import {
  ALL_MOCK_SETLISTS,
  isEffectivelyArchived,
  type MockSetlist,
} from '../lib/setlistsMockupFixture'
import { useMockupTitle } from '../lib/useMockupTitle'
import { EditSetlistModal } from './EditSetlistMockup'
import { runningOrderLayout } from '../lib/runningOrder'
import { formatDateOnly, todayDateOnly } from '../lib/dateOnly'
import { confirmAction } from '../lib/dialogs'
import { useShortcuts } from '../lib/shortcuts'
import { setlistMenuItems } from '../lib/collectionMenus'
import { EmptyState } from '../components/EmptyState'

// Setlists design pass, Phase 12 — the setlists browse page (§13), built
// against Phase 4's approved artifact: Option C, one unified `/setlists`
// route with "Active"/"Archived" as two headed sections reached purely by
// scrolling, no toggle and no separate route (decision 12).
//
// Named "Setlists Library" (file/route/component, was "Setlist Archive"),
// not "Archive" — direct correction: this page is not solely an archive,
// it's the general browse-everything-you-have surface (Active is most of
// it), matching this app's own established "[Thing] Library" naming for a
// browse-all-records page (Piece/Books/People Library) — and the exact
// name already anticipated for the eventual real page, Phase 15's own
// `SetlistsLibraryPage.tsx`.
//
// A real correction against the Phase 4 artifact itself, caught on review
// (https://claude.ai/artifact/QoFEcqEqDY6Q2qKnfCzAbs): Option C's own
// cards are a **compact grid** (`grid-template-columns: repeat(auto-fill,
// minmax(210px, 1fr))`), not the horizontal list rows this file first
// shipped with — fixed below to match. Two further details pulled directly
// from that same artifact rather than re-derived from the decision text
// alone: an upcoming setlist's date row shows *both* the absolute and
// relative date together ("October 4, 2026 • in 3 weeks" — matching
// SetlistDetailsMockup.tsx's own header, which already does this), a
// past-dated one shows the bare absolute date alone (no "N weeks ago" —
// the artifact's own two archived examples do this); and *every* card in
// the Archived section carries the "Archived" badge unconditionally, not
// only the manually-archived-while-still-upcoming case this file
// originally special-cased it for.
//
// Nested inside the real <AppShell/>, same convention as
// SetlistDetailsMockup.tsx/PieceDetailsSample.tsx/AddToSetlistMockup.tsx.
//
// The shared ALL_MOCK_SETLISTS fixture (lib/setlistsMockupFixture.ts)
// gained real fields for this page specifically — entryCount/
// totalDurationSeconds/totalPages, and the explicit `archived` flag
// (decision 3's manual half) — plus a 9th entry with no gigDate at all
// (CLAUDE.md's own "verify empty states" standing rule: a setlist can
// exist with nothing scheduled yet, a real nullable case, not a corner
// case to special-case away). Copied into local state on mount so
// Archive/Unarchive and Delete below can genuinely mutate it — unlike
// Setlist Details' own Duplicate/Delete confirms (both no-ops there, since
// a single-setlist detail page has nowhere to visibly reflect the result),
// this page IS a list, so a real toggle/removal has an obvious effect to
// demonstrate.

/** Mockup copy of components/TimeText.tsx: a time in the app's figures
 * (`time-figures`), its colons raised 0.09em onto the figures' middle. */
function TimeText({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span className={`time-figures font-normal whitespace-nowrap ${className}`}>
      {text.split(':').map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="relative -top-[0.09em]">:</span>}
          {part}
        </Fragment>
      ))}
    </span>
  )
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

// Full month name, matching SetlistDetailsMockup.tsx's own header exactly
// (not the Phase 4 artifact's own abbreviated "Oct 4, 2026" sketch) — this
// feature's own real precedent, once one exists, wins over an earlier
// comparison artifact's rougher styling.
function formatAbsoluteDate(iso: string): string {
  return formatDateOnly(iso, { year: 'numeric', month: 'long', day: 'numeric' })
}

// Direct instruction, ported verbatim from the real SetlistsLibraryPage.tsx
// in the same pass — soonest gigDate first (ISO yyyy-mm-dd strings sort
// correctly as plain strings), ties broken alphabetically by name, a
// setlist with no gigDate at all sorts after every dated one regardless of
// name.
function sortActiveSetlists(setlists: MockSetlist[]): MockSetlist[] {
  return [...setlists].sort((a, b) => {
    if (a.gigDate && b.gigDate) {
      return a.gigDate !== b.gigDate
        ? a.gigDate < b.gigDate
          ? -1
          : 1
        : a.name.localeCompare(b.name)
    }
    if (a.gigDate) return -1
    if (b.gigDate) return 1
    return a.name.localeCompare(b.name)
  })
}

// Direct follow-up instruction, same round — Archived is chronological
// too, but reverse: most-recently-dated first, same as any other history/
// archive list. A manually-archived setlist with no gigDate at all sorts
// after every dated one here too, same as Active's own no-date-at-the-end
// rule.
function sortArchivedSetlists(setlists: MockSetlist[]): MockSetlist[] {
  return [...setlists].sort((a, b) => {
    if (a.gigDate && b.gigDate) {
      return a.gigDate !== b.gigDate
        ? a.gigDate > b.gigDate
          ? -1
          : 1
        : a.name.localeCompare(b.name)
    }
    if (a.gigDate) return -1
    if (b.gigDate) return 1
    return a.name.localeCompare(b.name)
  })
}

type ArchiveDirection = 'archive' | 'unarchive' | null

// Whether Archive/Unarchive is even a meaningful action for this setlist —
// a setlist archived purely because its gigDate already passed has nothing
// for the toggle to undo (the event already happened); only a still-
// upcoming setlist (active, or manually archived ahead of its own date)
// gets the action offered at all. Mirrors decision 14's confirm-gated
// mechanism (a real Modal, not an instant toggle) for consistency with
// Setlist Details' own Archive/Unarchive action. Also doubles as "is this
// setlist upcoming" for the date row below — a relative date only renders
// alongside the absolute one when there's still something to be relative
// *to*.
function archiveDirectionFor(setlist: MockSetlist): ArchiveDirection {
  const upcoming = !setlist.gigDate || setlist.gigDate >= todayDateOnly()
  if (!upcoming) return null
  return setlist.archived ? 'unarchive' : 'archive'
}

// The card's picture: its running order (B of
// https://claude.ai/artifact/RBbreoRDYFASgRrnqjpaEi). Every entry left to
// right in program order, one height, each at its own page shape, the
// opener in front and overlapping more as the program grows; up to seven,
// then +N. A custom entry shows as its Set PDF stand-in page (a diamond and
// its name in italics). Sized in shares of the card's 3:2 box.
type ProgramEntry =
  { kind: 'piece'; seed: number; landscape?: boolean } | { kind: 'custom'; name: string }

const P = (seed: number, landscape = false): ProgramEntry => ({ kind: 'piece', seed, landscape })
const C = (name: string): ProgramEntry => ({ kind: 'custom', name })

// Each fixture setlist's program (as many entries as its card says); a
// setlist made here has none.
const PROGRAMS: Record<string, ProgramEntry[]> = {
  '1': [C('Welcome'), P(1), P(2), C('Offering'), P(3), C('Benediction'), P(4)],
  '2': [P(5), P(6, true), P(7), P(8)],
  '3': [P(9), P(10), C('Reading'), P(11), P(12), P(13, true), P(14), P(15), P(16)],
  '4': [
    C('Bidding Prayer'),
    P(17),
    C('First Lesson'),
    P(18),
    C('Second Lesson'),
    P(19),
    C('Third Lesson'),
    P(20),
    C('Fourth Lesson'),
    P(21),
    P(22),
    P(23),
  ],
  '5': [P(24), P(25), P(26), P(27), P(28), P(29), C('Candle lighting'), P(30), P(31), P(32)],
  '6': [P(33, true), P(34, true), P(35), P(36), P(37), P(38)],
  '7': [P(39), P(40), P(41), P(42), P(43), P(44), P(45), P(46)],
  '8': [P(47), P(48), C('Notes from the director'), P(49), P(50)],
  '9': [P(51), P(52)],
}

function pageAspect(e: ProgramEntry): number {
  return e.kind === 'piece' && e.landscape ? 11 / 8.5 : 8.5 / 11
}

// A drawn page (the fixture has no real pages): a title bar and staves.
function ProgramSheet({ entry }: { entry: ProgramEntry }) {
  if (entry.kind === 'custom') {
    return (
      <span className="score-page flex h-full w-full flex-col items-center justify-center gap-[6%] bg-white px-[12%] text-center text-[#5c5349]">
        {/* Square by its padding: Safari gets aspect-square wrong here (CLAUDE.md). */}
        <span className="h-0 w-[7%] rotate-45 bg-[#b3a99e] pb-[7%]" />
        <span className="font-display text-[7.5px] leading-tight italic">{entry.name}</span>
      </span>
    )
  }
  const wide = entry.landscape
  const w = wide ? 96 : 72
  const h = wide ? 72 : 96
  const staves = wide ? 3 + (entry.seed % 2) : 4 + (entry.seed % 3)
  const gap = (h - 22) / staves
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="score-page block h-full w-full"
      aria-hidden="true"
    >
      <rect width={w} height={h} fill="#fff" />
      <rect
        x={w / 2 - 12 + (entry.seed % 4) * 2}
        y="7"
        width={24 - (entry.seed % 3) * 4}
        height="2.4"
        fill="#b9b2a8"
        rx="1"
      />
      {Array.from({ length: staves }, (_, st) =>
        Array.from({ length: 5 }, (_, i) => (
          <line
            key={`${st}-${i}`}
            x1="8"
            x2={w - 8}
            y1={16 + st * gap + i * 1.6}
            y2={16 + st * gap + i * 1.6}
            stroke="#8f877c"
            strokeWidth="0.45"
          />
        )),
      )}
    </svg>
  )
}

function RunningOrder({ entries }: { entries: ProgramEntry[] }) {
  if (entries.length === 0) {
    return (
      <>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="absolute h-[66%] w-[30%] rounded-[3px] border-[1.5px] border-dashed border-ink-faint bg-paper"
            style={{ left: `${14 + i * 16}%`, bottom: '14%', zIndex: 4 - i }}
          />
        ))}
        <span className="absolute inset-0 z-10 flex items-center justify-center">
          <span className="max-w-[80%] rounded-md bg-paper px-1.5 py-0.5 text-center text-xs text-ink-muted italic">
            Add pieces in Edit Setlist
          </span>
        </span>
      </>
    )
  }
  const shown = entries.slice(0, 7)
  const extra = entries.length - shown.length
  // One size for every page (the same diagonal), each at its own shape
  // (lib/runningOrder.ts, shared with the real card).
  const { widths, lefts } = runningOrderLayout(shown.map(pageAspect))

  return (
    <>
      {shown.map((e, i) => (
        // The shadow sits on this wrapper, never on the score-page drawing
        // (Dark Mode Scores' invert would light it up).
        <span
          key={i}
          className="absolute overflow-hidden rounded-[3px] border border-border bg-white shadow-md"
          style={{
            width: `${widths[i]}%`,
            aspectRatio: pageAspect(e),
            left: `${lefts[i]}%`,
            bottom: '14%',
            zIndex: 20 - i,
          }}
        >
          <ProgramSheet entry={e} />
        </span>
      ))}
      {extra > 0 && (
        <span className="absolute right-[3%] bottom-[6%] z-30 rounded-full bg-scrim px-1.5 py-0.5 text-[11px] font-semibold text-white">
          +{extra}
        </span>
      )}
    </>
  )
}

function SetlistCard({
  setlist,
  onArchiveToggle,
  onDuplicate,
  onEdit,
  onDelete,
}: {
  setlist: MockSetlist
  onArchiveToggle: (setlist: MockSetlist) => void
  onDuplicate: (setlist: MockSetlist) => void
  onEdit: (setlist: MockSetlist) => void
  onDelete: (setlist: MockSetlist) => void
}) {
  const effectivelyArchived = isEffectivelyArchived(setlist)
  const direction = archiveDirectionFor(setlist)
  const isUpcoming = direction !== null

  const items = setlistMenuItems({
    archive: direction,
    onArchiveToggle: () => onArchiveToggle(setlist),
    onEdit: () => onEdit(setlist),
    onDuplicate: () => onDuplicate(setlist),
    onDelete: () => onDelete(setlist),
  })

  return (
    <ContextMenu hideTriggerButton items={items}>
      <ClickableCard
        to="/mockup/setlist-details"
        className={`flex flex-col rounded-lg border border-border bg-paper-raised p-4 text-left hover:border-accent ${
          effectivelyArchived ? 'opacity-70' : ''
        }`}
      >
        <div className="relative mb-3 aspect-[3/2]">
          <RunningOrder entries={PROGRAMS[setlist.id] ?? []} />
        </div>
        <span className="font-display text-base font-medium text-ink">{setlist.name}</span>
        <span className="mt-1 text-xs text-ink-soft">
          {setlist.gigDate ? (
            <>
              {formatAbsoluteDate(setlist.gigDate)}
              {isUpcoming && (
                <>
                  {' '}
                  <span aria-hidden="true">•</span>{' '}
                  {formatRelativeWeeks(setlist.gigDate, { abbreviated: false })}
                </>
              )}
            </>
          ) : (
            <span className="italic">No gig date set</span>
          )}
        </span>
        <span className="mt-2 text-xs tracking-wide text-ink-soft uppercase">
          {setlist.entryCount} {setlist.entryCount === 1 ? 'entry' : 'entries'}{' '}
          <span aria-hidden="true">•</span> {setlist.totalPages}{' '}
          {setlist.totalPages === 1 ? 'page' : 'pages'}
          {setlist.totalDurationSeconds != null && (
            <>
              {' '}
              <span aria-hidden="true">•</span>{' '}
              <TimeText
                className="text-xs normal-case"
                text={`${setlist.durationEstimated ? '~' : ''}${formatDuration(setlist.totalDurationSeconds)}`}
              />
            </>
          )}
        </span>
        {effectivelyArchived && (
          <span className="mt-2 w-fit rounded bg-paper-sunken px-1.5 py-0.5 text-[0.6rem] font-semibold tracking-wide text-ink-soft uppercase">
            Archived
          </span>
        )}
      </ClickableCard>
    </ContextMenu>
  )
}

// Matches the Phase 4 artifact's own `.setlist-grid` exactly: a compact
// grid, not a list — `repeat(auto-fill, minmax(210px, 1fr))` so cards
// shrink to fit a narrow container down to one column, and multiply out to
// however many fit at 210px+ each, rather than a fixed column count.
function SetlistGrid({
  setlists,
  onArchiveToggle,
  onDuplicate,
  onEdit,
  onDelete,
}: {
  setlists: MockSetlist[]
  onArchiveToggle: (setlist: MockSetlist) => void
  onDuplicate: (setlist: MockSetlist) => void
  onEdit: (setlist: MockSetlist) => void
  onDelete: (setlist: MockSetlist) => void
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">
      {setlists.map((setlist) => (
        <SetlistCard
          key={setlist.id}
          setlist={setlist}
          onArchiveToggle={onArchiveToggle}
          onDuplicate={onDuplicate}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  )
}

export function SetlistsLibraryMockup() {
  useMockupTitle('Setlists Library')

  const [setlists, setSetlists] = useState<MockSetlist[]>(ALL_MOCK_SETLISTS)
  const [archiveTarget, setArchiveTarget] = useState<MockSetlist | null>(null)
  const [duplicateTarget, setDuplicateTarget] = useState<MockSetlist | null>(null)
  const [duplicateTitle, setDuplicateTitle] = useState('')
  const [duplicateGigDate, setDuplicateGigDate] = useState('')
  const [editTarget, setEditTarget] = useState<MockSetlist | null>(null)
  const [newSetlistOpen, setNewSetlistOpen] = useState(false)
  // N: New Setlist, as in the real SetlistsLibraryPage.tsx (lib/shortcuts.ts).
  useShortcuts([{ key: 'n', label: 'New setlist', run: () => setNewSetlistOpen(true) }], {
    title: 'Setlists',
  })

  // The Mockup line's preview of the empty states: every setlist, only the
  // archived ones, or none.
  const [preview, setPreview] = useState<'all' | 'archivedOnly' | 'none'>('all')
  const shown =
    preview === 'none'
      ? []
      : preview === 'archivedOnly'
        ? setlists.filter((s) => isEffectivelyArchived(s))
        : setlists
  const active = sortActiveSetlists(shown.filter((s) => !isEffectivelyArchived(s)))
  const archived = sortArchivedSetlists(shown.filter((s) => isEffectivelyArchived(s)))

  function openArchiveModal(setlist: MockSetlist) {
    setArchiveTarget(setlist)
  }

  function confirmArchiveToggle() {
    if (!archiveTarget) return
    const id = archiveTarget.id
    setSetlists((current) =>
      current.map((s) => (s.id === id ? { ...s, archived: !s.archived } : s)),
    )
    setArchiveTarget(null)
  }

  function openDuplicateModal(setlist: MockSetlist) {
    setDuplicateTarget(setlist)
    setDuplicateTitle('')
    setDuplicateGigDate('')
  }

  // Fixture-only mockup, same posture as Setlist Details' own Duplicate
  // confirm — there's no second setlist to actually create here. Real
  // "create the copy, route to its own new Setlist Details page" behavior
  // is a build-phase concern.
  function confirmDuplicate() {
    setDuplicateTarget(null)
  }

  async function confirmDelete(setlist: MockSetlist) {
    const confirmed = await confirmAction({
      title: `Delete "${setlist.name}"?`,
      message: "This can't be undone.",
      confirmLabel: 'Delete setlist',
    })
    if (!confirmed) return
    setSetlists((current) => current.filter((s) => s.id !== setlist.id))
  }

  const archiveDirection = archiveTarget ? archiveDirectionFor(archiveTarget) : null

  return (
    <div className={`flex flex-1 flex-col gap-6 p-6 md:px-8 ${CONTENT_MAX_W}`}>
      <Link
        to="/mockup"
        className="inline-flex w-fit items-center gap-1.5 text-sm text-ink-soft hover:text-ink"
      >
        <IconArrowLeft size={20} />
        Setlists
      </Link>

      <div className="rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
        Reference sample — <span className="font-medium text-ink">Setlists Library</span> (design
        doc §13, Phase 12, was "Setlist Archive" — renamed, since Active is most of what's here, not
        just an archive) — built against Phase 4's approved artifact (Option C: one unified page,
        sectioned by scroll, no toggle, no separate route), a compact card grid per that artifact's
        own chosen layout. Every card's own right-click menu is real (decision 19's own "Duplicate"
        forward note, plus Archive/Unarchive — which genuinely moves a card between sections — and a
        real Delete). "New Setlist"/"Edit Setlist" open the same real{' '}
        <span className="font-mono">EditSetlistModal</span> Setlist Details already uses, in its
        create/edit states — saving is a no-op close there, same posture as everywhere else this
        modal is demoed. Cards link to the one Setlist Details mockup that actually exists,
        regardless of which card you click.
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span>Library:</span>
          {(
            [
              ['all', 'Active and archived'],
              ['archivedOnly', 'Only archived'],
              ['none', 'No setlists'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPreview(value)}
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-xs ${
                preview === value
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-paper-raised text-ink hover:border-accent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-medium text-ink">Setlists</h1>
        <button
          type="button"
          onClick={() => setNewSetlistOpen(true)}
          className="flex cursor-pointer items-center gap-1.5 rounded-md bg-accent-fill px-3 py-1.5 font-display font-medium text-sm text-white hover:bg-accent-fill/90"
        >
          <IconPlus size={14} />
          New setlist
        </button>
      </div>

      {/* Empty states (B of https://claude.ai/artifact/WugkU9bJV7qPu98g5Xr4Fi):
          with no setlists, one for the page and no sections; otherwise an
          empty Active says so, and a section with nothing in it (Archived)
          isn't shown. */}
      {shown.length === 0 ? (
        <EmptyState
          title="No setlists yet"
          detail="Plan a program with New setlist, or add a piece to one from its details page."
        />
      ) : (
        <>
          <section id="active" className="flex flex-col gap-3">
            <h2 className="font-display text-lg font-medium text-ink">Active</h2>
            {active.length === 0 ? (
              <EmptyState
                title="No upcoming sets"
                detail="Archived sets are below. Plan your next one with New setlist."
              />
            ) : (
              <SetlistGrid
                setlists={active}
                onArchiveToggle={openArchiveModal}
                onDuplicate={openDuplicateModal}
                onEdit={setEditTarget}
                onDelete={confirmDelete}
              />
            )}
          </section>

          {archived.length > 0 && (
            <section id="archived" className="flex flex-col gap-3">
              <h2 className="font-display text-lg font-medium text-ink">Archived</h2>
              <SetlistGrid
                setlists={archived}
                onArchiveToggle={openArchiveModal}
                onDuplicate={openDuplicateModal}
                onEdit={setEditTarget}
                onDelete={confirmDelete}
              />
            </section>
          )}
        </>
      )}

      {/* Archive/Unarchive confirm — its own Modal rather than the shared
          confirm dialog, matching decision 14's own reasoning exactly
          (reversible, not destructive — the shared red-button dialog is
          reserved for hard deletes). Copy and button label both mirror
          SetlistDetailsMockup.tsx's own identical modal verbatim. */}
      <Modal
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        labelledBy="archive-setlist-title"
      >
        <div className="flex flex-col gap-4">
          <div>
            <h2 id="archive-setlist-title" className="font-display text-xl font-medium text-ink">
              {archiveDirection === 'unarchive'
                ? 'Unarchive this setlist?'
                : 'Archive this setlist?'}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {archiveDirection === 'unarchive'
                ? `"${archiveTarget?.name}" will move back into your active list.`
                : `"${archiveTarget?.name}" will move out of your active list. You can unarchive it any time.`}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmArchiveToggle}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90"
            >
              {archiveDirection === 'unarchive' ? 'Unarchive' : 'Archive'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Duplicate — same shape as SetlistDetailsMockup.tsx's own Duplicate
          modal verbatim, just parameterized by whichever card's own "⋯"
          menu opened it instead of a single fixed setlist. */}
      <Modal
        open={duplicateTarget !== null}
        onClose={() => setDuplicateTarget(null)}
        labelledBy="duplicate-setlist-title"
      >
        <div className="flex flex-col gap-4">
          <div>
            <h2 id="duplicate-setlist-title" className="font-display text-xl font-medium text-ink">
              Duplicate this setlist
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              Copies every entry in "{duplicateTarget?.name}" into a new setlist. Both fields below
              are optional.
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="duplicate-title" className="text-sm text-ink-soft">
              Title
            </label>
            <input
              id="duplicate-title"
              type="text"
              value={duplicateTitle}
              onChange={(event) => setDuplicateTitle(event.target.value)}
              placeholder={`${duplicateTarget?.name ?? ''} (Copy)`}
              className="rounded-md border border-border bg-paper-raised px-3 py-2 text-sm text-ink placeholder:text-ink-soft/60 focus:border-accent focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="duplicate-gig-date" className="text-sm text-ink-soft">
              Gig date
            </label>
            <input
              id="duplicate-gig-date"
              type="date"
              value={duplicateGigDate}
              onChange={(event) => setDuplicateGigDate(event.target.value)}
              className="rounded-md border border-border bg-paper-raised px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
            <span className="text-xs text-ink-soft">
              Leave blank to duplicate without a gig date.
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDuplicateTarget(null)}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmDuplicate}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90"
            >
              Duplicate
            </button>
          </div>
        </div>
      </Modal>

      {/* New Setlist — decision 3a: the same EditSetlistModal doubles as
          the create-state modal, unmodified. */}
      <EditSetlistModal
        open={newSetlistOpen}
        onClose={() => setNewSetlistOpen(false)}
        mode="create"
        onSave={() => {}}
      />

      {/* Edit Setlist — same modal, edit state, pre-filled from whichever
          card's own "⋯" menu opened it. Keyed by the target's id so
          switching from editing one card to another doesn't carry stale
          field values across, same reasoning EditSetlistMockup.tsx's own
          page-wrapper demo already documents for its mode switch. */}
      {editTarget && (
        <EditSetlistModal
          key={editTarget.id}
          open={editTarget !== null}
          onClose={() => setEditTarget(null)}
          mode="edit"
          initialName={editTarget.name}
          initialGigDate={editTarget.gigDate}
          onSave={() => {}}
        />
      )}
    </div>
  )
}
