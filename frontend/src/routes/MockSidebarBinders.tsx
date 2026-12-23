import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink } from 'react-router-dom'
import { IconCheck, IconDots, IconGripVertical, IconPinnedFilled, IconX } from '@tabler/icons-react'
import { ContextMenu } from '../components/ContextMenu'
import { useShortcutBlocker } from '../lib/shortcuts'
import { Modal } from '../components/Modal'
import { BinderIcon, SmartBinderIcon } from './MockBinderIcons'
import { EditBinderWindow } from './BinderDetailsMockup'
import {
  SIDEBAR_BINDER_CAP,
  sidebarBinders,
  type BinderListMode,
  type MockBinder,
} from './mockBinders'
import { binderMenuItems } from '../lib/collectionMenus'

// The sidebar's Binders section (1A of https://claude.ai/artifact/LVW5icSbCvpMUE8JsjURos,
// with the later switch and cap): under Upcoming Sets, at most 5 binders,
// either "Pinned first" (your pins in your order, then the rest by last
// opened) or "Only pinned". The heading's ⋯ holds New Binder…, Reorder
// Pinned…, View All Binders and the switch. On the collapsed rail it's one
// Binders button with a flyout of the same list (rail option C). Shared by
// the sidebar and phone drawer mockups.

function KindIcon({ binder, size = 16 }: { binder: MockBinder; size?: number }) {
  const Icon = binder.smart ? SmartBinderIcon : BinderIcon
  return <Icon size={size} className="shrink-0 text-sidebar-text-dim" />
}

const menuItem =
  'flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover'

function BindersMenu({
  mode,
  onMode,
  onNew,
  onReorder,
  canReorder,
}: {
  mode: BinderListMode
  onMode: (m: BinderListMode) => void
  onNew: () => void
  onReorder: () => void
  canReorder: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  useOutsideClose(open, [btnRef, menuRef], () => setOpen(false))
  function toggle() {
    if (open) return setOpen(false)
    const r = btnRef.current!.getBoundingClientRect()
    const right = window.innerWidth - r.right
    // Below the ⋯ when the menu (about 230px) fits under it, else above.
    setPos(
      window.innerHeight - r.bottom > 240
        ? { right, top: r.bottom + 4 }
        : { right, bottom: window.innerHeight - r.top + 4 },
    )
    setOpen(true)
  }
  const item = (label: string, run: () => void) => (
    <button
      type="button"
      role="menuitem"
      className={menuItem}
      onClick={() => {
        setOpen(false)
        run()
      }}
    >
      {label}
    </button>
  )
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-label="More binder options"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex size-5 cursor-pointer items-center justify-center rounded text-sidebar-text-dim hover:text-sidebar-text"
      >
        <IconDots size={14} />
      </button>
      {open &&
        pos &&
        // Portaled and fixed: the sidebar's scroll area would clip it.
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={pos}
            className="fixed z-[60] w-max max-w-[13rem] overflow-hidden rounded-md border border-sidebar-border bg-sidebar-panel py-1 shadow-lg"
          >
            {item('New Binder…', onNew)}
            {canReorder && item('Reorder Pinned…', onReorder)}
            <Link
              to="/mockup/binders-library"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={menuItem}
            >
              View All Binders
            </Link>
            <div className="my-1 border-t border-sidebar-border" />
            <p className="px-3 pt-0.5 pb-1 text-[0.7rem] text-sidebar-text-dim">Show in sidebar</p>
            {(
              [
                ['pinnedFirst', 'Pinned first'],
                ['onlyPinned', 'Only pinned'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={mode === value}
                className={`${menuItem} justify-between gap-4`}
                onClick={() => {
                  onMode(value)
                  setOpen(false)
                }}
              >
                {label}
                {mode === value && (
                  <IconCheck size={14} stroke={2.5} className="shrink-0 text-sidebar-text" />
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}

// Closes a portaled menu on a press outside every one of `refs` (its trigger
// and the menu itself, which sit apart in the DOM), or Escape; page
// shortcuts pause meanwhile, as useDismiss does.
function useOutsideClose(
  open: boolean,
  refs: RefObject<HTMLElement | null>[],
  onClose: () => void,
) {
  useShortcutBlocker(open)
  const latest = useRef({ refs, onClose })
  useEffect(() => {
    latest.current = { refs, onClose }
  })
  useEffect(() => {
    if (!open) return
    function onDown(event: PointerEvent) {
      const t = event.target as Node
      if (!latest.current.refs.some((r) => r.current?.contains(t))) latest.current.onClose()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') latest.current.onClose()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
}

// Reorder Pinned…: drag by the grip (as Edit Setlist's program), × unpins,
// nothing changes until Save. The drag is captured on the list, which never
// moves, not on the row being dragged (CLAUDE.md's reorder gotcha).
export function ReorderPinsWindow({
  open,
  binders,
  pins,
  onClose,
  onSave,
}: {
  open: boolean
  binders: MockBinder[]
  pins: string[]
  onClose: () => void
  onSave: (pins: string[]) => void
}) {
  // Only pins that still name a binder.
  const [order, setOrder] = useState(() => pins.filter((k) => binders.some((b) => b.key === k)))
  const [dragging, setDragging] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ROW = 48
  function startDrag(event: ReactPointerEvent, key: string) {
    event.preventDefault()
    listRef.current?.setPointerCapture(event.pointerId)
    setDragging(key)
  }
  function onMove(event: ReactPointerEvent) {
    if (!dragging || !listRef.current) return
    const top = listRef.current.getBoundingClientRect().top
    const target = Math.max(0, Math.min(order.length - 1, Math.floor((event.clientY - top) / ROW)))
    const from = order.indexOf(dragging)
    if (from === target) return
    const next = [...order]
    next.splice(from, 1)
    next.splice(target, 0, dragging)
    setOrder(next)
  }
  const byKey = (k: string) => binders.find((b) => b.key === k)
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy="reorder-pins-title"
      size="sm"
      header={
        <div className="flex items-start justify-between gap-4">
          <h2 id="reorder-pins-title" className="font-display text-xl font-medium text-ink">
            Reorder Pinned Binders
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
            className="cursor-pointer rounded-md border border-border bg-paper-raised px-4 py-2 font-display font-medium text-ink hover:border-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(order)}
            className="cursor-pointer rounded-md bg-accent-fill px-4 py-2 font-display font-medium text-white hover:bg-accent-fill/90"
          >
            Save
          </button>
        </div>
      }
    >
      <p className="mb-3 text-sm text-ink-soft">
        Pinned binders lead the sidebar’s Binders section in this order, up to {SIDEBAR_BINDER_CAP}.
      </p>
      {order.length === 0 ? (
        <p className="text-sm text-ink-muted italic">No pinned binders.</p>
      ) : (
        <div
          ref={listRef}
          onPointerMove={onMove}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
          onLostPointerCapture={() => setDragging(null)}
          className="flex flex-col"
        >
          {order.map((k) => {
            const b = byKey(k)
            if (!b) return null
            return (
              <div
                key={k}
                style={{ height: ROW }}
                className={`flex items-center gap-2.5 rounded-md border px-2 ${
                  dragging === k
                    ? 'border-accent bg-accent-soft'
                    : 'border-transparent hover:bg-paper-hover'
                }`}
              >
                <span
                  onPointerDown={(event) => startDrag(event, k)}
                  aria-label={`Drag ${b.name}`}
                  className="flex h-full w-8 shrink-0 cursor-grab touch-none items-center justify-center text-ink-faint"
                >
                  <IconGripVertical size={18} />
                </span>
                {b.smart ? (
                  <SmartBinderIcon size={16} className="shrink-0 text-ink-soft" />
                ) : (
                  <BinderIcon size={16} className="shrink-0 text-ink-soft" />
                )}
                <span className="min-w-0 flex-1 truncate font-display font-medium text-ink">
                  {b.name}
                </span>
                <button
                  type="button"
                  onClick={() => setOrder((o) => o.filter((x) => x !== k))}
                  aria-label={`Unpin ${b.name}`}
                  className="flex size-8 cursor-pointer items-center justify-center text-ink-faint hover:text-ink"
                >
                  <IconX size={16} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

// The collapsed rail's Binders button: hover (with a mouse) or tap opens a
// flyout beside it with the expanded section's list, then All binders (N).
// Portaled and fixed-positioned, since the rail's scroll area would clip it.
function RailBinders({
  shown,
  pins,
  total,
}: {
  shown: MockBinder[]
  pins: string[]
  total: number
}) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const flyRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  // The flyout is portaled, so it sits outside the button's wrapper.
  useOutsideClose(open, [wrapRef, flyRef], () => setOpen(false))
  function show() {
    window.clearTimeout(closeTimer.current)
    if (btnRef.current) setRect(btnRef.current.getBoundingClientRect())
    setOpen(true)
  }
  function hideSoon() {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setOpen(false), 200)
  }
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  return (
    <div ref={wrapRef} className="flex justify-center">
      <button
        ref={btnRef}
        type="button"
        aria-label="Binders"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onPointerEnter={(event) => event.pointerType === 'mouse' && show()}
        onPointerLeave={(event) => event.pointerType === 'mouse' && hideSoon()}
        className={`flex size-10 cursor-pointer items-center justify-center rounded-md text-sidebar-text ${
          open ? 'bg-sidebar-panel' : 'hover:bg-sidebar-hover'
        }`}
      >
        <BinderIcon size={22} />
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            role="menu"
            onPointerEnter={() => window.clearTimeout(closeTimer.current)}
            onPointerLeave={(event) => event.pointerType === 'mouse' && hideSoon()}
            ref={flyRef}
            style={{ left: rect.right + 8, top: Math.max(8, rect.top - 8) }}
            className="fixed z-[60] w-60 rounded-lg border border-sidebar-border bg-sidebar-panel py-1.5 shadow-lg"
          >
            <p className="px-3 pt-0.5 pb-1 text-xs tracking-wide text-sidebar-text-dim uppercase">
              Binders
            </p>
            {shown.length === 0 && (
              <p className="px-3 py-1.5 text-sm text-sidebar-text-dim/60 italic">
                No pinned binders
              </p>
            )}
            {shown.map((b) => (
              <Link
                key={b.key}
                to="/mockup/binder-details"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-1.5 font-display text-sm font-medium text-sidebar-text hover:bg-sidebar-menu-hover"
              >
                <KindIcon binder={b} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {pins.includes(b.key) && (
                  <IconPinnedFilled size={12} className="shrink-0 text-sidebar-text-dim" />
                )}
              </Link>
            ))}
            <Link
              to="/mockup/binders-library"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-0.5 block px-3 py-1.5 text-sm text-sidebar-text-dim hover:bg-sidebar-menu-hover hover:text-sidebar-text"
            >
              All binders ({total})
            </Link>
          </div>,
          document.body,
        )}
    </div>
  )
}

export function BindersSection({
  collapsed,
  binders,
  pins,
  onPins,
  mode,
  onMode,
}: {
  collapsed: boolean
  binders: MockBinder[]
  pins: string[]
  onPins: (pins: string[]) => void
  mode: BinderListMode
  onMode: (m: BinderListMode) => void
}) {
  const [reorderOpen, setReorderOpen] = useState(false)
  const [reorderOpens, setReorderOpens] = useState(0)
  const [newOpen, setNewOpen] = useState(false)
  const [newOpens, setNewOpens] = useState(0)
  const [editing, setEditing] = useState<MockBinder | null>(null)
  const [editOpens, setEditOpens] = useState(0)
  const shown = sidebarBinders(binders, pins, mode)
  // A sidebar binder's right-click / long-press menu: the Binders library
  // card's items. Pinning past the cap would ask which pin to replace (the
  // library's window); the mockup leaves that out. Delete is inert.
  const binderMenu = (b: MockBinder) => {
    const pinned = pins.includes(b.key)
    return binderMenuItems({
      pinned,
      onEdit: () => {
        setEditOpens((n) => n + 1)
        setEditing(b)
      },
      onTogglePin: () => {
        if (pinned) onPins(pins.filter((k) => k !== b.key))
        else if (pins.length < SIDEBAR_BINDER_CAP) onPins([...pins, b.key])
      },
      onDelete: () => {},
    })
  }

  const windows = (
    <>
      <ReorderPinsWindow
        key={`reorder-${reorderOpens}`}
        open={reorderOpen}
        binders={binders}
        pins={pins}
        onClose={() => setReorderOpen(false)}
        onSave={(next) => {
          onPins(next)
          setReorderOpen(false)
        }}
      />
      <EditBinderWindow
        key={`new-${newOpens}`}
        open={newOpen}
        binder={null}
        onClose={() => setNewOpen(false)}
      />
      <EditBinderWindow
        key={`edit-${editOpens}`}
        open={editing !== null}
        binder={editing}
        onClose={() => setEditing(null)}
      />
    </>
  )

  if (collapsed) {
    // Hidden with no binders at all, as the rail shows nothing for an empty
    // Upcoming Sets.
    if (binders.length === 0) return null
    return (
      <div className="mt-3 flex flex-col items-center px-2">
        <RailBinders shown={shown} pins={pins} total={binders.length} />
        {windows}
      </div>
    )
  }

  const empty =
    binders.length === 0
      ? 'No binders yet'
      : mode === 'onlyPinned' && shown.length === 0
        ? 'No pinned binders'
        : null

  return (
    <div className="mt-6 flex flex-col px-2">
      <div className="flex items-center justify-between px-2 py-0.5 text-xs tracking-wide text-sidebar-text-dim uppercase">
        <span>Binders</span>
        <BindersMenu
          mode={mode}
          onMode={onMode}
          onNew={() => {
            setNewOpens((n) => n + 1)
            setNewOpen(true)
          }}
          onReorder={() => {
            setReorderOpens((n) => n + 1)
            setReorderOpen(true)
          }}
          canReorder={shown.some((b) => pins.includes(b.key))}
        />
      </div>
      {empty ? (
        <p className="mt-1 px-2 py-1.5 text-sm text-sidebar-text-dim/60 italic">{empty}</p>
      ) : (
        <div className="mt-1 flex flex-col gap-1">
          {shown.map((b) => (
            <ContextMenu key={b.key} hideTriggerButton items={binderMenu(b)}>
              <NavLink
                to="/mockup/binder-details"
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-md px-2 py-1.5 font-display text-sm font-medium ${
                    isActive
                      ? 'bg-sidebar-panel text-sidebar-text'
                      : 'text-sidebar-text hover:bg-sidebar-hover'
                  }`
                }
              >
                <KindIcon binder={b} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {pins.includes(b.key) && mode === 'pinnedFirst' && (
                  <IconPinnedFilled size={12} className="shrink-0 text-sidebar-text-dim" />
                )}
              </NavLink>
            </ContextMenu>
          ))}
        </div>
      )}
      {windows}
    </div>
  )
}
