import {
  IconArchive,
  IconArchiveOff,
  IconCopy,
  IconPencil,
  IconPinned,
  IconPinnedOff,
  IconTrash,
} from '@tabler/icons-react'
import type { ContextMenuItem } from '../components/ContextMenu'

// The one list of items in a setlist's and a binder's right-click /
// long-press menu, wherever it opens: the Setlists and Binders library
// cards, the sidebar's rows, and their mockups. Change a menu here, never
// at a call site, so they can't drift apart; callers only supply what each
// item does.

export interface SetlistMenuHandlers {
  /** Which way Archive goes, or null to leave it out (a past gig's set). */
  archive: 'archive' | 'unarchive' | null
  onArchiveToggle: () => void
  onEdit: () => void
  /** Left out without `create`: duplicating makes a setlist. */
  onDuplicate?: () => void
  onDelete: () => void
}

export function setlistMenuItems(h: SetlistMenuHandlers): ContextMenuItem[] {
  const items: ContextMenuItem[] = []
  if (h.archive)
    items.push({
      label: h.archive === 'archive' ? 'Archive' : 'Unarchive',
      icon: h.archive === 'archive' ? IconArchive : IconArchiveOff,
      onSelect: h.onArchiveToggle,
    })
  items.push({ label: 'Edit setlist…', icon: IconPencil, onSelect: h.onEdit })
  if (h.onDuplicate) items.push({ label: 'Duplicate', icon: IconCopy, onSelect: h.onDuplicate })
  items.push({ label: 'Delete setlist', icon: IconTrash, destructive: true, onSelect: h.onDelete })
  return items
}

export interface BinderMenuHandlers {
  pinned: boolean
  onEdit: () => void
  onTogglePin: () => void
  onDelete: () => void
}

export function binderMenuItems(h: BinderMenuHandlers): ContextMenuItem[] {
  return [
    { label: 'Edit binder…', icon: IconPencil, onSelect: h.onEdit },
    {
      label: h.pinned ? 'Unpin from sidebar' : 'Pin to sidebar',
      icon: h.pinned ? IconPinnedOff : IconPinned,
      onSelect: h.onTogglePin,
    },
    { label: 'Delete binder', icon: IconTrash, destructive: true, onSelect: h.onDelete },
  ]
}
