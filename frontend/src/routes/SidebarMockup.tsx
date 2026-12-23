import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, NavLink } from 'react-router-dom'
import {
  IconLibrary,
  IconBooks,
  IconUser,
  IconCloudUpload,
  IconHeart,
  IconCircleHalf2,
  IconCircleDashed,
  IconPlaylist,
  IconCircleCheckFilled,
  IconLayoutSidebarLeftCollapseFilled,
  IconLayoutSidebarLeftExpandFilled,
  IconMenu2,
  IconX,
  IconDots,
  IconUserFilled,
  IconSelector,
  IconSettings,
  IconShieldLock,
  IconLogout,
  IconSun,
  IconMoon,
  IconDeviceDesktop,
} from '@tabler/icons-react'
import { useMockupTitle } from '../lib/useMockupTitle'
import { ContextMenu } from '../components/ContextMenu'
import { BindersSection } from './MockSidebarBinders'
import { EditSetlistModal } from './EditSetlistMockup'
import { BINDERS, usePinnedBinders, type BinderListMode } from './mockBinders'
import { formatRelativeWeeks } from '../lib/relativeWeeks'
import {
  ALL_MOCK_SETLISTS,
  getUpcomingSetlists,
  type MockSetlist,
} from '../lib/setlistsMockupFixture'
import { setlistMenuItems } from '../lib/collectionMenus'

// Setlists design pass — replaces the inert "Coming soon" placeholder
// (Sidebar.tsx/MobileNav.tsx's own SETLISTS.length === 0 branch) with the
// real design locked in across the Setlists artifact review: a divider
// above the section (same rhythm as the divider between the primary and
// secondary nav groups above it), the "Upcoming Sets" heading (a direct
// correction — an earlier pass had this foldable and labeled "Setlists";
// both dropped), up to ~5 soonest upcoming setlists sorted by gig date
// (relative-date rows, abbreviated "wks" form — the fuller "weeks"
// spelling is the Setlists Library page's own, more spacious version of the
// same underlying formatRelativeWeeks helper), and a "⋯" menu on the
// section header for "View all setlists"/"Archive" — both real as of
// Phase 12, linking to SetlistsLibraryMockup.tsx (/mockup/setlists-library).
//
// Hand-copied from Sidebar.tsx/MobileNav.tsx (nav items, collapse/drawer
// mechanics), same standing mockup convention every other sidebar-area
// mockup here already follows — not nested
// inside <AppShell/> for the same reason: this replaces the real shell's
// own Setlists section, so nesting it inside the real shell would show two
// competing sections.
//
// Fixture setlists are real Date objects computed relative to "now" at
// render time (not hardcoded relative-date strings) so the relative labels
// stay honest no matter when this mockup is actually viewed.

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ size?: number; className?: string }>
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Library', icon: IconLibrary },
  { to: '/people', label: 'People', icon: IconUser },
  { to: '/books', label: 'Books', icon: IconBooks },
  { to: '/upload', label: 'Upload', icon: IconCloudUpload },
]
const SECONDARY_NAV_ITEMS: NavItem[] = [
  { to: '/favorites', label: 'Favorites', icon: IconHeart },
  // Sheet Viewer Phase 6: opens the viewer on your Practice List, from
  // the top. Hidden without the practice permission.
  { to: '/mockup/sheet-viewer?from=list', label: 'Practice List', icon: IconPlaylist },
  { to: '/want-to-learn', label: 'Want to Learn', icon: IconCircleDashed },
  { to: '/practicing', label: 'Currently Practicing', icon: IconCircleHalf2 },
  { to: '/learned', label: 'Learned', icon: IconCircleCheckFilled },
]

// Shared fixture (lib/setlistsMockupFixture.ts) — same "my setlists"
// universe the Add to Setlist popover searches across, so its own quick
// list (computed with the same getUpcomingSetlists call) is honestly the
// same data this section shows, not just visually similar. Cap at ~5
// soonest upcoming (decision 10) — everything past this point is reached
// via the "⋯" menu's "View all setlists" item instead.
const VISIBLE_SETLISTS = getUpcomingSetlists(ALL_MOCK_SETLISTS, 5)

// The account menu at the sidebar's foot ("identity card, dark popup"),
// from the former Sidebar User Menu mockup; the real one is
// components/UserMenuButton.tsx.
type IdentityKey = 'none' | 'singlepass' | 'oidc-admin' | 'oidc-member'

interface Identity {
  label: string
  name: string
  sub: string
  isAdmin: boolean
  showLogout: boolean
}

// Four states — None/singlepass share the same implicit shared admin
// account (singlepass is one shared account behind a password, not
// distinct named accounts); the two OIDC rows show the admin-vs-member
// permission split once real distinct accounts exist.
const IDENTITIES: Record<IdentityKey, Identity> = {
  none: {
    label: 'No login',
    name: 'Admin',
    sub: 'No login required',
    isAdmin: true,
    showLogout: false,
  },
  singlepass: {
    label: 'Password',
    name: 'Admin',
    sub: 'Shared password',
    isAdmin: true,
    showLogout: true,
  },
  'oidc-admin': {
    label: 'OIDC — Admin',
    name: 'Jamie Chen',
    sub: 'jamie@example.com',
    isAdmin: true,
    showLogout: true,
  },
  'oidc-member': {
    label: 'OIDC — Member',
    name: 'Alex Rivera',
    sub: 'alex@example.com',
    isAdmin: false,
    showLogout: true,
  },
}

type ThemePreview = 'light' | 'dark' | 'system'

const THEME_OPTIONS: {
  key: ThemePreview
  icon: ComponentType<{ size?: number; className?: string }>
  label: string
}[] = [
  { key: 'light', icon: IconSun, label: 'Light' },
  { key: 'dark', icon: IconMoon, label: 'Dark' },
  { key: 'system', icon: IconDeviceDesktop, label: 'System' },
]

// Compact icon-only sliding-pill toggle — see this file's own header
// comment for why this is deliberately not a re-skin of ThemeControl (the
// full-width, text-labeled version already on both Settings pages). The
// active option's highlight is a real absolute-positioned pill that slides
// between icons (translateX by index × button width) rather than each
// button independently flipping its own background — the small bit of
// motion is the whole point of "elegant" here, on a control small enough
// that a plain instant color swap would read as static/dead by comparison.
function ThemeSwitcher({
  theme,
  onChange,
}: {
  theme: ThemePreview
  onChange: (theme: ThemePreview) => void
}) {
  const activeIndex = THEME_OPTIONS.findIndex((option) => option.key === theme)
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
      <span className="text-[0.78rem] text-sidebar-text-dim">Theme</span>
      <div className="relative flex gap-0.5 rounded-full border border-sidebar-border bg-sidebar-bg p-0.5">
        <span
          aria-hidden
          className="absolute top-0.5 left-0.5 size-6 rounded-full bg-sidebar-panel shadow-sm transition-transform duration-150 ease-out"
          style={{ transform: `translateX(${activeIndex * 26}px)` }}
        />
        {THEME_OPTIONS.map(({ key, icon: Icon, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key)}
            title={label}
            aria-label={label}
            aria-pressed={theme === key}
            className={`relative z-10 flex size-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
              theme === key ? 'text-sidebar-text' : 'text-sidebar-text-dim hover:text-sidebar-text'
            }`}
          >
            <Icon size={13} />
          </button>
        ))}
      </div>
    </div>
  )
}

// Shared between the desktop rail and the mobile drawer footer — same
// trigger + popup either side, mobile just gets a wider drawer to sit in
// (per the artifact's own footer note: "visually identical to the Expanded
// state at a slightly wider drawer width").
function UserMenuButton({
  identity,
  collapsed,
  theme,
  onThemeChange,
  onNavigate,
}: {
  identity: Identity
  collapsed: boolean
  theme: ThemePreview
  onThemeChange: (theme: ThemePreview) => void
  onNavigate?: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Closes on outside click/Escape, same dismiss convention as
  // ContextMenu.tsx. Also closes whenever the identity or collapsed state
  // changes out from under it, so switching the preview controls above
  // never leaves a stale-content popup open.
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false)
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
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: closes when props change from outside (identity, collapse), the same legitimate sync Modal.tsx's open effect documents.
    setOpen(false)
  }, [identity, collapsed])

  return (
    <div ref={wrapRef} className={`relative m-2 ${collapsed ? 'flex justify-center' : ''}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={collapsed ? identity.name : undefined}
        className={`flex w-full cursor-pointer items-center gap-2 rounded-lg border border-sidebar-border bg-sidebar-panel p-2 transition-colors hover:border-sidebar-text-dim ${
          open ? 'border-sidebar-text-dim bg-sidebar-bg' : ''
        } ${collapsed ? 'justify-center' : ''}`}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-sidebar-bg text-sidebar-text">
          <IconUserFilled size={16} />
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-left text-base text-sidebar-text">
              {identity.name}
            </span>
            <IconSelector size={15} className="shrink-0 text-sidebar-text-dim" />
          </>
        )}
      </button>

      {/* Dark identity-card popup. Opens upward (bottom-full) since the
          trigger sits at the bottom of both the rail and the drawer;
          left-0 keeps it flush with the trigger's own left edge in both
          the collapsed (narrow rail) and expanded states. No
          overflow:hidden on any ancestor between here and the outer
          viewport-sized container, so nothing clips it (see
          AppShell.tsx's own gotcha comment on this — the original bug
          was a *tightly-sized* demo frame, not a full-viewport container
          like this one). */}
      <div
        role="menu"
        className={`absolute bottom-full left-0 z-20 mb-2 w-60 origin-bottom-left overflow-hidden rounded-lg border border-sidebar-border bg-sidebar-panel shadow-xl transition-[opacity,transform] duration-100 ${
          open
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-1 opacity-0'
        }`}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-3">
          <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full border border-sidebar-border bg-sidebar-bg text-sidebar-text">
            <IconUserFilled size={17} />
          </span>
          <div className="min-w-0">
            <p className="break-words text-[0.92rem] font-medium text-sidebar-text">
              {identity.name}
              {identity.isAdmin && (
                <span className="ml-1.5 inline-block translate-y-[-1px] rounded-full bg-accent-fill px-1.5 py-px align-middle text-[0.62rem] font-bold tracking-wide whitespace-nowrap text-white uppercase">
                  Admin
                </span>
              )}
            </p>
            <p className="truncate text-[0.76rem] text-sidebar-text-dim">{identity.sub}</p>
          </div>
        </div>
        <div className="h-px bg-sidebar-border" />
        <ThemeSwitcher theme={theme} onChange={onThemeChange} />
        <div className="h-px bg-sidebar-border" />
        <div className="p-1.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onNavigate?.()
            }}
            role="menuitem"
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[0.85rem] text-sidebar-text hover:bg-sidebar-menu-hover"
          >
            <IconSettings size={16} className="opacity-85" />
            User Settings
          </button>
          {identity.isAdmin && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onNavigate?.()
              }}
              role="menuitem"
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[0.85rem] text-sidebar-text hover:bg-sidebar-menu-hover"
            >
              <IconShieldLock size={16} className="opacity-85" />
              Admin Settings
            </button>
          )}
        </div>
        {identity.showLogout && (
          <>
            <div className="h-px bg-sidebar-border" />
            <div className="p-1.5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                role="menuitem"
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[0.85rem] text-[#e2a29a] hover:bg-[rgba(226,162,154,0.12)]"
              >
                <IconLogout size={16} className="opacity-85" />
                Log out
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function RailNavList({ items, collapsed }: { items: NavItem[]; collapsed: boolean }) {
  return (
    <nav className="flex flex-col gap-1 px-2">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          title={collapsed ? label : undefined}
          className={({ isActive }) =>
            `flex h-10 items-center gap-3 rounded-md px-2 font-display text-base font-medium ${
              collapsed ? 'justify-center' : ''
            } ${isActive ? 'bg-sidebar-panel text-sidebar-text' : 'text-sidebar-text hover:bg-sidebar-hover'}`
          }
        >
          <Icon size={24} className="text-sidebar-text" />
          {!collapsed && <span className="relative top-[0.6px] truncate">{label}</span>}
        </NavLink>
      ))}
    </nav>
  )
}

function DrawerNavList({ items, onNavigate }: { items: NavItem[]; onNavigate: () => void }) {
  return (
    <nav className="flex flex-col gap-1 px-2">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex h-11 items-center gap-3 rounded-md px-3 font-display text-base font-medium ${
              isActive
                ? 'bg-sidebar-panel text-sidebar-text'
                : 'text-sidebar-text hover:bg-sidebar-hover'
            }`
          }
        >
          <Icon size={24} className="text-sidebar-text" />
          <span className="relative top-[0.6px] truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

// The "⋯" menu — same dismiss convention as ContextMenu.tsx (outside
// click/Escape closes it). Both items are real as of Phase 12
// (SetlistsLibraryMockup.tsx, /mockup/setlists-library) — decision 12's own
// "the sidebar menu's 'Archive' item just scrolls/lands on its own
// section" — "Archive" links straight to that page's `#archived` anchor,
// "View all setlists" to the bare page. Not wired to the eventual real
// `/setlists` route (doesn't exist until Phase 15's real build), same
// "link to whatever real destination actually exists today" posture
// SetlistsLibraryMockup.tsx's own cards already take with `/mockup/setlist-details`.
function SetlistsMenu({ onNew }: { onNew: () => void }) {
  const [open, setOpen] = useState(false)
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
        // normal-case — a real bug, found via direct report: this menu is
        // nested inside the section heading's own uppercase-styled row
        // ("Upcoming Sets" + this trigger button share one flex container),
        // and text-transform inherits through CSS regardless of this
        // popup's own absolute positioning — "View all setlists"/"Archive"
        // were rendering as "VIEW ALL SETLISTS"/"ARCHIVE" even though the
        // source text itself was already correctly Title Case.
        // w-max (shrink to the widest item's own single-line width),
        // max-w-[13rem] as a real ceiling rather than a guess — this menu
        // only ever renders inside the Sidebar's own 256px rail or the
        // MobileNav drawer (max 288px/85vw), both fixed, known-narrow
        // containers, so a plain CSS cap is enough (no JS viewport
        // measurement needed, unlike AddToSetlistPicker's own general-
        // purpose floating popover). Once content would exceed that cap,
        // normal CSS text wrapping takes over on its own — no
        // whitespace-nowrap here, specifically so a hypothetical longer
        // future item wraps onto a second line instead of overflowing the
        // sidebar or getting clipped by it.
        <div className="absolute top-6 right-0 z-10 w-max max-w-[13rem] overflow-hidden rounded-md border border-sidebar-border bg-sidebar-panel py-1 shadow-lg normal-case">
          {/* New setlist… first, as New Binder… leads the Binders ⋯. */}
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onNew()
            }}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover"
          >
            New setlist…
          </button>
          <Link
            to="/mockup/setlists-library"
            onClick={() => setOpen(false)}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover"
          >
            View all setlists
          </Link>
          <Link
            to="/mockup/setlists-library#archived"
            onClick={() => setOpen(false)}
            className="block w-full cursor-pointer px-3 py-1.5 text-left text-[0.82rem] text-sidebar-text hover:bg-sidebar-menu-hover"
          >
            Archive
          </Link>
        </div>
      )}
    </div>
  )
}

// Shared between the desktop rail and the mobile drawer — same row shape
// and "⋯" menu either side (mobile just has more room, no
// collapsed/single-letter-circle variant to worry about). `setlists` is
// passed in rather than read off the module-level fixture directly, so the
// page-level "no upcoming sets" preview switcher below can swap it for an
// empty array live.
// A sidebar setlist's right-click / long-press menu: the Setlists library
// card's items. Every set listed here is upcoming, so Archive is always
// offered. Inert in the mockup.
const noop = () => {}
const SETLIST_MENU = setlistMenuItems({
  archive: 'archive',
  onArchiveToggle: noop,
  onEdit: noop,
  onDuplicate: noop,
  onDelete: noop,
})

function SetlistsSection({
  collapsed,
  setlists,
}: {
  collapsed: boolean
  // Always getUpcomingSetlists' own result (or []) — never the raw fixture
  // — so gigDate is guaranteed present here, unlike MockSetlist's own now-
  // nullable field.
  setlists: (MockSetlist & { gigDate: string })[]
}) {
  const [newOpen, setNewOpen] = useState(false)
  if (collapsed) {
    // Collapsed rail: no room for a label/chevron/menu row at all — just
    // the same single-letter-circle treatment every other collapsed nav
    // item already gets, one per setlist, still capped at 5. Nothing
    // renders in the empty-preview state (no room for a message at this
    // width either), same as any other icon-only rail section with
    // nothing to show.
    return (
      <div className="mt-6 flex flex-col items-center gap-1 px-2">
        {setlists.map((setlist) => (
          <ContextMenu key={setlist.id} hideTriggerButton items={SETLIST_MENU}>
            <NavLink
              to={`/setlists/${setlist.id}`}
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
      </div>
    )
  }

  return (
    <div className="mt-6 flex flex-col px-2">
      <div className="flex items-center justify-between px-2 py-0.5 text-xs tracking-wide text-sidebar-text-dim uppercase">
        <span>Upcoming sets</span>
        <SetlistsMenu onNew={() => setNewOpen(true)} />
      </div>
      {setlists.length === 0 ? (
        <p className="mt-1 px-2 py-1.5 text-sm text-sidebar-text-dim/60 italic">No upcoming sets</p>
      ) : (
        <div className="mt-1 flex flex-col gap-1">
          {setlists.map((setlist) => (
            <ContextMenu key={setlist.id} hideTriggerButton items={SETLIST_MENU}>
              <NavLink
                to={`/setlists/${setlist.id}`}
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
                  {formatRelativeWeeks(setlist.gigDate)}
                </span>
              </NavLink>
            </ContextMenu>
          ))}
        </div>
      )}
      <EditSetlistModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        mode="create"
        onSave={() => {}}
      />
    </div>
  )
}

export function SidebarMockup() {
  useMockupTitle('Sidebar')
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [identityKey, setIdentityKey] = useState<IdentityKey>('none')
  // 'system', the real default for a device with no saved choice
  // (lib/theme.ts; the theme is per device).
  const [theme, setTheme] = useState<ThemePreview>('system')
  const identity = IDENTITIES[identityKey]
  // Preview switcher for the "no upcoming sets" empty state — nothing
  // equivalent exists in the real page (there, the list is just whatever
  // GET /api/setlists actually returns); this lets both real states be
  // seen live without editing the fixture by hand.
  const [previewEmpty, setPreviewEmpty] = useState(false)
  const previewSetlists = previewEmpty ? [] : VISIBLE_SETLISTS
  // The Binders section (MockSidebarBinders.tsx), with its own previews.
  const [noBinders, setNoBinders] = useState(false)
  const [pins, setPins] = usePinnedBinders()
  const [binderMode, setBinderMode] = useState<BinderListMode>('pinnedFirst')
  const binderProps = {
    binders: noBinders ? [] : BINDERS,
    pins,
    onPins: setPins,
    mode: binderMode,
    onMode: setBinderMode,
  }
  // Proposal under review: with the sidebar showing (md: and up), the
  // content column gets rounded corners where it meets the sidebar, the
  // sidebar's color filling in behind them. 0 is today's square edge.
  const [corner, setCorner] = useState<0 | 12 | 16 | 24>(16)
  const cornerClass = {
    0: '',
    12: 'md:rounded-l-xl md:pl-1',
    16: 'md:rounded-l-2xl md:pl-1',
    24: 'md:rounded-l-3xl md:pl-1',
  }[corner]

  return (
    <div
      className={`flex h-dvh overflow-hidden bg-paper text-ink ${corner ? 'md:bg-sidebar-bg' : ''}`}
    >
      {/* Desktop rail — hidden md:flex reproduces AppShell's own `hidden
          md:block` wrapper + Sidebar.tsx's internal flex-col in one class
          list, since this mockup isn't nested inside the real AppShell. */}
      <aside
        className={`select-none hidden h-dvh shrink-0 flex-col bg-sidebar-bg transition-[width] duration-150 md:flex ${
          corner ? '' : 'border-r border-sidebar-border'
        } ${collapsed ? 'w-16' : 'w-64'}`}
      >
        <div className="flex h-14 shrink-0 items-center justify-end px-3">
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-md border border-sidebar-border text-sidebar-text-dim hover:text-sidebar-text"
          >
            {collapsed ? (
              <IconLayoutSidebarLeftExpandFilled size={16} />
            ) : (
              <IconLayoutSidebarLeftCollapseFilled size={16} />
            )}
          </button>
        </div>

        {/* Everything between the top row and the account card scrolls as
            one, so a long Upcoming Sets list never squeezes the nav. The top
            row and the account card stay pinned. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <RailNavList items={NAV_ITEMS} collapsed={collapsed} />
          <div className="mx-3 my-3 border-t border-sidebar-border" />
          <RailNavList items={SECONDARY_NAV_ITEMS} collapsed={collapsed} />
          <SetlistsSection collapsed={collapsed} setlists={previewSetlists} />
          <BindersSection collapsed={collapsed} {...binderProps} />
          <div className="h-4 shrink-0" />
        </div>
        <UserMenuButton
          identity={identity}
          collapsed={collapsed}
          theme={theme}
          onThemeChange={setTheme}
        />
      </aside>

      <div
        className={`flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto bg-paper ${cornerClass}`}
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-sidebar-border bg-sidebar-bg px-3 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            className="flex size-9 cursor-pointer shrink-0 items-center justify-center rounded-md text-sidebar-text hover:bg-sidebar-hover"
          >
            <IconMenu2 size={22} />
          </button>
        </div>

        <div className="m-4 flex flex-col gap-2 rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
          <p>
            Design mockup — <span className="font-medium text-ink">Sidebar</span>. Upcoming Sets
            (the 5 soonest, with its ⋯ menu), Binders (below), and the account menu at the foot. Try
            collapsing the rail, or narrow the window below 768px for the phone drawer.
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-ink-soft">Signed in:</span>
            {(Object.keys(IDENTITIES) as IdentityKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setIdentityKey(key)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                  identityKey === key
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-ink-soft hover:text-ink'
                }`}
              >
                {IDENTITIES[key].label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-ink-soft">Upcoming Sets:</span>
            <button
              type="button"
              onClick={() => setPreviewEmpty(false)}
              className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                !previewEmpty
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-ink-soft hover:text-ink'
              }`}
            >
              Has upcoming sets
            </button>
            <button
              type="button"
              onClick={() => setPreviewEmpty(true)}
              className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                previewEmpty
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-ink-soft hover:text-ink'
              }`}
            >
              No upcoming sets
            </button>
          </div>
          <p>
            <span className="font-medium text-ink">Binders</span> (under Upcoming Sets): at most 5,
            pinned first or only pinned (switch in its ⋯, which also has New Binder…, Reorder
            Pinned… and View All Binders). Collapsed, it's one button with a flyout.
          </p>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-ink-soft">Binders:</span>
            {(
              [
                [false, 'Eight binders, three pinned'],
                [true, 'None yet'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => setNoBinders(value)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                  noBinders === value
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-ink-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-ink-soft">Content corners:</span>
            {([0, 12, 16, 24] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setCorner(value)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 ${
                  corner === value
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-ink-soft hover:text-ink'
                }`}
              >
                {value === 0 ? 'Square (today)' : `${value}px`}
              </button>
            ))}
          </div>
        </div>

        <main className="flex flex-1 flex-col gap-3 px-4 pb-8">
          <h1 className="font-display text-xl font-medium text-ink">Library</h1>
          <p className="text-sm text-ink-soft">128 pieces</p>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-lg border border-border bg-paper-sunken" />
          ))}
        </main>
      </div>

      <div
        aria-hidden={!drawerOpen}
        className={`fixed inset-0 z-40 bg-scrim/40 transition-[opacity,visibility] duration-200 md:hidden ${
          drawerOpen ? 'opacity-100' : 'pointer-events-none invisible opacity-0'
        }`}
        onClick={() => setDrawerOpen(false)}
      />
      <aside
        className={`select-none fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-sidebar-bg transition-[translate,visibility] duration-200 md:hidden ${
          drawerOpen ? 'translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-end px-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close menu"
            className="flex size-9 cursor-pointer shrink-0 items-center justify-center rounded-md text-sidebar-text-dim hover:text-sidebar-text"
          >
            <IconX size={20} />
          </button>
        </div>

        {/* Everything between the top row and the account card scrolls as
            one, so a long Upcoming Sets list never squeezes the nav. The top
            row and the account card stay pinned. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          <DrawerNavList items={NAV_ITEMS} onNavigate={() => setDrawerOpen(false)} />
          <div className="mx-3 my-3 border-t border-sidebar-border" />
          <DrawerNavList items={SECONDARY_NAV_ITEMS} onNavigate={() => setDrawerOpen(false)} />
          <SetlistsSection collapsed={false} setlists={previewSetlists} />
          <BindersSection collapsed={false} {...binderProps} />
          <div className="h-4 shrink-0" />
        </div>
        <UserMenuButton
          identity={identity}
          collapsed={false}
          theme={theme}
          onThemeChange={setTheme}
          onNavigate={() => setDrawerOpen(false)}
        />
      </aside>
    </div>
  )
}
