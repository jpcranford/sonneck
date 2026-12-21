import { useRef, useState, type KeyboardEvent } from 'react'
import {
  IconArrowsSort,
  IconChevronDown,
  IconPencil,
  IconPin,
  IconPinFilled,
  IconPinnedOff,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react'
import { useMockupTitle } from '../lib/useMockupTitle'
import { CONTENT_MAX_W } from '../lib/layout'
import { EmptyState } from '../components/EmptyState'
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu'
import { ClickableCard } from '../components/ClickableCard'
import { Modal } from '../components/Modal'
import { useDismiss } from '../hooks/useDismiss'
import { useShortcuts } from '../lib/shortcuts'
import { confirmAction } from '../lib/dialogs'
import { BinderIcon, SmartBinderIcon } from './MockBinderIcons'
import { EditBinderWindow } from './BinderDetailsMockup'
import { ReorderPinsWindow } from './MockSidebarBinders'
import {
  BINDERS,
  usePinnedBinders,
  binderPieces,
  binderPiecesSorted,
  piecesText,
  summaryText,
  type MockBinder,
} from './mockBinders'
import type { MockPiece } from './mockLibraryPieces'

// The Binders library (/binders), from https://claude.ai/artifact/95HDjYDaLumEyZdUM64kHr:
// a plain page like the Setlists library's (frame 1A), a Pinned section over
// All binders (4B), fanned-pages cards with no frame (H of
// https://claude.ai/artifact/6w77QQte4Bhy3XSGt3FFAd), and New Binder as a split
// button (5A + 5B).

const PIN_LIMIT = 5

// A portrait page placeholder (the fixture has no real first pages): a title
// bar and staves, drawn per piece so the fanned pages differ a little.
function PageSheet({ piece }: { piece: MockPiece }) {
  const staves = 4 + (piece.id % 3)
  const gap = 74 / staves
  return (
    <svg
      viewBox="0 0 72 96"
      preserveAspectRatio="none"
      className="score-page block h-full w-full"
      aria-hidden="true"
    >
      <rect width="72" height="96" fill="#fff" />
      <rect
        x={22 + (piece.id % 4) * 2}
        y="7"
        width={24 - (piece.id % 3) * 4}
        height="2.4"
        fill="#b9b2a8"
        rx="1"
      />
      {Array.from({ length: staves }, (_, s) =>
        Array.from({ length: 5 }, (_, i) => (
          <line
            key={`${s}-${i}`}
            x1="8"
            x2="64"
            y1={16 + s * gap + i * 1.6}
            y2={16 + s * gap + i * 1.6}
            stroke="#8f877c"
            strokeWidth="0.45"
          />
        )),
      )}
    </svg>
  )
}

// The card's fan (H of https://claude.ai/artifact/6w77QQte4Bhy3XSGt3FFAd):
// three of the binder's pieces picked at random, fanned; an empty binder shows a
// dashed outline holding its icon. Sized in shares of the card's width, so it
// fills a narrow phone card as it does a wide one.
function FannedPages({ binder }: { binder: MockBinder }) {
  // Three pieces from anywhere in the binder, picked afresh on each visit
  // (as the real page's cover seed does), kept while the page stays open.
  const [order] = useState(() => Math.random())
  const all = binderPiecesSorted(binder)
  const pieces = all
    .map((p, i) => ({ p, k: Math.sin((i + 1) * 9301 * (order + 0.1)) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, 3)
    .map((x) => x.p)
  const angles = pieces.length === 1 ? [0] : pieces.length === 2 ? [-6, 6] : [-8, 0, 8]
  if (pieces.length === 0) {
    // B of https://claude.ai/artifact/TTB3b4rK8uaVvAunFozPK9: the fan's three
    // pages as dashed outlines where real pages would sit, with one line
    // saying how this kind fills.
    return (
      <>
        {[-8, 0, 8].map((angle, i) => (
          <span
            key={angle}
            className="absolute aspect-[3/4] w-[42%] rounded-[3px] border-[1.5px] border-dashed border-ink-faint bg-paper"
            style={{
              left: `calc(29% + ${(i - 1) * 20}%)`,
              bottom: angle === 0 ? '9%' : '4%',
              transform: `rotate(${angle}deg)`,
              zIndex: i,
            }}
          />
        ))}
        <span className="absolute inset-0 z-10 flex items-center justify-center">
          <span className="max-w-[80%] rounded-md bg-paper px-1.5 py-0.5 text-center text-xs text-ink-muted italic">
            {binder.smart ? 'Matches appear here' : 'Add pieces from any piece’s menu'}
          </span>
        </span>
      </>
    )
  }
  return (
    <>
      {pieces.map((p, i) => {
        const offset = (i - (pieces.length - 1) / 2) * 20
        return (
          <span
            key={p.id}
            className="absolute aspect-[3/4] w-[42%] overflow-hidden rounded-[3px] border border-[#d9d3ca] shadow-md"
            style={{
              left: `calc(29% + ${offset}%)`,
              bottom: angles[i] === 0 ? '9%' : '4%',
              transform: `rotate(${angles[i]}deg)`,
              zIndex: i,
            }}
          >
            <PageSheet piece={p} />
          </span>
        )
      })}
    </>
  )
}

function binderMenuItems(
  binder: MockBinder,
  pinned: boolean,
  actions: BinderActions,
): ContextMenuItem[] {
  return [
    { label: 'Edit Binder…', icon: IconPencil, onSelect: () => actions.edit(binder) },
    {
      label: pinned ? 'Unpin from sidebar' : 'Pin to sidebar',
      icon: pinned ? IconPinnedOff : IconPin,
      onSelect: () => actions.togglePin(binder),
    },
    {
      label: 'Delete…',
      icon: IconTrash,
      destructive: true,
      onSelect: () => actions.remove(binder),
    },
  ]
}

interface BinderActions {
  edit: (b: MockBinder) => void
  togglePin: (b: MockBinder) => void
  remove: (b: MockBinder) => void
}

function KindIcon({ binder, className }: { binder: MockBinder; className?: string }) {
  const Icon = binder.smart ? SmartBinderIcon : BinderIcon
  return <Icon size={16} className={`shrink-0 text-ink-soft ${className ?? ''}`} />
}

// H: no card frame. The fan stands on the page, like a Books library cover,
// with the name and line under it. On hover (F of
// https://claude.ai/artifact/HvjtasfRhJ7NL8B1nzEwUS) a faint tint and a green
// outline wrap the pages and the name together: the whole clickable card.
function BinderGridCard({
  binder,
  pinned,
  actions,
}: {
  binder: MockBinder
  pinned: boolean
  actions: BinderActions
}) {
  const count = binderPieces(binder).length
  return (
    <ContextMenu hideTriggerButton items={binderMenuItems(binder, pinned, actions)}>
      <ClickableCard
        to="/mockup/binder-details"
        className="-m-1.5 flex flex-col gap-1.5 rounded-xl p-1.5 text-left transition-colors hover:bg-accent-soft/55 hover:ring-1 hover:ring-accent hover:ring-inset"
      >
        <div className="relative aspect-[3/2] overflow-hidden">
          <FannedPages binder={binder} />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
          <p className="flex min-w-0 items-center gap-1.5 font-display text-[15px] font-medium text-ink">
            <KindIcon binder={binder} />
            <span className="truncate">{binder.name}</span>
          </p>
          <p className="truncate text-xs text-ink-soft">
            {piecesText(count)}
            {binder.smart && ` • ${summaryText(binder.smart).replace(/^Smart: /, '')}`}
          </p>
        </div>
      </ClickableCard>
    </ContextMenu>
  )
}

// New Binder as a split button (5A + 5B): the button (and N) opens the window
// with the Smart / Manual choice; the caret's items open it with a kind chosen.
// Green beside the page title, as the Setlists library's New Setlist.
function NewBinderButton({ onNew }: { onNew: (kind?: 'smart' | 'manual') => void }) {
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
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length
    items[next]?.focus()
  }
  const item =
    'flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm text-ink hover:bg-paper-hover focus-visible:bg-paper-hover'
  return (
    <div ref={ref} onKeyDown={handleKeyDown} className="relative shrink-0">
      <div className="flex overflow-hidden rounded-md bg-accent-fill text-white">
        <button
          type="button"
          onClick={() => onNew()}
          className="flex cursor-pointer items-center gap-1.5 px-3 py-1.5 font-display text-sm font-medium hover:bg-white/10"
        >
          <IconPlus size={14} />
          New Binder
        </button>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label="New binder of a kind"
          onClick={() => setOpen((v) => !v)}
          className="flex cursor-pointer items-center border-l border-white/30 px-2 hover:bg-white/10"
        >
          <IconChevronDown size={14} />
        </button>
      </div>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-border bg-paper-raised py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              setOpen(false)
              onNew('smart')
            }}
            className={item}
          >
            <SmartBinderIcon size={16} className="text-ink-soft" />
            New smart binder…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onNew('manual')
            }}
            className={item}
          >
            <BinderIcon size={16} className="text-ink-soft" />
            New manual binder…
          </button>
        </div>
      )}
    </div>
  )
}

// Pinning past the limit: the sidebar holds five pins, so you pick which one it
// replaces (the build shares this with the sidebar's Reorder Pinned… window).
function ReplacePinWindow({
  binder,
  pinned,
  onReplace,
  onClose,
}: {
  binder: MockBinder | null
  pinned: MockBinder[]
  onReplace: (oldKey: string) => void
  onClose: () => void
}) {
  return (
    <Modal
      open={binder !== null}
      onClose={onClose}
      labelledBy="replace-pin-title"
      size="sm"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="replace-pin-title" className="font-display text-xl font-medium text-ink">
            Pin “{binder?.name}”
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
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
          >
            Cancel
          </button>
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">
        The sidebar holds {PIN_LIMIT} pinned binders. Which one should this replace?
      </p>
      <div className="flex flex-col gap-1">
        {pinned.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => onReplace(b.key)}
            className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border bg-paper-raised px-3 py-2.5 text-left hover:border-accent"
          >
            <KindIcon binder={b} />
            <span className="min-w-0 flex-1 truncate font-display font-medium text-ink">
              {b.name}
            </span>
            <span className="text-sm text-ink-soft">Replace</span>
          </button>
        ))}
      </div>
    </Modal>
  )
}

export function BindersLibraryMockup() {
  useMockupTitle('Binders Library')
  const [binders, setBinders] = useState<MockBinder[]>(BINDERS)
  const [showNone, setShowNone] = useState(false)
  const [pins, setPins] = usePinnedBinders()
  // The Edit / New Binder window: what it shows stays put while it closes.
  const [windowOpen, setWindowOpen] = useState(false)
  const [editing, setEditing] = useState<MockBinder | null>(null)
  const [newKind, setNewKind] = useState<'smart' | 'manual' | undefined>(undefined)
  // Counts opens, so each one starts the window fresh (Cancel discards).
  const [opens, setOpens] = useState(0)
  const [replacing, setReplacing] = useState<MockBinder | null>(null)
  const [reorderOpen, setReorderOpen] = useState(false)
  const [reorderOpens, setReorderOpens] = useState(0)
  const [note, setNote] = useState<string | null>(null)

  function openNew(kind?: 'smart' | 'manual') {
    setOpens((n) => n + 1)
    setEditing(null)
    setNewKind(kind)
    setWindowOpen(true)
  }
  useShortcuts([{ key: 'n', label: 'New Binder', run: () => openNew() }], { title: 'Binders' })

  const actions: BinderActions = {
    edit: (b) => {
      setOpens((n) => n + 1)
      setNewKind(undefined)
      setEditing(b)
      setWindowOpen(true)
    },
    togglePin: (b) => {
      if (pins.includes(b.key)) setPins((p) => p.filter((k) => k !== b.key))
      else if (pins.length >= PIN_LIMIT) setReplacing(b)
      else setPins((p) => [...p, b.key])
    },
    remove: async (b) => {
      const ok = await confirmAction({
        title: `Delete "${b.name}"?`,
        message: 'Its pieces stay in your library. This can’t be undone.',
        confirmLabel: 'Delete binder',
      })
      if (!ok) return
      setBinders((list) => list.filter((x) => x.key !== b.key))
      setPins((p) => p.filter((k) => k !== b.key))
    },
  }

  const all = showNone ? [] : binders
  // Pins keep your order (the sidebar's); the rest go by last opened, newest
  // first, as the sidebar lists them (never opened last).
  const pinned = pins
    .map((k) => all.find((b) => b.key === k))
    .filter((b): b is MockBinder => b !== undefined)
  const rest = all
    .filter((b) => !pins.includes(b.key))
    .sort(
      (a, b) =>
        (a.openedDaysAgo ?? Number.MAX_SAFE_INTEGER) - (b.openedDaysAgo ?? Number.MAX_SAFE_INTEGER),
    )
  const gridClass =
    'grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]'

  return (
    // Frame A of https://claude.ai/artifact/95HDjYDaLumEyZdUM64kHr: a plain page
    // like the Setlists library's, a title and New Binder over the sections,
    // with no toolbar (no search, sort or list view).
    <div className={`flex flex-1 flex-col gap-6 p-6 md:px-8 ${CONTENT_MAX_W}`}>
      <div className="flex flex-col gap-2 rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
        <p>
          Design mockup — <span className="font-medium text-ink">Binders library</span>, frame A (a
          plain page). Pinned binders keep your order (Reorder changes it, as the sidebar’s ⋯ does);
          the rest go by last opened. A card opens the Binder Details mockup; right-click (or
          long-press) for Edit, Pin and Delete. Try New Binder and its caret (N). Nothing is saved.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span>Binders:</span>
          {(
            [
              [false, 'Your binders'],
              [true, 'None yet'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setShowNone(value)}
              aria-pressed={showNone === value}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${
                showNone === value
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-paper-raised text-ink hover:border-accent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {note && <p className="font-medium text-ink">{note}</p>}
      </div>

      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-medium text-ink">Binders</h1>
        <NewBinderButton onNew={openNew} />
      </div>

      {all.length === 0 && (
        <EmptyState
          title="No binders yet"
          detail="Save a search from the Library as a binder, or start one here with New Binder."
        />
      )}

      {pinned.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-1.5 font-display text-lg font-medium text-ink">
              <IconPinFilled size={15} className="text-ink-soft" />
              Pinned
            </h2>
            {/* The sidebar's Reorder Pinned… window, reached from here too. */}
            <button
              type="button"
              onClick={() => {
                setReorderOpens((n) => n + 1)
                setReorderOpen(true)
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm text-ink-soft hover:bg-paper-hover hover:text-ink"
            >
              <IconArrowsSort size={16} />
              Reorder
            </button>
          </div>
          <div className={gridClass}>
            {pinned.map((b) => (
              <BinderGridCard key={b.key} binder={b} pinned actions={actions} />
            ))}
          </div>
        </section>
      )}
      {rest.length > 0 && (
        <section className="flex flex-col gap-3">
          {pinned.length > 0 && (
            <h2 className="font-display text-lg font-medium text-ink">All binders</h2>
          )}
          <div className={gridClass}>
            {rest.map((b) => (
              <BinderGridCard key={b.key} binder={b} pinned={false} actions={actions} />
            ))}
          </div>
        </section>
      )}

      <EditBinderWindow
        key={`binder-window-${opens}`}
        open={windowOpen}
        binder={editing}
        newKind={newKind}
        onClose={() => setWindowOpen(false)}
        onDelete={() => {
          setWindowOpen(false)
          if (editing) void actions.remove(editing)
        }}
        onCreate={(name, smart) =>
          setNote(
            `“${name}” (${smart ? 'smart' : 'manual'}) would be created now, and you’d land on its page.`,
          )
        }
      />
      <ReorderPinsWindow
        key={`reorder-${reorderOpens}`}
        open={reorderOpen}
        binders={binders}
        pins={pins}
        onClose={() => setReorderOpen(false)}
        onSave={(next) => {
          setPins(next)
          setReorderOpen(false)
        }}
      />
      <ReplacePinWindow
        binder={replacing}
        pinned={pins
          .map((k) => binders.find((b) => b.key === k))
          .filter((b): b is MockBinder => b !== undefined)}
        onClose={() => setReplacing(null)}
        onReplace={(oldKey) => {
          const b = replacing
          if (b) setPins((p) => p.map((k) => (k === oldKey ? b.key : k)))
          setReplacing(null)
        }}
      />
    </div>
  )
}
