import type { Tag } from '../api/types'
import { normalizeForSearch } from './normalizeForSearch'

// Whether two entries of a TagComboBox are the same person or tag. One that
// was just typed has no real id yet, only a placeholder below 0, and each
// field counts its own from -1: the first new person typed into one field and
// the first typed into another both get -1. So those go by name.
export function sameTag(a: Tag, b: Tag): boolean {
  if (a.id >= 0 && b.id >= 0) return a.id === b.id
  return normalizeForSearch(a.name) === normalizeForSearch(b.name)
}

// The people or tags in `found` that don't exist yet, added to `known` once
// each. Returns `known` itself when there's nothing to add.
export function withNewTags(known: Tag[], found: Tag[]): Tag[] {
  let next = known
  for (const tag of found) {
    if (tag.id < 0 && !next.some((t) => sameTag(t, tag))) next = [...next, tag]
  }
  return next
}
