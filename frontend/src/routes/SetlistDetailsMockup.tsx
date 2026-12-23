import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  Fragment,
} from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { Link } from 'react-router-dom'
import {
  IconArchive,
  IconArrowLeft,
  IconCalendar,
  IconCalendarMinus,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconDownload,
  IconEditFilled,
  IconListDetails,
  IconPencil,
  IconPhoto,
  IconPlayerPlay,
  IconPlaylistAdd,
  IconPlaylistX,
  IconTrash,
} from '@tabler/icons-react'
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu'
import { MarkdownText } from '../components/MarkdownText'
import { Modal } from '../components/Modal'
import { ProgramImagePreview, type ProgramImageRow } from './ProgramImageMockup'
import { CONTENT_MAX_W } from '../lib/layout'
import { ALL_MOCK_SETLISTS, type MockSetlist } from '../lib/setlistsMockupFixture'
import { formatRelativeWeeks } from '../lib/relativeWeeks'
import { useMockupTitle } from '../lib/useMockupTitle'
import { EditSetlistModal } from './EditSetlistMockup'
import { EditEntryModal, type EditEntryValues } from './EditEntryMockup'
import { EditRoleModal } from './EditRoleMockup'
import { PracticeStatusStrip } from './AddToSetlistMockup'
import { formatDateOnly } from '../lib/dateOnly'
import { confirmAction } from '../lib/dialogs'
import { canCopyImage as canBrowserCopyImage, copyToClipboard } from '../lib/clipboard'
import { EDIT_WINDOW_KEYS, useShortcuts } from '../lib/shortcuts'
import { estimateTotal } from '../lib/setlistEstimate'
import { confirmRemoveCustomEntry, confirmRemovePieceEntry } from '../lib/confirmRemoveEntry'
import { PHONE_BUTTON, PHONE_CARET, PHONE_SQUARE_BUTTON } from '../lib/detailsToolbar'

// Setlists design pass, Phase 6 — the real Setlist Details page (§13),
// built against the approved Phase 2 layout (Option B, "Stats dashboard")
// and Phase 3 rough-in artifacts, both re-read in full before writing this
// file rather than working from memory of them:
//   https://claude.ai/code/artifact/f719cdf2-84ce-46dc-ad2c-e0e8fb0d0fc0
//   https://claude.ai/code/artifact/f222054f-53be-442a-9a89-173a051c795f
//
// Nested inside the real <AppShell/> (App.tsx's normal AppShell-nested
// mockup block, alongside PieceDetailsSample.tsx/AddToSetlistMockup.tsx) —
// this page's own content needs the real sidebar/topbar around it, unlike
// SidebarMockup.tsx, which replaces that shell.
//
// Two deliberate departures from what the Phase 2 artifact's markup still
// shows, both because the plan moved on past that snapshot before this
// phase started:
// - No standalone "Delete setlist" header button — decision 1's own later
//   correction ("further correction, same round") moved whole-setlist
//   deletion into the still-unbuilt Edit Setlist modal (Phase 7), the same
//   place reordering already lives. The artifact's header row still shows
//   one; this file doesn't.
// - The gig date renders as a relative label ("in 3 weeks"), not the
//   artifact's spelled-out "October 4, 2026" — decision 10 explicitly
//   extends the sidebar's own relative-date treatment to this page too
//   ("wherever a gig date is shown there"). The absolute date is kept as a
//   native `title` tooltip on that same row so it's not lost, not shown.
//
// The header date icon is a plain `IconCalendar` (passive display), not a
// repeat of any of the three already-locked calendar icons — `IconCalendarPlus`
// happens to be what the Phase 2 artifact's own date row used, but that
// reads as an accidental copy-paste from its "Add Entries" button rather
// than a real decision (Phase 2 was a layout-only pass; icon choice was
// never that phase's question). Reusing it here for a non-actionable
// display would blur the "three distinct calendar icons, three distinct
// jobs" precedent this feature otherwise holds to.
//
// The Program section originally rendered as a literal <table> at desktop
// widths, with a separate compact-list rendering below `md:` — replaced,
// direct instruction, with ONE unified list (no <table> at any width) after
// a 9-option comparison Artifact ("Program Section Redesigns":
// https://claude.ai/code/artifact/a5dbb57d-995d-4e6c-86c4-9df3efc882f5)
// explored ways to make the section read less like a spreadsheet. Option F
// won — a direct desktop scale-up of the mobile list's own already-shipped
// row shape, chosen specifically so the whole page uses one consistent
// idiom across every width instead of two unrelated ones. The row markup
// below needed no width-dependent changes to work at desktop scale: it's
// already a flex layout that simply has more room to breathe once the
// container is wider, truncating only when content genuinely doesn't fit.
//
// "Duplicate setlist" (header icon button, IconCopy) — direct instruction,
// added after this phase was first marked done. Opens a real modal (Title/
// Gig date, both optional) rather than an InfoTooltip-inert placeholder,
// same posture as Archive: the modal itself is genuinely interactive even
// though there's no backend yet. Unlike Archive, there's no local state for
// it to toggle — this fixture only ever renders the one setlist — so submit
// just closes the modal; real "create the copy and route to its own new
// Setlist Details page" behavior is a build-phase concern. A forward note
// is in the plan to add the same action to the Setlist Library's own
// right-click menu once that page gets mocked up (Phase 12).

// durationSeconds is optional on both entry kinds — Piece.duration is a
// plain, nullable, directly user-entered field (CLAUDE.md's own "Computed
// fields" deviation), not something every piece is guaranteed to have; a
// custom entry's own duration (setlist_entries.custom_duration_seconds) is
// nullable in the schema for the same reason, e.g. a freeform "Welcome &
// Announcements" row someone never bothered timing.
interface SetlistPieceEntry {
  id: string
  kind: 'piece'
  role?: string
  title: string
  // Effective opus, shown after the title in parentheses (as on Book and
  // Person Details).
  opus?: string
  composer: string
  keys: string[]
  durationSeconds?: number
  pages: number
  // The entry's description, shown under its details line.
  note?: string
}

interface SetlistCustomEntry {
  id: string
  kind: 'custom'
  // Only while counted as music, as on a piece.
  role?: string
  title: string
  durationSeconds?: number
  note?: string
  countsAsMusic?: boolean
}

type SetlistEntry = SetlistPieceEntry | SetlistCustomEntry

// Seven rows, not the Phase 2 artifact's original six — "Congregational
// Response" is added specifically to demonstrate decision 8's own resolved
// illustration in full: a custom entry with its "Count as music" toggle on
// (from the not-yet-built Edit Setlist modal) takes a real number right
// alongside the pieces around it, not just the common dash case the other
// two custom rows show. Order matches that resolved example exactly.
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

const INITIAL_ENTRIES: SetlistEntry[] = [
  {
    id: 'e1',
    kind: 'piece',
    role: 'Prelude',
    title: 'Prelude in C Major',
    opus: 'BWV 846',
    composer: 'J.S. Bach',
    keys: ['C major'],
    durationSeconds: 150,
    pages: 2,
  },
  {
    id: 'e2',
    kind: 'custom',
    title: 'Welcome & Announcements',
    durationSeconds: 180,
    note: 'Reminder: mention the bake sale sign-up sheet before the offering.',
  },
  {
    id: 'e3',
    kind: 'piece',
    role: 'Processional',
    title: 'Jesu, Joy of Man’s Desiring',
    opus: 'BWV 147',
    composer: 'J.S. Bach',
    keys: ['G major', 'D major'],
    durationSeconds: 225,
    pages: 3,
  },
  {
    id: 'e4',
    kind: 'piece',
    role: 'Offertory',
    title: 'Ave Maria',
    opus: 'D. 839',
    composer: 'Franz Schubert',
    keys: ['B♭ major'],
    durationSeconds: 255,
    pages: 4,
  },
  {
    id: 'e5',
    kind: 'piece',
    role: 'Closing Hymn',
    title: 'How Great Thou Art',
    composer: 'Carl Boberg, arr. Stuart K. Hine',
    keys: ['E♭ major', 'F major'],
    durationSeconds: 180,
    pages: 1,
    note: 'Second verse a cappella; organ back in for the last.',
  },
  {
    id: 'e6',
    kind: 'custom',
    role: 'Response',
    title: 'Congregational Response',
    durationSeconds: 120,
    countsAsMusic: true,
  },
  {
    id: 'e7',
    kind: 'custom',
    title: 'Postlude Improvisation',
    durationSeconds: 300,
  },
]

const DESCRIPTION =
  "Our regular Sunday service, followed by a fellowship reception in the parish hall. *Please note*: the organ's swell pedal is still being serviced, so dynamics will lean quieter than usual this week."

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

// Deliberate deviation from the app's standing p./pp. abbreviation here,
// direct instruction — this Program list spells "page"/"pages" out in full
// rather than abbreviating.
function formatPages(pages: number): string {
  return pages === 1 ? '1 page' : `${pages} pages`
}

// The date line under the title and the copied program's date, with its
// day of the week ("Sunday, October 4, 2026" — order and wording follow
// the viewer's locale).
function formatHeaderDate(iso: string): string {
  return formatDateOnly(iso, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
}

// Running count of "counts as music" entries (decision 8) — a piece entry
// always counts, a custom entry only when its own toggle is on. Purely a
// function of the current entry list/order, never a stored field.
function computeDisplayNumbers(entries: SetlistEntry[]): (number | null)[] {
  let n = 0
  return entries.map((entry) => {
    const counts = entry.kind === 'piece' || entry.countsAsMusic
    if (!counts) return null
    n += 1
    return n
  })
}

// "Copy program as Markdown / plain text" (design D) — the same text
// internal/handlers/setlistprogram.go's buildSetlistProgram builds, from
// this page's fixture. A fixture piece has no stored citation, so its
// Sources line is a stand-in (credit, quoted title, opus); the real one is
// the piece's full citation from Piece Details.
function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>]/g, '\\$&')
}
function buildProgramCopy(
  name: string,
  date: string,
  entries: SetlistEntry[],
  numbers: (number | null)[],
): { markdown: string; text: string } {
  const md = [`# ${escapeMarkdown(name)}`, '', escapeMarkdown(date), '']
  const pt = [name.toUpperCase(), date, '']
  const sourcesMd: string[] = []
  const sourcesPt: string[] = []
  let prevCustom = false
  entries.forEach((entry, i) => {
    const n = numbers[i]
    if (entry.kind === 'custom' && n == null) {
      if (i > 0 && !prevCustom) md.push('')
      md.push(`*${escapeMarkdown(entry.title)}*`, '')
      pt.push(`   ${entry.title}`)
      prevCustom = true
      return
    }
    prevCustom = false
    const num = n != null ? `${n}. ` : ''
    let rowMd = num
    let rowPt = num
    if (entry.role) {
      rowMd += `*${escapeMarkdown(entry.role)}:* `
      rowPt += `${entry.role}: `
    }
    if (entry.kind === 'custom') {
      // Counted as music, so bold like a piece's title.
      rowMd += `**${escapeMarkdown(entry.title)}**`
      rowPt += entry.title
    } else {
      const opus = entry.opus ? ` (${entry.opus})` : ''
      rowMd += `**${escapeMarkdown(entry.title)}**${escapeMarkdown(opus)} — ${escapeMarkdown(entry.composer)}`
      rowPt += `${entry.title}${opus} — ${entry.composer}`
      const citation = `${entry.composer}, "${entry.title}"${opus}.`
      sourcesMd.push(num + escapeMarkdown(citation))
      sourcesPt.push(num + citation)
    }
    md.push(rowMd)
    pt.push(rowPt)
  })
  while (md[md.length - 1] === '') md.pop()
  while (pt[pt.length - 1] === '') pt.pop()
  if (sourcesMd.length > 0) {
    md.push('', '## Sources', '', ...sourcesMd)
    pt.push('', 'SOURCES', ...sourcesPt)
  }
  return { markdown: md.join('\n') + '\n', text: pt.join('\n') + '\n' }
}

// Each entry's own right-click menu (decision 11: "Edit Piece"/"Remove from
// Setlist" for a piece entry, "Edit Entry"/"Remove from Setlist" for a
// custom one — no divider either way, matching PieceContextMenu.tsx's own
// real precedent). "Edit Entry" is real as of Phase 11 (EditEntryMockup.tsx)
// — "Edit Piece" stays inert (opening the real EditPieceModal for a fixture
// piece is out of this mockup's own scope, same posture every other inert
// action on this page takes for a dependency it doesn't actually have).
// A piece entry also gets "Edit Entry" (its role and description), opening
// EditRoleMockup.tsx's modal, and — as every
// piece's menu in the library has (PieceContextMenu.tsx) — Add to / Remove
// from Practice List, under the practice status strip (the menu's header).
function getEntryMenuItems(
  entry: SetlistEntry,
  onRemove: (id: string) => void,
  onEditEntry: (entry: SetlistCustomEntry) => void,
  onEditRole: (entry: SetlistPieceEntry) => void,
  onPracticeList: boolean,
  onTogglePracticeList: () => void,
): ContextMenuItem[] {
  if (entry.kind === 'piece') {
    return [
      {
        label: onPracticeList ? 'Remove from Practice List' : 'Add to Practice List',
        icon: onPracticeList ? IconPlaylistX : IconPlaylistAdd,
        onSelect: onTogglePracticeList,
      },
      { label: 'Edit piece…', icon: IconPencil, onSelect: () => {} },
      { label: 'Edit entry…', icon: IconPencil, onSelect: () => onEditRole(entry) },
      {
        label: 'Remove from setlist',
        icon: IconCalendarMinus,
        destructive: true,
        // Removed at once, so ask first.
        onSelect: () =>
          void confirmRemovePieceEntry(entry.title).then((ok) => ok && onRemove(entry.id)),
      },
    ]
  }
  return [
    { label: 'Edit entry…', icon: IconPencil, onSelect: () => onEditEntry(entry) },
    {
      label: 'Remove from setlist',
      icon: IconCalendarMinus,
      destructive: true,
      // Removed at once, and its typed-in text can't be got back: ask first.
      onSelect: () =>
        void confirmRemoveCustomEntry(entry.title).then((ok) => ok && onRemove(entry.id)),
    },
  ]
}

function KeySequence({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && (
            <span className="font-normal opacity-[0.55]" aria-hidden="true">
              ›
            </span>
          )}
          {/* text-center: at narrow widths a key name can wrap onto two
              lines ("E♭" / "major") — without this the wrapped lines
              default to left-align, so a short top word doesn't sit
              centered over the wider word below it. Same fix as
              PiecePage.tsx's own key-sequence rendering. */}
          <span className="text-center">{key}</span>
        </span>
      ))}
    </span>
  )
}

function HeaderIconButton({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-ink hover:border-accent ${PHONE_SQUARE_BUTTON}`}
    >
      <span data-hit aria-hidden="true" className="hit-area" />
      {icon}
    </button>
  )
}

export function SetlistDetailsMockup() {
  useMockupTitle('Setlist Details')

  // Non-null assertion on gigDate too, not just the .find() — 'gigDate' is
  // nullable in the shared fixture's own type now (Setlists Library's own
  // no-gig-date demo entry), but id '1' ("Sunday Morning Service") always
  // has one by construction.
  const setlist = ALL_MOCK_SETLISTS.find((s) => s.id === '1')! as MockSetlist & { gigDate: string }
  const [entries, setEntries] = useState<SetlistEntry[]>(INITIAL_ENTRIES)
  const [archived, setArchived] = useState(false)
  const [archiveModalOpen, setArchiveModalOpen] = useState(false)
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false)
  const [duplicateTitle, setDuplicateTitle] = useState('')
  const [duplicateGigDate, setDuplicateGigDate] = useState('')
  const [editSetlistOpen, setEditSetlistOpen] = useState(false)
  // Which tab EditSetlistModal lands on the next time it opens — 'details'
  // for the "Edit setlist" button/"E" shortcut, 'program' for the Program
  // section's own "Edit Program" button (the full-fold decision: both
  // trigger buttons on this page open the exact same modal instance now,
  // never a separate Edit Program modal). EditSetlistModal's own
  // `initialTab` prop re-syncs to this value on every open, not just once,
  // so the same modal instance correctly lands on a different tab
  // depending on which button was clicked last.
  const [editSetlistTab, setEditSetlistTab] = useState<'details' | 'program'>('details')

  function openEditSetlist(tab: 'details' | 'program') {
    setEditSetlistTab(tab)
    setEditSetlistOpen(true)
  }

  // The two menus under the header (Play Set's caret and Download's / Copy
  // Program's): one open at a time, and a press outside the row or Escape
  // closes it (hooks/useDismiss.ts), as on Piece Details.
  const [openMenu, setOpenMenu] = useState<'play' | 'download' | null>(null)
  const toggleMenu = (menu: 'play' | 'download') =>
    setOpenMenu((open) => (open === menu ? null : menu))
  const playMenuOpen = openMenu === 'play'
  const downloadOpen = openMenu === 'download'
  const menuRowRef = useRef<HTMLDivElement>(null)
  useDismiss(openMenu !== null, menuRowRef, () => setOpenMenu(null))
  // Practice List feedback for "Add all pieces" (mockup state: how many of
  // this set's pieces are already on the list).
  const setPieceCount = entries.filter((e) => e.kind === 'piece').length
  const [piecesOnList, setPiecesOnList] = useState(0)
  const piecesToAdd = setPieceCount - piecesOnList
  const [justAdded, setJustAdded] = useState<number | null>(null)
  const addFeedbackTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(addFeedbackTimer.current), [])

  const displayNumbers = useMemo(() => computeDisplayNumbers(entries), [entries])
  const [copyToast, setCopyToast] = useState<{ x: number; y: number } | null>(null)
  // Copy program as image (design F): the real item copies a PNG the
  // server draws; here it opens a preview of it. Copying an image needs a
  // secure connection (HTTPS, or the same computer), so over plain HTTP the
  // item saves the PNG instead; the Preview row's Connection switch shows
  // that here.
  const [programImageOpen, setProgramImageOpen] = useState(false)
  const [plainHttp, setPlainHttp] = useState(false)
  const canCopyImage = !plainHttp && canBrowserCopyImage()
  function handleCopyProgram(format: 'markdown' | 'text', event: ReactMouseEvent) {
    const { clientX: x, clientY: y } = event
    const program = buildProgramCopy(
      setlist.name,
      formatHeaderDate(setlist.gigDate),
      entries,
      displayNumbers,
    )
    setOpenMenu(null)
    void copyToClipboard(program[format]).then((copied) => {
      if (!copied) return
      setCopyToast({ x, y })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }
  // Assumes a typical length for entries without one (lib/setlistEstimate),
  // so it's shown for any non-empty program — labeled an estimate ("Est.",
  // "~") when any length was assumed.
  const duration = estimateTotal(
    entries.map((e) => ({
      isMusic: e.kind === 'piece' || !!e.countsAsMusic,
      durationSeconds: e.durationSeconds,
    })),
  )
  // The Set PDF's page count: cover, table of contents, each piece's pages,
  // a page per custom entry, and the colophon. The real one measures the
  // contents; here about 18 rows fill a page, as on Letter.
  const tocPages = Math.max(1, Math.ceil(entries.length / 18))
  const totalPages =
    2 + tocPages + entries.reduce((sum, e) => sum + (e.kind === 'piece' ? e.pages : 1), 0)

  function removeEntry(id: string) {
    setEntries((current) => current.filter((e) => e.id !== id))
  }

  // The custom entry currently open in EditEntryModal (Phase 11), or null
  // when closed — driving the modal's own `open` directly off this rather
  // than a separate boolean, so there's never a state where the modal is
  // open but has no entry to edit.
  const [editingEntry, setEditingEntry] = useState<SetlistCustomEntry | null>(null)
  // The piece entry currently open in EditRoleModal, or null.
  const [editingRoleEntry, setEditingRoleEntry] = useState<SetlistPieceEntry | null>(null)
  // Each piece's practice status and Practice List place, set from its
  // row's right-click menu (mockup state, by entry).
  const [entryStatus, setEntryStatus] = useState<Record<string, string | null>>({})
  const [entryOnList, setEntryOnList] = useState<Record<string, boolean>>({})

  function saveRole(values: { role?: string; description?: string }) {
    if (!editingRoleEntry) return
    const id = editingRoleEntry.id
    setEntries((current) =>
      current.map((e) =>
        e.id === id && e.kind === 'piece'
          ? { ...e, role: values.role, note: values.description }
          : e,
      ),
    )
  }

  // EditEntryModal's own field is named `description`, matching the Edit
  // Setlist modal's Program tab (decision 22's rename) — this page's own
  // entry shape still carries the older `note` name (decision 22's own
  // "worth reconciling... at build time" note, not yet done in mockups).
  // Translated at this one boundary rather than renaming either side.
  function saveEntryEdit(values: EditEntryValues) {
    if (!editingEntry) return
    const id = editingEntry.id
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id && entry.kind === 'custom'
          ? {
              ...entry,
              title: values.name,
              durationSeconds: values.durationSeconds,
              note: values.description,
              countsAsMusic: values.countsAsMusic,
              role: values.role,
            }
          : entry,
      ),
    )
    setEditingEntry(null)
  }

  // Same keyboard shortcuts as the real SetlistPage.tsx (lib/shortcuts.ts).
  // Download Set PDF does nothing in this mockup, so neither does D.
  const downloadMenuButtonRef = useRef<HTMLButtonElement>(null)
  function copyProgramFromKey(format: 'markdown' | 'text') {
    const rect = downloadMenuButtonRef.current?.getBoundingClientRect()
    const program = buildProgramCopy(
      setlist.name,
      formatHeaderDate(setlist.gigDate),
      entries,
      displayNumbers,
    )
    void copyToClipboard(program[format]).then((copied) => {
      if (!copied || !rect) return
      setCopyToast({ x: rect.left + rect.width / 2, y: rect.bottom })
      window.setTimeout(() => setCopyToast(null), 1200)
    })
  }
  useShortcuts(
    [
      { key: 'e', label: 'Edit setlist', run: () => openEditSetlist('details') },
      { key: 'd', label: 'Download set PDF', run: () => {} },
      { key: 'a', label: 'Download set PDF + annotations', run: () => {} },
      { key: 'c', label: 'Copy program as plain text', run: () => copyProgramFromKey('text') },
      { key: 'm', label: 'Copy program as Markdown', run: () => copyProgramFromKey('markdown') },
    ],
    { title: 'Setlist Details', reference: { title: 'In Edit Setlist', rows: EDIT_WINDOW_KEYS } },
  )

  function confirmArchiveToggle() {
    setArchived((a) => !a)
    setArchiveModalOpen(false)
  }

  function openDuplicateModal() {
    setDuplicateTitle('')
    setDuplicateGigDate('')
    setDuplicateModalOpen(true)
  }

  // Fixture-only mockup — there's no second setlist to actually create/
  // navigate to here. Real submit behavior (create the copy, route to its
  // own new Setlist Details page) is a build-phase concern.
  function confirmDuplicate() {
    setDuplicateModalOpen(false)
  }

  // Same real, hard-delete-with-confirm pattern as PiecePage.tsx/
  // BookDetailsPage.tsx's own icon-only Delete button — the shared
  // confirm dialog (lib/dialogs.ts), matching this app's standing
  // convention that a genuinely destructive whole-record delete lives on
  // the entity's own Details page (or its library right-click menu), never
  // inside its Edit modal (confirmed by reading PieceContextMenu.tsx/
  // BookContextMenu.tsx directly). A direct correction, this round — the
  // Edit Setlist modal (decision 1) originally put whole-setlist delete in
  // its own footer instead; moved here to actually match the rest of the
  // app. Real delete-then-navigate-back-to-the-Setlist-Library behavior is
  // a build-phase concern — this fixture only ever renders the one
  // setlist, so there's nowhere else to navigate to yet (same posture
  // confirmDuplicate above already takes).
  function handleDelete() {
    void confirmAction({
      title: `Delete "${setlist.name}"?`,
      message: "This can't be undone.",
      confirmLabel: 'Delete setlist',
    })
  }

  return (
    <div className={`${CONTENT_MAX_W} flex flex-1 flex-col gap-6 px-6 py-6 md:px-8`}>
      {/* The details pages' shared top toolbar (BookDetailsSample.tsx,
          PieceDetailsSample.tsx, PersonDetailsSample.tsx): Back on the
          left; on the right the red Delete with Archive beside it, a
          divider, Duplicate, and the one labeled action, Edit, last. Wraps to two
          rows at phone widths; Edit drops its label below 360px. The
          Back link returns to the mockup index, as every mockup's does. */}
      <div className="flex flex-wrap items-center justify-between gap-4 touch:gap-y-5">
        <Link
          to="/mockup"
          className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
        >
          <span data-hit aria-hidden="true" className="hit-area" />
          <IconArrowLeft size={24} />
          Back to Setlists
        </Link>
        <div className="ml-auto flex shrink-0 items-stretch gap-2.5 touch:gap-3">
          <button
            type="button"
            onClick={handleDelete}
            aria-label="Delete Setlist"
            title="Delete Setlist"
            className={`relative flex w-[38px] cursor-pointer items-center justify-center rounded-md border border-border bg-paper-raised text-danger hover:border-danger ${PHONE_SQUARE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconTrash size={16} />
          </button>
          <HeaderIconButton
            icon={<IconArchive size={16} />}
            label={archived ? 'Unarchive Setlist' : 'Archive Setlist'}
            onClick={() => setArchiveModalOpen(true)}
          />
          <span aria-hidden="true" className="h-6 w-px self-center bg-border" />
          <HeaderIconButton
            icon={<IconCopy size={16} />}
            label="Duplicate Setlist"
            onClick={openDuplicateModal}
          />
          {/* The "E" shortcut opens the same window, on its Setlist
              Details tab. */}
          <button
            type="button"
            onClick={() => openEditSetlist('details')}
            aria-label="Edit setlist"
            title="Edit setlist"
            className={`relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm whitespace-nowrap text-ink hover:border-accent max-[360px]:w-11 max-[360px]:px-0 ${PHONE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconEditFilled size={16} />
            <span className="max-[360px]:hidden">Edit setlist</span>
          </button>
        </div>
      </div>

      <div className="rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
        Reference sample — <span className="font-medium text-ink">Setlist Details</span> (design doc
        §13, Phase 6). Built against the approved Option B ("Stats dashboard") layout and Phase 3's
        rough-in decisions. Play set (moved above the description, direct instruction) is inert —
        its own dependency, the Sheet Viewer's core playback, isn't built yet; Download set PDF,
        right next to it, is a literal port of PieceDetailsSample.tsx's own Download PDF
        split-button/"+ Annotations" dropdown, relabeled for the whole set. Edit setlist, Edit
        Program, Archive, Duplicate, and Delete are genuinely interactive — Edit setlist and Edit
        Program both open EditSetlistMockup.tsx's own real modal, landed on its "Setlist
        Details"/"Program Order" tab respectively (the full-fold decision — there's no separate Edit
        Program modal anymore), Edit setlist also reachable via the "E" key (same shortcut
        PiecePage.tsx/BookDetailsPage.tsx/PersonDetailsPage.tsx already use), and Delete reuses the
        identical confirm dialog those two pages' own icon-only Delete buttons already use — each
        row can also be removed via its own right-click menu (no standalone button — too easy to hit
        by accident).
      </div>

      {/* Preview switch: flips straight between the regular and archived
          appearance, the same state the Archive/Unarchive confirm sets. */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <span>Preview:</span>
        <div className="flex overflow-hidden rounded border border-border">
          {(
            [
              ['Regular', false],
              ['Archived', true],
            ] as const
          ).map(([label, value]) => (
            <button
              key={label}
              type="button"
              aria-pressed={archived === value}
              onClick={() => setArchived(value)}
              className={`cursor-pointer px-2 py-1 ${archived === value ? 'bg-accent-fill text-white' : 'bg-paper hover:bg-paper-hover'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="ml-3">Connection:</span>
        <div className="flex overflow-hidden rounded border border-border">
          {(
            [
              ['HTTPS', false],
              ['Plain HTTP', true],
            ] as const
          ).map(([label, value]) => (
            <button
              key={label}
              type="button"
              aria-pressed={plainHttp === value}
              onClick={() => setPlainHttp(value)}
              className={`cursor-pointer px-2 py-1 ${plainHttp === value ? 'bg-accent-fill text-white' : 'bg-paper hover:bg-paper-hover'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-ink">
            {setlist.name}
            {archived && (
              <span className="ml-2 align-middle rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-paper">
                Archived
              </span>
            )}
          </h1>
          <div className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
            <IconCalendar size={16} />
            {formatHeaderDate(setlist.gigDate)}
            <span aria-hidden="true">•</span>
            {formatRelativeWeeks(setlist.gigDate, { abbreviated: false })}
          </div>
        </div>
      </div>

      {/* Play Set / Download Set PDF — the set's own primary actions, not
          record-management actions like Edit/Duplicate/Archive/Delete
          above, so they get their own row rather than joining that group.
          Tried three positions live (above the description — here, landed
          back on it after also trying between the description and the
          stats line, and below the whole description+stats block) before
          settling back here, direct instruction each time. Play kept its
          accent-solid treatment and `InfoTooltip` "coming soon" posture
          (same as before, just relabeled "Play set") — genuinely still
          blocked on the Sheet Viewer's own core playback existing first;
          direct instruction: it'll play the set's pieces one after
          another once built, with placeholder pages standing in for
          custom entries (which have no real pages of their own to show).
          Download set PDF is a literal port of PieceDetailsSample.tsx's
          own Download PDF split-button + "+ Annotations" dropdown
          (re-read directly before building this, not assumed) — same
          bordered/paper-raised pill, same clickable-but-inert main action
          (this mockup has no real concatenation endpoint to link to,
          matching how the real one has no real PDF merge either —
          nothing in this codebase does), same
          "+ Annotations" item, relabeled for the whole set rather than
          one piece. Hover
          feedback: a direct correction — an outer wrapper
          `hover:border-accent` highlighted the whole pill regardless of
          which segment was hovered, silently skipping the divider
          between them (it stayed neutral even while the outer edge went
          accent). Each segment now owns its own full border instead
          (the caret pulls `-ml-px` to overlap the label's own right
          border into one 1px seam at rest), and `hover:z-10` lifts
          whichever segment is hovered above its neighbor at that shared
          line before `hover:border-accent` recolors it — so the seam
          genuinely recolors from whichever side is actually hovered,
          not always from the same one. Same fix ported to
          `PieceDetailsSample.tsx` and the real `PiecePage.tsx`. */}
      <div ref={menuRowRef} className="flex flex-wrap items-center gap-2 touch:gap-3">
        {/* Play Set (Sheet Viewer Phase 6): opens the viewer on this set,
            in its order, for that session only — custom entries get
            placeholder pages. The caret adds every piece to the Practice
            List (custom entries skipped, pieces already there left as
            they are). */}
        <div className="relative touch:mr-3">
          <div className="flex">
            <Link
              to="/mockup/sheet-viewer?from=setlist"
              className={`relative flex cursor-pointer items-center gap-2 rounded-l-md bg-accent-fill px-4 py-2 font-display font-medium text-sm text-white hover:bg-accent-fill/90 ${PHONE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              <IconPlayerPlay size={16} />
              Play set
            </Link>
            <button
              type="button"
              onClick={() => toggleMenu('play')}
              aria-label="More play options"
              className={`relative flex cursor-pointer items-center justify-center rounded-r-md border-l border-white/25 bg-accent-fill px-2 text-white hover:bg-accent-fill/90 ${PHONE_CARET}`}
            >
              <span data-hit aria-hidden="true" className="hit-area hit-area-start" />
              <IconChevronDown size={16} />
            </button>
          </div>
          {playMenuOpen && (
            <div className="absolute top-full left-0 z-10 mt-1 w-72 rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg">
              {/* Feedback stays in the menu item (option 1): after a tap it
                  reads "Added N pieces" for a second, then the menu closes;
                  reopened, it reflects the list — "Add N more pieces…", or
                  a greyed "All pieces are on your Practice List". Nothing
                  appears in the button row. */}
              <button
                type="button"
                disabled={piecesToAdd === 0 && !justAdded}
                onClick={() => {
                  if (justAdded !== null) return
                  setJustAdded(piecesToAdd)
                  addFeedbackTimer.current = window.setTimeout(() => {
                    setOpenMenu(null)
                    setJustAdded(null)
                    setPiecesOnList(setPieceCount)
                  }, 1000)
                }}
                className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm hover:bg-paper-hover disabled:opacity-50 ${
                  justAdded !== null ? 'text-accent' : 'text-ink'
                }`}
              >
                {justAdded !== null || piecesToAdd === 0 ? (
                  <IconCheck size={16} />
                ) : (
                  <IconPlaylistAdd size={16} />
                )}
                {justAdded !== null
                  ? `Added ${justAdded} ${justAdded === 1 ? 'piece' : 'pieces'}`
                  : piecesToAdd === 0
                    ? 'All pieces are on your Practice List'
                    : piecesOnList === 0
                      ? 'Add all pieces to Practice List'
                      : `Add ${piecesToAdd} more ${piecesToAdd === 1 ? 'piece' : 'pieces'} to Practice List`}
              </button>
            </div>
          )}
        </div>

        <div className="relative">
          <div className="flex">
            {/* Both segments own a full border (not just the outer edges),
                deliberately — the second button pulls 1px left
                (`-ml-px`) to sit its own left border exactly on top of
                the first button's right border, so at rest (both
                border-border) it still reads as a single 1px seam. On
                hover, `z-10` lifts that segment's entire border above its
                neighbor's at the shared pixel line, so the accent color
                genuinely comes from whichever side is hovered — hover the
                label and the seam recolors from the label's side; hover
                the caret and it recolors from the caret's side instead,
                rather than one segment silently owning the divider no
                matter which side is hovered. */}
            <button
              type="button"
              className={`relative flex cursor-pointer items-center gap-2 rounded-l-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_BUTTON}`}
            >
              <span data-hit aria-hidden="true" className="hit-area" />
              <IconDownload size={16} />
              Download set PDF
            </button>
            <button
              ref={downloadMenuButtonRef}
              type="button"
              onClick={() => toggleMenu('download')}
              aria-label="More download and copy options"
              className={`relative -ml-px flex cursor-pointer items-center justify-center rounded-r-md border border-border bg-paper-raised px-2 text-ink transition-colors hover:z-10 hover:border-accent ${PHONE_CARET}`}
            >
              <span data-hit aria-hidden="true" className="hit-area hit-area-start" />
              <IconChevronDown size={16} />
            </button>
          </div>
          {downloadOpen && (
            <div className="absolute top-full left-0 z-10 mt-1 w-64 rounded-md border border-border bg-paper-raised py-1 text-left shadow-lg">
              {/* The real page's item (SetlistPage.tsx): the Set PDF with
                  your Sheet Viewer marks on each piece as real
                  annotations, hidden colors left out. With nothing to
                  export it fades, its reason in the same note under it. Inert here. */}
              <button
                type="button"
                className="flex w-full cursor-pointer items-start gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
              >
                <IconDownload size={16} className="mt-0.5 shrink-0 text-ink-soft" />
                <span>
                  Download set PDF + annotations
                  <span className="block text-xs text-ink-muted italic">
                    Hidden colors are left out
                  </span>
                </span>
              </button>
              <div className="my-1 h-px bg-border" />
              {(
                [
                  ['markdown', 'Copy program as Markdown'],
                  ['text', 'Copy program as plain text'],
                ] as const
              ).map(([format, label]) => (
                <button
                  key={format}
                  type="button"
                  onClick={(event) => handleCopyProgram(format, event)}
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
                >
                  <IconCopy size={16} className="shrink-0 text-ink-soft" />
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setOpenMenu(null)
                  setProgramImageOpen(true)
                }}
                className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover"
              >
                {canCopyImage ? (
                  <IconPhoto size={16} className="shrink-0 text-ink-soft" />
                ) : (
                  <IconDownload size={16} className="shrink-0 text-ink-soft" />
                )}
                {canCopyImage ? 'Copy program as image' : 'Save program as image'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Description + summary fields — locked to BookDetailsPage.tsx's own
          top-card treatment (that file's `book.description`/`fields`
          blocks), reused verbatim rather than this page's earlier labeled
          "Description" span: an unlabeled description at max-w-[60ch]
          text-[0.88rem] text-ink-soft, then a flex-wrap dt/dd row of
          all-caps label/value fields, same exact classes. Values here are
          the same Entries/Approx. Duration/Total pages the Program list's
          own sum row (decision 20) already carries — this doesn't touch
          that row, both now show the same totals. Chosen from a live
          2-option switcher (Current vs. this), since deleted. */}
      <div>
        <div className="max-w-[60ch] text-[0.88rem] text-ink-soft">
          <MarkdownText>{DESCRIPTION}</MarkdownText>
        </div>
        <div className="mt-3.5 flex flex-wrap gap-x-8 gap-y-3">
          <div className="min-w-0 break-words">
            <dt className="mb-0.5 text-[0.7rem] tracking-wide text-ink-soft uppercase">Entries</dt>
            <dd className="text-[0.88rem] text-ink">{entries.length}</dd>
          </div>
          {entries.length > 0 && (
            <div className="min-w-0 break-words">
              <dt className="mb-0.5 text-[0.7rem] tracking-wide text-ink-soft uppercase">
                {duration.estimated ? 'Est. Duration' : 'Approx. Duration'}
              </dt>
              <dd className="text-[0.88rem] text-ink">{formatDuration(duration.seconds)}</dd>
            </div>
          )}
          <div className="min-w-0 break-words">
            <dt className="mb-0.5 text-[0.7rem] tracking-wide text-ink-soft uppercase">
              Total pages
            </dt>
            <dd className="text-[0.88rem] text-ink">{totalPages}</dd>
          </div>
        </div>
      </div>

      {/* Capped narrower than the page's own max-w-6xl (CONTENT_MAX_W) —
          direct instruction, the full-width Program list read as too wide
          once real entries were in place. mx-auto too, per a direct
          follow-up (first left-flush like the description above it, then
          explicitly asked to center). max-w-3xl read as too thin once
          centered — bumped to max-w-4xl — then explicitly asked back down
          to max-w-3xl (this time rendering correctly at that width, per
          the w-full fix below, unlike the first pass through 3xl before
          that bug was found). Narrowed further still, direct instruction,
          once the Program row's own font sizes came down a step — to
          max-w-xl, applied to the real SetlistPage.tsx in the same pass.

          w-full is load-bearing, not decoration: this div is a flex item
          of the page's own outer `flex flex-col` container, and a flex
          item with an auto margin on its cross axis (mx-auto, here —
          width is the cross axis in a column flex) has that auto margin
          override `align-items: stretch` entirely, per the flexbox spec —
          without w-full, the div sizes to its own *content* width first
          and only then gets centered in the leftover space, so max-w-*
          can silently never actually be reached — confirmed live via a
          real getBoundingClientRect() measurement, not assumed from the
          classNames alone (it once rendered ~473px wide regardless of
          whether the cap said 3xl or 4xl). w-full forces it to actually
          fill the container's width up to that cap before mx-auto
          centers it. */}
      <div className="mx-auto w-full max-w-xl">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-medium text-ink">Program</h3>
          {/* Real now that the full fold (decision 23) is live — opens the
            same EditSetlistModal as the header's own "Edit setlist" button,
            landed on its "Program Order" tab instead of "Setlist Details."
            Relabeled from "Add Entries" (its own name while this depended
            on a still-unbuilt separate Edit program modal) to "Edit
            Program," matching that tab's own name, since the real action
            now covers reorder/edit/remove too, not just adding — a real
            forward note left in the plan when this was first built as
            inert, now resolved. `IconListDetails`, not `IconCalendarPlus`
            (that icon is reserved for genuinely "add to a setlist" actions
            elsewhere — the grid/list context-menu item, the Setlist
            Library's own bulk add — not this one, which is broader). */}
          <button
            type="button"
            onClick={() => openEditSetlist('program')}
            className={`relative flex cursor-pointer items-center gap-2 rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-sm text-ink hover:border-accent ${PHONE_BUTTON}`}
          >
            <span data-hit aria-hidden="true" className="hit-area" />
            <IconListDetails size={16} />
            Edit program
          </button>
        </div>

        {/* Program list (Option F, "Compact list (mobile-based)") — one
          unified rendering at every width, no <table> anywhere. Role label
          on its own small-caps line above the title, then a title row
          (number, title, duration) and a secondary line for
          composer/key/pages or a custom entry's note. No standalone "counts
          as music" tag — the number itself already implies it. No
          standalone Remove button either — too easy to hit by accident;
          reached via the row's own right-click menu instead. */}
        <div className="flex flex-col">
          {entries.map((entry, i) => {
            const number = displayNumbers[i]
            const rowContent = (
              <>
                {/* ml-10 below (×3) must match the number column's own width
                  + gap (w-8 + gap-2 = 2rem + 0.5rem = 2.5rem = ml-10) so
                  the role label/secondary line/note line up with the
                  title itself, not the number. (Was ml-6/w-4 before the
                  number column was widened/enlarged — keep these two in
                  lockstep, a previous mismatch here was a real
                  live-reported bug.) */}
                {entry.role && (entry.kind === 'piece' || entry.countsAsMusic) && (
                  <span className="ml-10 block text-[0.65rem] font-medium tracking-wide text-ink-soft uppercase [font-variant:small-caps]">
                    {entry.role}
                  </span>
                )}
                <div className="flex items-baseline gap-2">
                  {/* Centered on the title's first line: a box one title line
                    tall (text-base's 1.5rem), pinned to the row's top. */}
                  <span className="flex h-6 w-8 shrink-0 items-center justify-center self-start font-sans text-sm tabular-nums text-ink-soft">
                    {number ?? '—'}
                  </span>
                  <div className="min-w-0 flex-1">
                    {/* A custom entry counted as music (an improvisation, a
                        hymn sung from memory) takes a piece's title look;
                        other custom entries (announcements, the offering)
                        stay italics, at the same size. */}
                    <span
                      className={`block break-words ${
                        entry.kind === 'piece' || entry.countsAsMusic
                          ? 'font-display text-base font-medium text-ink'
                          : 'font-sans text-base font-normal text-ink-soft italic'
                      }`}
                    >
                      {entry.kind === 'piece' && entry.opus
                        ? `${entry.title} (${entry.opus})`
                        : entry.title}
                    </span>
                  </div>
                  {entry.durationSeconds != null && (
                    <TimeText
                      className="shrink-0 text-sm text-ink-soft"
                      text={formatDuration(entry.durationSeconds)}
                    />
                  )}
                </div>
                {entry.kind === 'piece' && (
                  <div className="ml-10 break-words text-xs text-ink-soft">
                    {entry.composer} <span aria-hidden="true">•</span>{' '}
                    <KeySequence keys={entry.keys} /> <span aria-hidden="true">•</span>{' '}
                    {formatPages(entry.pages)}
                  </div>
                )}
                {/* A piece's description sits under its details line, a
                    custom entry's under its name. */}
                {entry.note && (
                  <div className="mt-1 ml-10 rounded border border-border bg-paper-sunken px-2 py-1 text-xs leading-snug text-ink-soft">
                    {entry.note}
                  </div>
                )}
              </>
            )
            return (
              <div key={entry.id} className="border-b border-border last:border-none">
                <ContextMenu
                  hideTriggerButton
                  header={
                    entry.kind === 'piece'
                      ? (close) => (
                          <PracticeStatusStrip
                            status={entryStatus[entry.id] ?? null}
                            onChange={(status) =>
                              setEntryStatus((prev) => ({ ...prev, [entry.id]: status }))
                            }
                            close={close}
                          />
                        )
                      : undefined
                  }
                  items={getEntryMenuItems(
                    entry,
                    removeEntry,
                    setEditingEntry,
                    setEditingRoleEntry,
                    !!entryOnList[entry.id],
                    () => setEntryOnList((prev) => ({ ...prev, [entry.id]: !prev[entry.id] })),
                  )}
                >
                  {/* A piece row links to its Piece Details page (here, the
                    Piece Details mockup) — a real <Link>, matching
                    SetlistPage.tsx's ClickableCard, with its hover fill
                    over the lines around it. Custom entries don't link. */}
                  {entry.kind === 'piece' ? (
                    <Link
                      to="/mockup/piece-details"
                      state={{ backLabel: 'Setlist' }}
                      className="relative -mx-1.5 -my-px block cursor-pointer rounded-md px-1.5 py-2.75 text-left hover:bg-paper-hover"
                    >
                      {rowContent}
                    </Link>
                  ) : (
                    <div className="py-2.5">{rowContent}</div>
                  )}
                </ContextMenu>
              </div>
            )
          })}

          {/* Sum row — replaces the earlier standalone Entries/Approx.
            Duration/Total pages stat-card grid (which used to sit above
            this whole section) with a single de-emphasized caption ending
            the Program list itself. Chosen from a 5-option live-switcher
            comparison (nested vs. detached placement, row-mirrored vs.
            centered/uppercase label styling, a tinted-bar treatment) —
            kept nested as this list's own last child (no separating
            border) so it reads as a caption on the list rather than a
            stat card or another row; the previous last entry's own
            `last:border-none` no longer applies since this is now the
            container's real last child, so that row keeps its border and
            doubles as the separator above this caption. Entries
            without a duration count as a typical length (see duration);
            the total is marked "~" when any was assumed. */}
          <div className="pt-3 text-center text-xs tracking-wide text-ink-soft uppercase">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}{' '}
            <span aria-hidden="true">•</span> {totalPages} {totalPages === 1 ? 'page' : 'pages'}
            {entries.length > 0 && (
              <>
                {' '}
                <span aria-hidden="true">•</span>{' '}
                <TimeText
                  className="text-xs normal-case"
                  text={`${duration.estimated ? '~' : ''}${formatDuration(duration.seconds)}`}
                />
              </>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={archiveModalOpen}
        onClose={() => setArchiveModalOpen(false)}
        labelledBy="archive-setlist-title"
      >
        <div className="flex flex-col gap-4">
          <div>
            <h2 id="archive-setlist-title" className="font-display text-xl font-medium text-ink">
              {archived ? 'Unarchive this setlist?' : 'Archive this setlist?'}
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {archived
                ? `"${setlist.name}" will move back into your active list.`
                : `"${setlist.name}" will move out of your active list. You can unarchive it any time.`}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setArchiveModalOpen(false)}
              className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmArchiveToggle}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90"
            >
              {archived ? 'Unarchive' : 'Archive'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={duplicateModalOpen}
        onClose={() => setDuplicateModalOpen(false)}
        labelledBy="duplicate-setlist-title"
      >
        <div className="flex flex-col gap-4">
          <div>
            <h2 id="duplicate-setlist-title" className="font-display text-xl font-medium text-ink">
              Duplicate this setlist
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              Copies every entry in "{setlist.name}" into a new setlist. Both fields below are
              optional.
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
              placeholder={`${setlist.name} (Copy)`}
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
              onClick={() => setDuplicateModalOpen(false)}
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

      {/* EditSetlistMockup.tsx's own exported modal, reused directly rather
          than re-implemented here (same "exported for reuse" precedent as
          AddToSetlistPicker/EditProgramModal) — this page's own name/gig
          date/description fields are already that modal's "Setlist
          Details" tab. onSave is a no-op close, same posture as this
          page's own Duplicate confirm: real save-and-reflect-on-this-page
          behavior is a build-phase concern, not this fixture's. */}
      <EditSetlistModal
        open={editSetlistOpen}
        onClose={() => setEditSetlistOpen(false)}
        mode="edit"
        initialTab={editSetlistTab}
        initialName={setlist.name}
        initialGigDate={setlist.gigDate}
        initialDescription={DESCRIPTION}
        onSave={() => {}}
      />

      {/* Phase 11 — a custom entry's own right-click "Edit Entry" item
          (getEntryMenuItems above) opens this real, working modal for that
          one entry — `open` is driven directly off `editingEntry` being
          non-null rather than a separate boolean, so there's no state
          where the modal is open with nothing to edit. */}
      <EditEntryModal
        open={editingEntry !== null}
        onClose={() => setEditingEntry(null)}
        initialName={editingEntry?.title ?? ''}
        initialDurationSeconds={editingEntry?.durationSeconds}
        initialDescription={editingEntry?.note}
        initialCountsAsMusic={editingEntry?.countsAsMusic}
        initialRole={editingEntry?.role}
        onSave={saveEntryEdit}
      />

      <EditRoleModal
        open={editingRoleEntry !== null}
        onClose={() => setEditingRoleEntry(null)}
        pieceTitle={editingRoleEntry?.title ?? ''}
        initialRole={editingRoleEntry?.role}
        initialDescription={editingRoleEntry?.note}
        onSave={saveRole}
      />

      <Modal
        open={programImageOpen}
        onClose={() => setProgramImageOpen(false)}
        labelledBy="program-image-title"
        size="lg"
        header={
          <div>
            <h2 id="program-image-title" className="font-display text-2xl font-medium text-ink">
              Program image
            </h2>
            <p className="text-sm text-ink-soft">
              {canCopyImage
                ? 'The real item copies this as a PNG, 1080 pixels wide, and shows “Copied!”. Nothing is copied in this mockup.'
                : `Over plain HTTP the real item saves this as “${setlist.name}.png”, 1080 pixels wide. Nothing is saved in this mockup.`}
            </p>
          </div>
        }
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setProgramImageOpen(false)}
              className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90"
            >
              Done
            </button>
          </div>
        }
      >
        <div className="flex justify-center overflow-x-auto rounded-lg bg-paper-sunken p-4">
          <ProgramImagePreview
            name={setlist.name}
            date={setlist.gigDate ? formatHeaderDate(setlist.gigDate) : ''}
            rows={entries.map((entry, i): ProgramImageRow => {
              const n = displayNumbers[i]
              if (entry.kind === 'custom')
                return n == null
                  ? { kind: 'other', title: entry.title }
                  : { kind: 'music', number: n, role: entry.role, title: entry.title }
              return {
                kind: 'music',
                number: n ?? 0,
                role: entry.role,
                title: entry.title,
                opus: entry.opus,
                credit: entry.composer,
              }
            })}
          />
        </div>
      </Modal>
      {copyToast && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[140%] rounded-md bg-scrim px-2 py-1 text-xs text-white shadow-md"
          style={{ left: copyToast.x, top: copyToast.y }}
        >
          Copied!
        </div>
      )}
    </div>
  )
}
