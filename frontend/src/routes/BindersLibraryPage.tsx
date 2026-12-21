import { useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArrowsSort,
  IconChevronDown,
  IconPencil,
  IconPin,
  IconPinFilled,
  IconPinnedOff,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react'
import {
  MAX_PINNED_BINDERS,
  deleteBinder,
  listBinders,
  pinOrder,
  setBinderPins,
  type Binder,
} from '../api/binders'
import { getPieceThumbnailUrl } from '../api/pieces'
import { listInstruments, listKeys, listSheetTypes, listUserTags } from '../api/lookups'
import { ApiError } from '../api/client'
import { BinderIcon, SmartBinderIcon } from '../components/BinderIcons'
import { ClickableCard } from '../components/ClickableCard'
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu'
import { EditBinderModal } from '../components/EditBinderModal'
import { EmptyState } from '../components/EmptyState'
import { ReorderPinsModal } from '../components/ReorderPinsModal'
import { ReplacePinModal } from '../components/ReplacePinModal'
import { useDismiss } from '../hooks/useDismiss'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'
import { confirmAction, showAlert } from '../lib/dialogs'
import { CONTENT_MAX_W } from '../lib/layout'
import { parseSavedQuery } from '../lib/savedQuery'
import { savedSearchChips, type ChipNames } from '../lib/savedSearchChips'
import { useShortcuts } from '../lib/shortcuts'
import { usePageTitle } from '../lib/usePageTitle'

// The Binders library (/binders), ported from /mockup/binders-library: a
// plain page like the Setlists library's (frame A of
// https://claude.ai/artifact/95HDjYDaLumEyZdUM64kHr) — the title and New
// Binder, then Pinned (your order, with Reorder) over All binders (last
// opened first). Cards are a fan of each binder's first three pages with no
// frame (H of https://claude.ai/artifact/6w77QQte4Bhy3XSGt3FFAd), tinted and
// outlined on hover (F of https://claude.ai/artifact/HvjtasfRhJ7NL8B1nzEwUS).

const GRID_CLASS =
  'grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]'

interface BinderActions {
  edit: (b: Binder) => void
  togglePin: (b: Binder) => void
  remove: (b: Binder) => void
}

// The card's fan: three of the binder's pieces picked at random, fanned,
// sized in shares of the card's width. An empty binder shows the fan as
// dashed outlines with a line on how it fills (B of
// https://claude.ai/artifact/TTB3b4rK8uaVvAunFozPK9).
function FannedPages({ binder }: { binder: Binder }) {
  const version = useThumbnailVersion()
  const covers = binder.covers.slice(0, 3)
  if (covers.length === 0) {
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
            {binder.savedQuery !== null
              ? 'Matches appear here'
              : 'Add pieces from any piece’s menu'}
          </span>
        </span>
      </>
    )
  }
  const angles = covers.length === 1 ? [0] : covers.length === 2 ? [-6, 6] : [-8, 0, 8]
  return (
    <>
      {covers.map((c, i) => (
        // Each page at its own shape: the width is fixed and the height is
        // the thumbnail's, never cropped. The shadow sits on this wrapper,
        // never on the score-page image (Dark Mode Scores' invert would light
        // it up).
        <span
          key={c.id}
          className="absolute w-[42%] overflow-hidden rounded-[3px] border border-border bg-white shadow-md"
          style={{
            left: `calc(29% + ${(i - (covers.length - 1) / 2) * 20}%)`,
            bottom: angles[i] === 0 ? '9%' : '4%',
            transform: `rotate(${angles[i]}deg)`,
            zIndex: i,
          }}
        >
          <img
            ref={cancelImageOnUnmount}
            src={getPieceThumbnailUrl(c.id, c.thumbnailPage, version(c.fileHash))}
            alt=""
            loading="lazy"
            draggable={false}
            className="score-page block h-auto w-full"
          />
        </span>
      ))}
    </>
  )
}

// The words after a smart binder's count: its search and filters as the
// summary line's chips would say them, in a plain line.
function searchWords(binder: Binder, names: ChipNames): string {
  const { query, filters } = parseSavedQuery(binder.savedQuery)
  const words = [
    ...(query.trim() ? [`“${query.trim()}”`] : []),
    ...savedSearchChips(filters, names).map((c) => (c.excluded ? `not ${c.label}` : c.label)),
  ]
  return words.length > 0 ? words.join(', ') : 'No search set'
}

function BinderGridCard({
  binder,
  names,
  menuItems,
}: {
  binder: Binder
  names: ChipNames
  menuItems: ContextMenuItem[]
}) {
  const Icon = binder.savedQuery !== null ? SmartBinderIcon : BinderIcon
  const count = `${binder.pieceCount} ${binder.pieceCount === 1 ? 'piece' : 'pieces'}`
  return (
    <ContextMenu hideTriggerButton items={menuItems}>
      <ClickableCard
        to={`/binders/${binder.id}`}
        className="-m-1.5 flex flex-col gap-1.5 rounded-xl p-1.5 text-left transition-colors hover:bg-accent-soft/55 hover:ring-1 hover:ring-accent hover:ring-inset"
      >
        <div className="relative aspect-[3/2]">
          <FannedPages binder={binder} />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
          <p className="flex min-w-0 items-center gap-1.5 font-display text-[15px] font-medium text-ink">
            <Icon size={16} className="shrink-0 text-ink-soft" />
            <span className="truncate">{binder.name}</span>
          </p>
          <p className="truncate text-xs text-ink-soft">
            {count}
            {binder.savedQuery !== null && ` • ${searchWords(binder, names)}`}
          </p>
        </div>
      </ClickableCard>
    </ContextMenu>
  )
}

// New Binder as a split button (5A + 5B): the button (and N) opens the
// window with the Smart / Manual choice; the caret's items open it with a
// kind chosen.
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

export function BindersLibraryPage() {
  usePageTitle('Binders')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Without `create`, New Binder is hidden, not faded (as New Setlist).
  const canCreate = hasPermission(useAuth(), 'create')
  // The fans show three pieces from anywhere in each binder, picked afresh
  // on each visit: one seed per mount, so a refetch (a pin, an edit) keeps
  // them still. Under ['binders'], so every binder save refreshes it.
  const [coverSeed] = useState(() => Math.floor(Math.random() * 2 ** 32))
  const { data: binders = [], isLoading } = useQuery({
    queryKey: ['binders', { coverSeed }],
    queryFn: () => listBinders(coverSeed),
  })
  // Names for the cards' saved-search words.
  const { data: keys } = useQuery({ queryKey: ['keys'], queryFn: listKeys })
  const { data: sheetTypes } = useQuery({ queryKey: ['sheet-types'], queryFn: listSheetTypes })
  const { data: instruments } = useQuery({ queryKey: ['instruments'], queryFn: listInstruments })
  const { data: userTags } = useQuery({ queryKey: ['user-tags'], queryFn: listUserTags })
  const names: ChipNames = { keys, sheetTypes, instruments, userTags }

  // The Edit / New Binder window: what it shows stays put while it closes,
  // and each open starts it fresh (Cancel discards).
  const [windowOpen, setWindowOpen] = useState(false)
  const [editing, setEditing] = useState<Binder | null>(null)
  const [newKind, setNewKind] = useState<'smart' | 'manual' | undefined>(undefined)
  const [opens, setOpens] = useState(0)
  const [replacing, setReplacing] = useState<Binder | null>(null)
  const [reorderOpen, setReorderOpen] = useState(false)
  const [reorderOpens, setReorderOpens] = useState(0)

  function openNew(kind?: 'smart' | 'manual') {
    setOpens((n) => n + 1)
    setEditing(null)
    setNewKind(kind)
    setWindowOpen(true)
  }
  useShortcuts(canCreate ? [{ key: 'n', label: 'New Binder', run: () => openNew() }] : [], {
    title: 'Binders',
  })

  const pins = pinOrder(binders)

  async function remove(b: Binder) {
    const ok = await confirmAction({
      title: `Delete "${b.name}"?`,
      message: 'Its pieces stay in your library. This can’t be undone.',
      confirmLabel: 'Delete binder',
    })
    if (!ok) return
    try {
      await deleteBinder(b.id)
      setWindowOpen(false)
      queryClient.invalidateQueries({ queryKey: ['binders'] })
      queryClient.removeQueries({ queryKey: ['binder', b.id] })
    } catch (e) {
      showAlert(e instanceof ApiError ? e.message : 'Couldn’t delete the binder.')
    }
  }

  const actions: BinderActions = {
    edit: (b) => {
      setOpens((n) => n + 1)
      setNewKind(undefined)
      setEditing(b)
      setWindowOpen(true)
    },
    togglePin: async (b) => {
      if (b.pinPosition === null && pins.length >= MAX_PINNED_BINDERS) {
        setReplacing(b)
        return
      }
      const next = b.pinPosition !== null ? pins.filter((x) => x !== b.id) : [...pins, b.id]
      try {
        await setBinderPins(next)
        queryClient.invalidateQueries({ queryKey: ['binders'] })
        queryClient.invalidateQueries({ queryKey: ['binder'] })
      } catch (e) {
        showAlert(e instanceof ApiError ? e.message : 'Couldn’t change the pin.')
      }
    },
    remove: (b) => void remove(b),
  }
  const menuItems = (b: Binder): ContextMenuItem[] => [
    { label: 'Edit Binder…', icon: IconPencil, onSelect: () => actions.edit(b) },
    {
      label: b.pinPosition !== null ? 'Unpin from sidebar' : 'Pin to sidebar',
      icon: b.pinPosition !== null ? IconPinnedOff : IconPin,
      onSelect: () => actions.togglePin(b),
    },
    { label: 'Delete…', icon: IconTrash, destructive: true, onSelect: () => actions.remove(b) },
  ]

  // Pins keep your order (the sidebar's); the rest go by last opened, newest
  // first (never opened last), then by name.
  const pinned = pins.map((id) => binders.find((b) => b.id === id)!)
  const rest = binders
    .filter((b) => b.pinPosition === null)
    .sort(
      (a, b) =>
        (b.lastOpenedAt ?? '').localeCompare(a.lastOpenedAt ?? '') || a.name.localeCompare(b.name),
    )

  return (
    <div className={`flex flex-1 flex-col gap-6 p-6 md:px-8 ${CONTENT_MAX_W}`}>
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-medium text-ink">Binders</h1>
        {canCreate && <NewBinderButton onNew={openNew} />}
      </div>

      {isLoading && <p className="text-ink-soft">Loading…</p>}

      {!isLoading && binders.length === 0 && (
        <EmptyState
          title="No binders yet"
          detail={
            canCreate
              ? 'Save a search from the Library as a binder, or start one here with New Binder.'
              : 'Binders collect pieces you choose, or every piece a saved search finds.'
          }
        />
      )}

      {pinned.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-1.5 font-display text-lg font-medium text-ink">
              <IconPinFilled size={15} className="text-ink-soft" />
              Pinned
            </h2>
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
          <div className={GRID_CLASS}>
            {pinned.map((b) => (
              <BinderGridCard key={b.id} binder={b} names={names} menuItems={menuItems(b)} />
            ))}
          </div>
        </section>
      )}
      {rest.length > 0 && (
        <section className="flex flex-col gap-3">
          {pinned.length > 0 && (
            <h2 className="font-display text-lg font-medium text-ink">All binders</h2>
          )}
          <div className={GRID_CLASS}>
            {rest.map((b) => (
              <BinderGridCard key={b.id} binder={b} names={names} menuItems={menuItems(b)} />
            ))}
          </div>
        </section>
      )}

      <EditBinderModal
        key={`binder-window-${opens}`}
        open={windowOpen}
        binder={editing}
        newKind={newKind}
        onClose={() => setWindowOpen(false)}
        onSaved={(saved) => {
          // A new binder opens on its own page.
          if (editing === null) navigate(`/binders/${saved.id}`)
        }}
        onDelete={() => {
          if (editing) void remove(editing)
        }}
      />
      <ReorderPinsModal
        key={`reorder-${reorderOpens}`}
        open={reorderOpen}
        binders={binders}
        onClose={() => setReorderOpen(false)}
      />
      <ReplacePinModal binder={replacing} binders={binders} onClose={() => setReplacing(null)} />
    </div>
  )
}
