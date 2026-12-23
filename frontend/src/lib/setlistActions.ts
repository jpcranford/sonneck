import { addSetlistEntry, createSetlist, getSetlist, updateSetlist } from '../api/setlists'
import type { Setlist } from '../api/types'

// Setlist actions shared by the Setlists library's cards and the sidebar's
// setlist menus. Both start from the lean list shape, which has no
// description or entries, so each fetches the full setlist first.

/** Archives an upcoming setlist, or unarchives an archived one. The PATCH is a
 * full replace, so the description is carried over from the full setlist. */
export async function toggleSetlistArchived(target: Setlist) {
  const full = await getSetlist(target.id)
  return updateSetlist(target.id, {
    name: target.name,
    gigDate: target.gigDate,
    description: full.description,
    archived: !target.archived,
  })
}

/** Makes "<name> (Copy)" with every entry copied in order (adding appends,
 * so the copy's order matches). Returns the new setlist. */
export async function duplicateSetlist(target: Setlist) {
  const full = await getSetlist(target.id)
  const created = await createSetlist({
    name: `${target.name} (Copy)`,
    gigDate: target.gigDate,
    description: full.description,
  })
  for (const entry of full.entries) {
    if (entry.kind === 'piece' && entry.piece) {
      await addSetlistEntry(created.id, {
        pieceId: entry.piece.id,
        role: entry.role,
        description: entry.description ?? null,
      })
    } else {
      await addSetlistEntry(created.id, {
        customName: entry.customName,
        customDurationSeconds: entry.customDurationSeconds ?? null,
        description: entry.description ?? null,
        customCountsAsMusic: entry.customCountsAsMusic,
        role: entry.role,
      })
    }
  }
  return created
}
