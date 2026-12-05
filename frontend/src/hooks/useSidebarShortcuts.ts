import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { getUserSettings } from '../api/userSettings'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { NAV_ITEMS, SECONDARY_NAV_ITEMS, visibleNavItems } from '../lib/navItems'
import { useShortcuts } from '../lib/shortcuts'

/** Option+1–9 (Alt elsewhere) go to the sidebar's items in their order on screen — so Books
 * hidden in User Settings, or Upload without the upload permission, moves
 * everything after it up one — and the next
 * number after them opens the Setlists library, when the sidebar shows
 * Upcoming Sets (Upcoming Sets' rows get none). Rendered once, in
 * AppShell. */
export function useSidebarShortcuts() {
  const navigate = useNavigate()
  const me = useAuth()
  const { data: settings } = useQuery({ queryKey: ['user-settings'], queryFn: getUserSettings })
  const items = visibleNavItems(
    [...NAV_ITEMS, ...SECONDARY_NAV_ITEMS],
    me,
    settings?.showBooksInSidebar ?? true,
  )
  // The Setlists library only while the sidebar shows its way there (the
  // Upcoming Sets section, hidden without `create`): a number key never
  // opens what the sidebar doesn't show.
  const setlists = hasPermission(me, 'create') ? [{ to: '/setlists', label: 'Setlists' }] : []
  const targets = [...items, ...setlists].slice(0, 9)
  useShortcuts(
    targets.map((target, i) => ({
      key: String(i + 1),
      label: target.label,
      run: () => navigate(target.to),
    })),
    { sidebar: true },
  )
}
