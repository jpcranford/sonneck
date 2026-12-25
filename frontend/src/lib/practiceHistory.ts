// Practice History's calendar logic (design A24 of
// https://claude.ai/artifact/YBQo4P5CJvXayHbsGgeYjs): weeks as rows over a
// span of months, each week's result against the target set for it then,
// the summary line, and the pieces grouped by how recently they were
// played. Pure, on date-only "YYYY-MM-DD" strings (lib/dateOnly.ts), shared
// by /mockup/practice-history and the real page.

/** Every practiced day and the pieces practiced on it. A day listed with no
 * pieces was still practiced: its pieces have since been deleted. */
export type PracticeLog = Map<string, number[]>

/** Days are calendar days, so all math is on UTC midnights. */
function toUTC(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUTC(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(iso: string, n: number): string {
  return fromUTC(toUTC(iso) + n * 86_400_000)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUTC(to) - toUTC(from)) / 86_400_000)
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(iso: string): number {
  return new Date(toUTC(iso)).getUTCDay()
}

/** The first day of the month `months - 1` months before today's, so the
 * span holds `months` calendar months, this one included. */
export function spanStart(today: string, months: number): string {
  const [y, m] = today.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 - (months - 1), 1))
  return fromUTC(d.getTime())
}

/** The first day of the week holding `iso`. */
export function weekStartOf(iso: string, weekStartsOn: 0 | 1): string {
  return addDays(iso, -((weekdayOf(iso) - weekStartsOn + 7) % 7))
}

export interface HistoryCell {
  /** null for a day before the span begins (the first row's lead). */
  iso: string | null
  future: boolean
}

export interface HistoryRow {
  /** The week's first day (may fall before the span). */
  weekStart: string
  cells: HistoryCell[]
  /** The month named in the gutter: the one whose 1st is in this row, or the
   * first row's own month. */
  monthLabel: string | null
}

/** The span's weeks, oldest first: every day from `start` to `end` once, in
 * order. The last row is finished with faint future days when the span runs
 * to today, or left blank after a custom range's earlier end. */
export function historyRows(
  start: string,
  end: string,
  weekStartsOn: 0 | 1,
  today: string = end,
): HistoryRow[] {
  const rows: HistoryRow[] = []
  let ws = weekStartOf(start, weekStartsOn)
  while (ws <= end) {
    const cells: HistoryCell[] = []
    let label: string | null = null
    for (let i = 0; i < 7; i++) {
      const iso = addDays(ws, i)
      if (iso < start || (iso > end && iso <= today)) cells.push({ iso: null, future: false })
      else {
        cells.push({ iso, future: iso > today })
        if (iso.endsWith('-01')) label = iso
      }
    }
    if (rows.length === 0 && label === null) label = start
    rows.push({ weekStart: ws, cells, monthLabel: label })
    ws = addDays(ws, 7)
  }
  return rows
}

/** The rows for a phone, newest week first, each month named on its topmost
 * row as read downward (the first row whose last day so far is in it)
 * rather than on the row holding its 1st, which is now the month's lowest. */
export function newestFirst(rows: HistoryRow[]): HistoryRow[] {
  let month = ''
  return [...rows].reverse().map((row) => {
    const days = row.cells.filter((c) => c.iso && !c.future)
    const last = days[days.length - 1]?.iso ?? null
    const starts = last !== null && last.slice(0, 7) !== month
    if (starts) month = last.slice(0, 7)
    return { ...row, monthLabel: starts ? last : null }
  })
}

/** A weekly target and the day it was set. It applies to the whole week
 * holding that day and every week after; a change never rewrites the weeks
 * before it. */
export interface TargetChange {
  day: string
  target: number
}

/** The target for the week starting `weekStart`: the latest one set by the
 * end of that week, else the earliest one known. */
export function targetFor(weekStart: string, changes: TargetChange[]): number {
  const sorted = [...changes].sort((a, b) => a.day.localeCompare(b.day))
  let t = sorted[0]?.target ?? 7
  const weekEnd = addDays(weekStart, 6)
  for (const c of sorted) if (c.day <= weekEnd) t = c.target
  return t
}

export interface WeekResult {
  /** Days practiced in the week (to today). */
  days: number
  target: number
  met: boolean
  /** This week, still going. */
  current: boolean
}

/** The week starting `weekStart` against its target, judged on all seven of
 * its days (to today) even where the span starts or ends inside it, so a
 * week's verdict never depends on the range picked. */
export function weekResult(
  weekStart: string,
  practiced: (iso: string) => boolean,
  today: string,
  changes: TargetChange[],
): WeekResult {
  const week = weekDays(weekStart, today)
  const days = week.filter(practiced).length
  const target = targetFor(weekStart, changes)
  return { days, target, met: days >= target, current: week.includes(today) }
}

/** The week's days up to today. */
export function weekDays(weekStart: string, today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) => d <= today)
}

/** The week picked when the page opens: the latest full week (the one
 * before this), or this one when the span has nothing earlier. Rows oldest
 * first. */
export function defaultWeek(rows: HistoryRow[], today: string): string {
  const done = rows.filter((r) => !r.cells.some((c) => c.iso === today))
  return (done[done.length - 1] ?? rows[rows.length - 1]).weekStart
}

export interface DailySummary {
  practicedDays: number
  totalDays: number
  pieces: number
}

export interface WeeklySummary {
  /** Finished weeks that met their target, of the finished weeks. */
  metWeeks: number
  doneWeeks: number
  practicedDays: number
  pieces: number
}

export interface Streaks {
  /** The run going now. */
  current: number
  /** The longest ever. */
  longest: number
}

/** The days of the span, from `start` to today. */
function spanDays(start: string, today: string): string[] {
  const out: string[] = []
  for (let d = start; d <= today; d = addDays(d, 1)) out.push(d)
  return out
}

function piecesIn(days: string[], log: PracticeLog): number {
  const s = new Set<number>()
  for (const d of days) for (const p of log.get(d) ?? []) s.add(p)
  return s.size
}

export function dailySummary(start: string, end: string, log: PracticeLog): DailySummary {
  const days = spanDays(start, end)
  return {
    practicedDays: days.filter((d) => log.has(d)).length,
    totalDays: days.length,
    pieces: piecesIn(days, log),
  }
}

export function weeklySummary(
  rows: HistoryRow[],
  start: string,
  end: string,
  log: PracticeLog,
  changes: TargetChange[],
  today: string = end,
): WeeklySummary {
  const done = rows
    .map((r) => weekResult(r.weekStart, (d) => log.has(d), today, changes))
    .filter((w) => !w.current)
  const days = spanDays(start, end)
  return {
    metWeeks: done.filter((w) => w.met).length,
    doneWeeks: done.length,
    practicedDays: days.filter((d) => log.has(d)).length,
    pieces: piecesIn(days, log),
  }
}

/** Runs of wins, oldest first. The last entry may still be `open` (today,
 * or this week): it counts once won and breaks nothing until it's over. */
function streaksOf(results: { won: boolean; open: boolean }[]): Streaks {
  let run = 0
  let longest = 0
  for (const r of results) {
    if (r.won) longest = Math.max(longest, ++run)
    else if (!r.open) run = 0
  }
  return { current: run, longest }
}

/** Consecutive practiced days, over the whole history whatever the span, so
 * a streak is never cut short at the span's edge. */
export function dayStreaks(log: PracticeLog, today: string): Streaks {
  const first = firstPracticedDay(log)
  if (first === null) return { current: 0, longest: 0 }
  return streaksOf(spanDays(first, today).map((d) => ({ won: log.has(d), open: d === today })))
}

/** Consecutive weeks that met their target, over the whole history. */
export function weekStreaks(
  log: PracticeLog,
  today: string,
  weekStartsOn: 0 | 1,
  changes: TargetChange[],
): Streaks {
  const first = firstPracticedDay(log)
  if (first === null) return { current: 0, longest: 0 }
  return streaksOf(
    historyRows(first, today, weekStartsOn)
      .map((r) => weekResult(r.weekStart, (d) => log.has(d), today, changes))
      .map((w) => ({ won: w.met, open: w.current })),
  )
}

export interface PieceRecency {
  pieceId: number
  /** The last day it was practiced in the span. */
  last: string
  /** Days practiced in the span. */
  days: number
  /** Whole days from `last` to today. */
  ago: number
}

/** How far back "Going cold" reaches: a piece last played up to this many
 * days ago is listed; on the day after, it rolls off. */
export const GOING_COLD_DAYS = 90

/** A piece not played this week is listed only when it was practiced on at
 * least this many days in the span, so one tried once drops off
 * after its week instead of going cold. */
export const MIN_DAYS_LISTED = 2

/** "Pieces": every piece practiced in the span, grouped by how long ago it
 * was last played — this week (under 7 days), 1 to 4 weeks ago (7–27) and
 * going cold (28–90), the last two only with MIN_DAYS_LISTED days practiced.
 * Each group lists the most practiced first (the most days in the span), then
 * the latest played. A piece rolls off on day 91. */
export function pieceRecency(
  start: string,
  today: string,
  log: PracticeLog,
): { thisWeek: PieceRecency[]; recent: PieceRecency[]; cold: PieceRecency[] } {
  const by = new Map<number, PieceRecency>()
  for (const d of spanDays(start, today)) {
    for (const id of log.get(d) ?? []) {
      const p = by.get(id)
      if (p) {
        p.last = d
        p.days++
      } else by.set(id, { pieceId: id, last: d, days: 1, ago: 0 })
    }
  }
  const all = [...by.values()]
    .map((p) => ({ ...p, ago: daysBetween(p.last, today) }))
    .sort((a, b) => b.days - a.days || a.ago - b.ago || a.pieceId - b.pieceId)
  const kept = all.filter((p) => p.days >= MIN_DAYS_LISTED)
  return {
    thisWeek: all.filter((p) => p.ago < 7),
    recent: kept.filter((p) => p.ago >= 7 && p.ago < 28),
    cold: kept.filter((p) => p.ago >= 28 && p.ago <= GOING_COLD_DAYS),
  }
}

/** The first day anything was practiced, or null with no history. */
export function firstPracticedDay(log: PracticeLog): string | null {
  let first: string | null = null
  for (const d of log.keys()) if (first === null || d < first) first = d
  return first
}

/** The spans offered ("Last 3 / 6 / 12 months"): a longer one only once the
 * history reaches back past the next shorter one, so the menu never offers a
 * span that would show nothing but empty weeks. */
export function spanOptions(today: string, first: string | null): number[] {
  const out = [3]
  if (first && first < spanStart(today, 3)) out.push(6)
  if (first && first < spanStart(today, 6)) out.push(12)
  return out
}

/** Where the calendar starts: the span's first day, or the first practiced
 * day when the history is shorter (no empty weeks before it). */
export function historyStart(spanFirst: string, first: string | null): string {
  return first && first > spanFirst ? first : spanFirst
}
