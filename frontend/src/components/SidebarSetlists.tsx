import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { IconDots } from '@tabler/icons-react'
import { formatRelativeWeeks } from '../lib/relativeWeeks'
import { ApiError } from '../api/client'
import { deleteSetlist } from '../api/setlists'
import type { Setlist } from '../api/types'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { confirmAction, showAlert } from '../lib/dialogs'
import { duplicateSetlist, toggleSetlistArchived } from '../lib/setlistActions'
import { useShortcutBlocker } from '../lib/shortcuts'
import { useToday } from '../hooks/useToday'
import { ContextMenu } from './ContextMenu'
import { EditSetlistModal } from './EditSetlistModal'
import { setlistMenuItems } from '../lib/collectionMenus'

// Real port of SidebarMockup.tsx's own SetlistsSection/SetlistsMenu
// (Setlists design pass, Phase 5 mockup approved; this is Phase 14's real
// build) — replaces Sidebar.tsx's/MobileNav.tsx's own inert "Coming soon"
// placeholder. Shared between both real files (desktop rail + mobile
// drawer) rather than duplicated, same "one component, two call sites"
// precedent as UserMenuButton.

// The "⋯" menu — same outside-click/Escape dismiss convention as
// ContextMenu.tsx. Points at the real (if still-a-stub) /setlists index
// route — SetlistsLibraryPage.tsx isn't built for real until Phase 15, but
// the route itself is real and reachable now (scaffold-and-hide), so a
// shipped nav item never links into a /mockup/* URL.
function SetlistsMenu({ onNavigate, onNew }: { onNavigate?: () => void; onNew?: () => void }) {
  const [open, setOpen] = useState(false)
  // Page shortcuts pause while the menu is open (lib/shortcuts.ts).
  useShortcutBlocker(open)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label="More setlist options"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex size-5 cursor-pointer items-center justify-center rounded text-sidebar-text-dim hover:text-sidebar-text"
      >
        <IconDots size={14} />
      </button>
      {open && (
        // normal-case — this menu is nested inside the section heading's
        // own uppercase-styled row ("Upcoming Sets" + this trigger button
        // share one flex container), and text-transform inherits through
        // CSS regardless of this popup's own absolute positioning; without
        // it, "View all setlists"/"Archive" render as "VIEW ALL
        // SETLISTS"/"ARCHIVE" despite the source text already being
        // correctly Title Case. w-max max-w-[13rem] (not a flat w-44) —
        // shrinks to the widest item's own single-line width, capped at a
        // real ceiling rather than a guess; this menu only ever renders
        // inside the Sidebar's own 256px rail or the MobileNav drawer (max
        // 288px/85vw), both fixed, known-narrow containers, so a plain CSS
        // cap is enough (no JS viewport measurement needed, unlike
        // AddToSetlistPicker's own general-purpose floating popover). No
        // whitespace-nowrap — once content would exceed the cap, normal
        // CSS text wrapping takes over on its own, so a longer future item
        // wraps onto a second line instead of overflowing the sidebar or
        // getting clipped by it. Both fixes approved in
        // SidebarMockup.tsx first (mockup-first standing rule)
        // before landing here.
        <div className="absolute top-6 right-0 z-10 w-max max-w-[13rem] overflow-hidden rounded-md border border-sidebar-border bg-sidebar-panel py-1 shadow-lg normal-case">
          {/* New setlist… first, as New Binder… leads the Binders ⋯; left out
              without `create`. */}
          {onNew && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onNavigate?.()
                onNew()
              }}
              className="block w-full cursor-pointer px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover"
            >
              New setlist…
            </button>
          )}
          <Link
            to="/setlists"
            onClick={() => {
              setOpen(false)
              onNavigate?.()
            }}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover"
          >
            View all setlists
          </Link>
          <Link
            to="/setlists#archived"
            onClick={() => {
              setOpen(false)
              onNavigate?.()
            }}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover"
          >
            Archive
          </Link>
        </div>
      )}
    </div>
  )
}

// `setlists` is always getUpcomingSetlists' own result (or []), never the
// raw list — gigDate is guaranteed present here.
// `onNavigate` runs on every link click — the phone drawer passes its own
// close, as it does for its nav items, so picking a setlist closes it.
export function SetlistsSection({
  collapsed,
  setlists,
  onNavigate,
}: {
  collapsed: boolean
  setlists: (Setlist & { gigDate: string })[]
  onNavigate?: () => void
}) {
  const today = useToday()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const canCreate = hasPermission(useAuth(), 'create')
  const [editing, setEditing] = useState<number | null>(null)
  const [newOpen, setNewOpen] = useState(false)

  // Each setlist's right-click / long-press menu: the Setlists library card's
  // items (lib/setlistActions.ts). Every set listed here is upcoming, so
  // Archive is always offered. The phone drawer closes first (onNavigate).
  const refresh = (id: number) => {
    queryClient.invalidateQueries({ queryKey: ['setlists'] })
    queryClient.invalidateQueries({ queryKey: ['setlist', id] })
  }
  async function archive(setlist: Setlist) {
    onNavigate?.()
    const ok = await confirmAction({
      title: 'Archive this setlist?',
      message: `"${setlist.name}" will move out of your active list. You can unarchive it any time.`,
      confirmLabel: 'Archive',
      destructive: false,
    })
    if (!ok) return
    try {
      await toggleSetlistArchived(setlist)
      refresh(setlist.id)
    } catch (err) {
      showAlert(err instanceof ApiError ? err.message : 'Could not archive this setlist.')
    }
  }
  async function duplicate(setlist: Setlist) {
    onNavigate?.()
    try {
      const created = await duplicateSetlist(setlist)
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      navigate(`/setlists/${created.id}`)
    } catch (err) {
      showAlert(err instanceof ApiError ? err.message : 'Could not duplicate this setlist.')
    }
  }
  async function remove(setlist: Setlist) {
    onNavigate?.()
    const ok = await confirmAction({
      title: `Delete "${setlist.name}"?`,
      message: "This can't be undone.",
      confirmLabel: 'Delete setlist',
    })
    if (!ok) return
    try {
      await deleteSetlist(setlist.id)
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      queryClient.removeQueries({ queryKey: ['setlist', setlist.id] })
      // Deleting the setlist on screen leaves its page for the library.
      if (pathname.startsWith(`/setlists/${setlist.id}`)) navigate('/setlists')
    } catch (err) {
      showAlert(err instanceof ApiError ? err.message : 'Could not delete this setlist.')
    }
  }
  const menuItems = (setlist: Setlist) =>
    setlistMenuItems({
      archive: 'archive',
      onArchiveToggle: () => void archive(setlist),
      onEdit: () => {
        onNavigate?.()
        setEditing(setlist.id)
      },
      onDuplicate: canCreate ? () => void duplicate(setlist) : undefined,
      onDelete: () => void remove(setlist),
    })
  const editWindow = (
    <>
      {editing !== null && (
        <EditSetlistModal
          key={editing}
          open
          onClose={() => setEditing(null)}
          mode="edit"
          setlistId={editing}
        />
      )}
      {canCreate && (
        <EditSetlistModal
          open={newOpen}
          onClose={() => setNewOpen(false)}
          mode="create"
          onCreated={(created) => navigate(`/setlists/${created.id}`)}
        />
      )}
    </>
  )

  if (collapsed) {
    // Collapsed rail: no room for a label/menu row — just the same
    // single-letter-circle treatment every other collapsed nav item gets.
    // Nothing renders in the empty state either, same as any other
    // icon-only rail section with nothing to show.
    return (
      <div className="mt-6 flex flex-col items-center gap-1 px-2">
        {setlists.map((setlist) => (
          <ContextMenu key={setlist.id} hideTriggerButton items={menuItems(setlist)}>
            <NavLink
              to={`/setlists/${setlist.id}`}
              onClick={onNavigate}
              title={setlist.name}
              className={({ isActive }) =>
                `flex size-10 items-center justify-center rounded-md font-display text-base font-medium ${
                  isActive
                    ? 'bg-sidebar-panel text-sidebar-text'
                    : 'text-sidebar-text hover:bg-sidebar-hover'
                }`
              }
            >
              {setlist.name.charAt(0).toUpperCase()}
            </NavLink>
          </ContextMenu>
        ))}
        {editWindow}
      </div>
    )
  }

  return (
    <div className="mt-6 flex flex-col px-2">
      <div className="flex items-center justify-between px-2 py-0.5 text-xs tracking-wide text-sidebar-text-dim uppercase">
        <span>Upcoming sets</span>
        <SetlistsMenu
          onNavigate={onNavigate}
          onNew={canCreate ? () => setNewOpen(true) : undefined}
        />
      </div>
      {setlists.length === 0 ? (
        <p className="mt-1 px-2 py-1.5 text-sm text-sidebar-text-dim/60 italic">No upcoming sets</p>
      ) : (
        <div className="mt-1 flex flex-col gap-1">
          {setlists.map((setlist) => (
            <ContextMenu key={setlist.id} hideTriggerButton items={menuItems(setlist)}>
              <NavLink
                to={`/setlists/${setlist.id}`}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 truncate rounded-md px-2 py-1.5 font-display text-sm font-medium ${
                    isActive
                      ? 'bg-sidebar-panel text-sidebar-text'
                      : 'text-sidebar-text hover:bg-sidebar-hover'
                  }`
                }
              >
                <span className="truncate">{setlist.name}</span>
                <span className="shrink-0 font-sans text-xs font-normal text-sidebar-text-dim">
                  {formatRelativeWeeks(setlist.gigDate, { today })}
                </span>
              </NavLink>
            </ContextMenu>
          ))}
        </div>
      )}
      {editWindow}
    </div>
  )
}
