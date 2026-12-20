// The list the Add to Setlist picker opens with (shared by the real
// picker and its mockup). First every setlist the piece is in that isn't
// archived — exactly the sets that turn its Add to Setlist icon green, so
// unticking everything shown always clears the icon — dated ones soonest
// first, undated ones after (by name). Then the upcoming sets it isn't in,
// filling the list up to `limit` rows; the piece's own sets are never cut,
// even past the limit. Everything else, archived sets included, is the
// search's.

interface PickerSetlist<Id> {
  id: Id
  name: string
  gigDate?: string | null
}

export function pickerOpeningList<Id, S extends PickerSetlist<Id>>(
  setlists: S[],
  memberIds: ReadonlySet<Id>,
  isArchived: (setlist: S) => boolean,
  limit = 5,
): S[] {
  const byDateThenName = (a: S, b: S) => {
    if (a.gigDate && b.gigDate && a.gigDate !== b.gigDate) return a.gigDate < b.gigDate ? -1 : 1
    if (a.gigDate && !b.gigDate) return -1
    if (!a.gigDate && b.gigDate) return 1
    return a.name.localeCompare(b.name)
  }
  const live = setlists.filter((s) => !isArchived(s))
  const members = live.filter((s) => memberIds.has(s.id)).sort(byDateThenName)
  const upcoming = live
    .filter((s) => !memberIds.has(s.id) && s.gigDate)
    .sort(byDateThenName)
    .slice(0, Math.max(0, limit - members.length))
  return [...members, ...upcoming]
}
