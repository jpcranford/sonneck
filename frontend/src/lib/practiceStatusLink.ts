import type { PracticeStatusItem } from '../api/types'

// Links into the Library filtered by practice status, named by each status's
// durable icon key rather than its name, so a renamed status never breaks a
// link, a bookmark or a forwarded address: the Library turns the keys into
// the viewer's current names when it arrives (`?practiceStatusKey=`). Used
// by the Practice Dashboard's See all links and the old practice-status
// view addresses (/want-to-learn, /practicing, /learned), which forward here.

export type PracticeStatusKey = NonNullable<PracticeStatusItem['iconKey']>

/** The Library filtered to the statuses with these icon keys. */
export function libraryByStatusKeys(keys: PracticeStatusKey[]): string {
  return `/?practiceStatusKey=${keys.join(',')}`
}

/** "Currently Practicing" is both statuses mid-progress. */
export const PRACTICING_KEYS: PracticeStatusKey[] = ['learning', 'stalled']

/** The current names of the statuses with these icon keys (comma-joined, as
 * the URL carries them), in the viewer's own list. Unknown keys are ignored. */
export function statusNamesForKeys(param: string, statuses: PracticeStatusItem[]): string[] {
  const keys = new Set(param.split(',').map((k) => k.trim()))
  return statuses.filter((s) => s.iconKey !== null && keys.has(s.iconKey)).map((s) => s.name)
}
