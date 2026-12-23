import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { IconCheck, IconDots, IconPinnedFilled } from '@tabler/icons-react'
import { bindersInSidebarOrder, listBinders, MAX_PINNED_BINDERS, type Binder } from '../api/binders'
import { getUserSettings, updateUserSettings, type BinderSidebarMode } from '../api/userSettings'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { useShortcutBlocker } from '../lib/shortcuts'
import { confirmDeleteBinder, toggleBinderPin } from '../lib/binderActions'
import { BinderIcon, SmartBinderIcon } from './BinderIcons'
import { ContextMenu } from './ContextMenu'
import { EditBinderModal } from './EditBinderModal'
import { ReorderPinsModal } from './ReorderPinsModal'
import { ReplacePinModal } from './ReplacePinModal'
import { binderMenuItems } from '../lib/collectionMenus'

// The sidebar's Binders section (ported from /mockup/sidebar's
// MockSidebarBinders; 1A of https://claude.ai/artifact/LVW5icSbCvpMUE8JsjURos,
// with the later switch and cap): under Upcoming Sets, at most 5 binders —
// "Pinned first" (your pins in your order, then the rest by last opened) or
// "Only pinned" (user_settings.binder_sidebar_mode). The heading's ⋯ holds
// New Binder… (with `create`), Reorder Pinned…, View All Binders and the
// switch. On the collapsed rail it's one Binders button with a flyout of the
// same list. Shared by Sidebar.tsx and MobileNav.tsx's drawer.

function KindIcon({ binder }: { binder: Binder }) {
  const Icon = binder.savedQuery !== null ? SmartBinderIcon : BinderIcon
  return <Icon size={16} className="shrink-0 text-sidebar-text-dim" />
}

/** What the section lists: at most 5, in the sidebar's order. */
function sidebarBinders(binders: Binder[], mode: BinderSidebarMode): Binder[] {
  const ordered = bindersInSidebarOrder(binders)
  const shown = mode === 'onlyPinned' ? ordered.filter((b) => b.pinPosition !== null) : ordered
  return shown.slice(0, MAX_PINNED_BINDERS)
}

const menuItem =
  'flex w-full cursor-pointer items-center gap-2 px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover'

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

function BindersMenu({
  mode,
  onMode,
  onNew,
  onReorder,
  canReorder,
  onNavigate,
}: {
  mode: BinderSidebarMode
  onMode: (m: BinderSidebarMode) => void
  /** Left out without `create`. */
  onNew?: () => void
  onReorder: () => void
  canReorder: boolean
  onNavigate?: () => void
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
            {onNew && item('New Binder…', onNew)}
            {canReorder && item('Reorder Pinned…', onReorder)}
            <Link
              to="/binders"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onNavigate?.()
              }}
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

// The collapsed rail's Binders button: hover (with a mouse) or tap opens a
// flyout beside it with the expanded section's list, then All binders (N).
// Portaled and fixed-positioned, since the rail's scroll area would clip it.
function RailBinders({ shown, total }: { shown: Binder[]; total: number }) {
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
                key={b.id}
                to={`/binders/${b.id}`}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-1.5 font-display text-sm font-medium text-sidebar-text hover:bg-sidebar-menu-hover"
              >
                <KindIcon binder={b} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {b.pinPosition !== null && (
                  <IconPinnedFilled size={12} className="shrink-0 text-sidebar-text-dim" />
                )}
              </Link>
            ))}
            <Link
              to="/binders"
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

// `onNavigate` runs on every link click and before a window opens — the
// phone drawer passes its own close.
export function BindersSection({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean
  onNavigate?: () => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canCreate = hasPermission(useAuth(), 'create')
  const { data: binders = [] } = useQuery({ queryKey: ['binders'], queryFn: () => listBinders() })
  const { data: settings } = useQuery({ queryKey: ['user-settings'], queryFn: getUserSettings })
  const mode = settings?.binderSidebarMode ?? 'pinnedFirst'
  const [reorderOpen, setReorderOpen] = useState(false)
  const [reorderOpens, setReorderOpens] = useState(0)
  const [newOpen, setNewOpen] = useState(false)
  const [newOpens, setNewOpens] = useState(0)
  const [editing, setEditing] = useState<Binder | null>(null)
  const [editOpens, setEditOpens] = useState(0)
  const [replacing, setReplacing] = useState<Binder | null>(null)
  const { pathname } = useLocation()
  const shown = sidebarBinders(binders, mode)

  // Each binder's right-click / long-press menu: the Binders library card's
  // items (lib/binderActions.ts). The phone drawer closes first.
  const menuItems = (b: Binder) =>
    binderMenuItems({
      pinned: b.pinPosition !== null,
      onEdit: () => {
        onNavigate?.()
        setEditOpens((n) => n + 1)
        setEditing(b)
      },
      onTogglePin: () => {
        void toggleBinderPin(b, binders, queryClient).then((r) => {
          if (r === 'full') {
            onNavigate?.()
            setReplacing(b)
          }
        })
      },
      onDelete: () => void remove(b),
    })
  async function remove(b: Binder) {
    onNavigate?.()
    if (!(await confirmDeleteBinder(b, queryClient))) return
    setEditing(null)
    // Deleting the binder on screen leaves its page for the library.
    if (pathname.startsWith(`/binders/${b.id}`)) navigate('/binders')
  }

  async function setMode(next: BinderSidebarMode) {
    if (!settings || next === mode) return
    // Shown at once; the save follows.
    queryClient.setQueryData(['user-settings'], { ...settings, binderSidebarMode: next })
    try {
      const saved = await updateUserSettings({ ...settings, binderSidebarMode: next })
      queryClient.setQueryData(['user-settings'], saved)
    } catch {
      queryClient.invalidateQueries({ queryKey: ['user-settings'] })
    }
  }

  const windows = (
    <>
      <ReorderPinsModal
        key={`reorder-${reorderOpens}`}
        open={reorderOpen}
        binders={binders}
        onClose={() => setReorderOpen(false)}
      />
      {canCreate && (
        <EditBinderModal
          key={`new-${newOpens}`}
          open={newOpen}
          binder={null}
          onClose={() => setNewOpen(false)}
          onSaved={(saved) => navigate(`/binders/${saved.id}`)}
        />
      )}
      <EditBinderModal
        key={`edit-${editOpens}`}
        open={editing !== null}
        binder={editing}
        onClose={() => setEditing(null)}
        onDelete={() => editing && void remove(editing)}
      />
      <ReplacePinModal binder={replacing} binders={binders} onClose={() => setReplacing(null)} />
    </>
  )

  // Without `create` and with no binders there's nothing to show or start.
  if (binders.length === 0 && !canCreate) return null

  if (collapsed) {
    // Hidden with no binders at all, as the rail shows nothing for an empty
    // Upcoming Sets.
    if (binders.length === 0) return null
    return (
      <div className="mt-3 flex flex-col items-center px-2">
        <RailBinders shown={shown} total={binders.length} />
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
          onMode={(m) => void setMode(m)}
          onNew={
            canCreate
              ? () => {
                  onNavigate?.()
                  setNewOpens((n) => n + 1)
                  setNewOpen(true)
                }
              : undefined
          }
          onReorder={() => {
            onNavigate?.()
            setReorderOpens((n) => n + 1)
            setReorderOpen(true)
          }}
          canReorder={binders.some((b) => b.pinPosition !== null)}
          onNavigate={onNavigate}
        />
      </div>
      {empty ? (
        <p className="mt-1 px-2 py-1.5 text-sm text-sidebar-text-dim/60 italic">{empty}</p>
      ) : (
        <div className="mt-1 flex flex-col gap-1">
          {shown.map((b) => (
            <ContextMenu key={b.id} hideTriggerButton items={menuItems(b)}>
              <NavLink
                to={`/binders/${b.id}`}
                onClick={onNavigate}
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
                {b.pinPosition !== null && mode === 'pinnedFirst' && (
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
