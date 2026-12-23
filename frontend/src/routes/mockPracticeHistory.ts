// The Practice History mockup's made-up practice log, relative to today so
// it always reads as recent. Mockup data only: never imported by a real page.

import { addDays } from '../lib/practiceHistory'
import type { PracticeLog, TargetChange } from '../lib/practiceHistory'

export interface HistoryPiece {
  id: number
  title: string
  composer: string
  /** The thumbnail page's shape, width over height (Letter when absent). */
  shape?: number
}

export const HISTORY_PIECES: HistoryPiece[] = [
  { id: 1, title: 'Prelude in C Major', composer: 'J. S. Bach' },
  { id: 2, title: 'Benedictus', composer: 'Alec Rowley', shape: 210 / 297 },
  { id: 3, title: 'Ave Maria', composer: 'Franz Schubert' },
  { id: 4, title: 'Toccata in G Major', composer: 'Dieterich Buxtehude' },
  { id: 5, title: 'Prélude', composer: 'Alexandre Boëly' },
  { id: 6, title: 'Just a Closer Walk with Thee', composer: 'Traditional', shape: 11 / 8.5 },
  { id: 7, title: 'Allegro', composer: 'Charles Villiers Stanford', shape: 11 / 8.5 },
  { id: 8, title: 'Fughetta moderato', composer: 'Alexandre Boëly' },
  { id: 9, title: 'Andante', composer: 'Alexandre Boëly' },
  { id: 10, title: 'Free Bird', composer: 'Lynyrd Skynyrd, arr.' },
  { id: 11, title: 'Lento', composer: 'Charles Villiers Stanford' },
  { id: 12, title: 'On a Theme of Orlando Gibbons', composer: 'Charles Villiers Stanford' },
]

export type HistoryPreview = 'full' | 'twoMonths' | 'new' | 'none'

/** A seeded log over the last 400 days: busier toward the holidays,
 * quieter on weekends, a gap in late summer; today not yet practiced. Each
 * piece has a run of weeks it's "in rotation", so some go cold. */
export function mockPracticeLog(today: string, preview: HistoryPreview): PracticeLog {
  const log: PracticeLog = new Map()
  if (preview === 'none') return log
  let seed = 7
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const span = preview === 'new' ? 12 : preview === 'twoMonths' ? 60 : 400
  for (let ago = span; ago >= 1; ago--) {
    const d = addDays(today, -ago)
    const weekday = new Date(`${d}T00:00:00Z`).getUTCDay()
    const month = Number(d.slice(5, 7))
    let chance = 0.55 + (month >= 10 ? 0.2 : 0) - (weekday === 0 || weekday === 6 ? 0.2 : 0)
    if (month === 8) chance -= 0.45
    if (rnd() >= chance) continue
    // Each piece is in rotation for a stretch: pieces 1–4 lately, 5–8 a few
    // weeks back, 9–12 months ago.
    const pool = HISTORY_PIECES.filter((p) => {
      if (p.id <= 4) return ago < 60
      if (p.id <= 8) return ago >= 10 && ago < 90
      return ago >= 35
    })
    if (pool.length === 0) continue
    const n = 1 + Math.floor(rnd() * Math.min(pool.length, month >= 11 ? 4 : 3))
    const picked = new Set<number>()
    while (picked.size < n) picked.add(pool[Math.floor(rnd() * pool.length)].id)
    log.set(
      d,
      [...picked].sort((a, b) => a - b),
    )
  }
  // Days whose pieces have all been deleted since: still practiced.
  for (const ago of [8, 47, 48, 130]) if (ago <= span) log.set(addDays(today, -ago), [])
  return log
}

/** The weekly target as it was set: 3 days a week until about eleven weeks
 * ago, then 4 — so older weeks are judged against 3. */
export function mockTargetChanges(today: string): TargetChange[] {
  return [
    { day: addDays(today, -800), target: 3 },
    { day: addDays(today, -77), target: 4 },
  ]
}

/** A past gig: a setlist's gig date and the pieces on it. */
export interface HistoryGig {
  name: string
  date: string
  pieceIds: number[]
}

/** Past gigs, relative to today: recent ones with pieces still in rotation,
 * older ones with pieces since gone cold. Only those inside the log's
 * reach are returned. */
export function mockGigs(today: string, preview: HistoryPreview): HistoryGig[] {
  const reach = preview === 'none' ? 0 : preview === 'new' ? 12 : preview === 'twoMonths' ? 60 : 400
  return [
    { name: 'Advent Lessons and Carols', ago: 9, pieceIds: [1, 3, 4] },
    { name: 'Thanksgiving Service', ago: 30, pieceIds: [2, 5, 7] },
    { name: 'All Saints Evensong', ago: 52, pieceIds: [6, 10, 12] },
    { name: 'Harvest Festival', ago: 80, pieceIds: [9, 11] },
    { name: 'Summer Lawn Concert', ago: 160, pieceIds: [10, 9] },
  ]
    .filter((g) => g.ago <= reach)
    .map((g) => ({ name: g.name, date: addDays(today, -g.ago), pieceIds: g.pieceIds }))
}
