import { describe, expect, it } from 'vitest'
import {
  addDays,
  dailySummary,
  dayStreaks,
  defaultWeek,
  firstPracticedDay,
  historyStart,
  spanOptions,
  historyRows,
  newestFirst,
  pieceRecency,
  spanStart,
  targetFor,
  weekResult,
  weeklySummary,
  weekStreaks,
} from './practiceHistory'

const log = (entries: Record<string, number[]>) => new Map(Object.entries(entries))

describe('spanStart', () => {
  it('goes back to the first of the month, this month counted', () => {
    expect(spanStart('2026-12-22', 6)).toBe('2026-07-01')
    expect(spanStart('2026-03-05', 3)).toBe('2026-01-01')
    expect(spanStart('2026-02-10', 12)).toBe('2025-03-01')
  })
})

describe('historyRows', () => {
  // Dec 1 2026 is a Tuesday; Dec 22 a Tuesday.
  const rows = historyRows('2026-12-01', '2026-12-22', 0)

  it('starts on the week holding the first day, blank before it', () => {
    expect(rows[0].weekStart).toBe('2026-11-29')
    expect(rows[0].cells.map((c) => c.iso)).toEqual([
      null,
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ])
  })

  it('ends with the week holding today, later days future', () => {
    const last = rows[rows.length - 1]
    expect(last.weekStart).toBe('2026-12-20')
    expect(last.cells.filter((c) => c.future).map((c) => c.iso)).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ])
  })

  it('names a month on the row holding its 1st, and the first row', () => {
    const r = historyRows('2026-11-01', '2026-12-22', 1)
    expect(r[0].monthLabel).toBe('2026-11-01')
    const dec = r.find((x) => x.cells.some((c) => c.iso === '2026-12-01'))
    expect(dec?.monthLabel).toBe('2026-12-01')
    expect(r.filter((x) => x.monthLabel).length).toBe(2)
  })

  it('starts weeks on Monday when asked', () => {
    expect(historyRows('2026-12-01', '2026-12-22', 1)[0].weekStart).toBe('2026-11-30')
  })
})

describe('targetFor', () => {
  const changes = [
    { day: '2026-01-04', target: 3 },
    { day: '2026-10-04', target: 4 },
  ]
  it('uses the target set for that week, never a later one', () => {
    expect(targetFor('2026-09-27', changes)).toBe(3)
    expect(targetFor('2026-10-04', changes)).toBe(4)
  })
  it('applies a mid-week change to that whole week', () => {
    // Oct 8 2026 is a Thursday, in the week of Sunday Oct 4.
    const mid = [
      { day: '0001-01-01', target: 3 },
      { day: '2026-10-08', target: 5 },
    ]
    expect(targetFor('2026-09-27', mid)).toBe(3)
    expect(targetFor('2026-10-04', mid)).toBe(5)
    // Weeks starting Monday: Oct 8 is in the week of Oct 5.
    expect(targetFor('2026-09-28', mid)).toBe(3)
    expect(targetFor('2026-10-05', mid)).toBe(5)
  })
  it('uses the earliest known before any change', () => {
    expect(targetFor('2025-06-01', changes)).toBe(3)
  })
})

describe('weekResult and defaultWeek', () => {
  const rows = historyRows('2026-12-01', '2026-12-22', 0)
  const practiced = new Set(['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-21'])
  const on = (d: string) => practiced.has(d)
  const changes = [{ day: '2026-01-04', target: 3 }]

  it('counts a week against its target', () => {
    const r = weekResult(rows[2].weekStart, on, '2026-12-22', changes)
    expect(r).toEqual({ days: 3, target: 3, met: true, current: false })
  })
  it('marks this week as going', () => {
    const r = weekResult(rows[rows.length - 1].weekStart, on, '2026-12-22', changes)
    expect(r.current).toBe(true)
    expect(r.days).toBe(1)
  })
  it('judges a week on all seven days, whatever range cuts through it', () => {
    // Nov 15 2026 is a Sunday: the range holds one day of its last week.
    const l = log(
      Object.fromEntries(['15', '16', '17', '19', '21'].map((d) => [`2026-11-${d}`, [1]])),
    )
    const target = [{ day: '2026-01-04', target: 4 }]
    const cut = historyRows('2026-11-08', '2026-11-15', 0, '2026-12-22')
    expect(weekResult(cut[1].weekStart, (d) => l.has(d), '2026-12-22', target)).toEqual({
      days: 5,
      target: 4,
      met: true,
      current: false,
    })
    const s = weeklySummary(cut, '2026-11-08', '2026-11-15', l, target, '2026-12-22')
    // The week counts whole; the days practiced are still the range's own.
    expect(s).toEqual({ metWeeks: 1, doneWeeks: 2, practicedDays: 1, pieces: 1 })
  })
  it('picks the latest full week', () => {
    expect(defaultWeek(rows, '2026-12-22')).toBe('2026-12-13')
  })
})

describe('newestFirst', () => {
  it('reverses the weeks and names each month once, on its topmost row', () => {
    const rows = newestFirst(historyRows('2026-10-10', '2026-12-22', 0))
    expect(rows[0].weekStart).toBe('2026-12-20')
    expect(rows[rows.length - 1].weekStart).toBe('2026-10-04')
    // The week of Nov 29 – Dec 5 belongs to December; November starts below it.
    expect(rows.filter((r) => r.monthLabel).map((r) => [r.weekStart, r.monthLabel])).toEqual([
      ['2026-12-20', '2026-12-22'],
      ['2026-11-22', '2026-11-28'],
      ['2026-10-25', '2026-10-31'],
    ])
  })
  it("goes by the days so far, not next month's still to come", () => {
    const rows = newestFirst(historyRows('2026-12-01', '2026-12-29', 0))
    expect(rows[0].monthLabel).toBe('2026-12-29')
    expect(rows.filter((r) => r.monthLabel).length).toBe(1)
  })
})

describe('dailySummary', () => {
  it('counts the span only, a day with its pieces deleted included', () => {
    const l = log({
      '2026-12-10': [9],
      '2026-12-15': [1],
      '2026-12-16': [1, 2],
      '2026-12-17': [],
    })
    expect(dailySummary('2026-12-15', '2026-12-22', l)).toEqual({
      practicedDays: 3,
      totalDays: 8,
      pieces: 2,
    })
  })
})

describe('dayStreaks', () => {
  const today = '2026-12-22'
  it("counts up to today, which doesn't break it while unpracticed", () => {
    const l = log({ '2026-12-17': [3], '2026-12-19': [1], '2026-12-20': [2], '2026-12-21': [2] })
    expect(dayStreaks(l, today)).toEqual({ current: 3, longest: 3 })
    l.set(today, [1])
    expect(dayStreaks(l, today)).toEqual({ current: 4, longest: 4 })
  })
  it('a missed day before today ends it', () => {
    expect(dayStreaks(log({ '2026-12-19': [1], '2026-12-20': [1] }), today)).toEqual({
      current: 0,
      longest: 2,
    })
  })
  it('reaches back over the whole history, days with deleted pieces included', () => {
    const l = log({})
    for (let i = 1; i <= 100; i++) l.set(addDays(today, -i), i === 50 ? [] : [1])
    expect(dayStreaks(l, today)).toEqual({ current: 100, longest: 100 })
  })
  it('is zero with no history', () => {
    expect(dayStreaks(log({}), today)).toEqual({ current: 0, longest: 0 })
  })
})

describe('weeklySummary and weekStreaks', () => {
  const changes = [{ day: '2026-01-04', target: 2 }]
  const l = log({
    '2026-11-30': [1],
    '2026-12-01': [1],
    '2026-12-08': [1],
    '2026-12-14': [2],
    '2026-12-16': [2],
    '2026-12-20': [3],
    '2026-12-21': [3],
  })
  it('counts finished weeks', () => {
    const rows = historyRows('2026-11-29', '2026-12-22', 0)
    const s = weeklySummary(rows, '2026-11-29', '2026-12-22', l, changes)
    expect(s).toEqual({ metWeeks: 2, doneWeeks: 3, practicedDays: 7, pieces: 3 })
  })
  it('counts this week once met, and is not broken by it before', () => {
    expect(weekStreaks(l, '2026-12-22', 0, changes)).toEqual({ current: 2, longest: 2 })
    const before = log(Object.fromEntries([...l].filter(([d]) => d !== '2026-12-21')))
    expect(weekStreaks(before, '2026-12-22', 0, changes)).toEqual({ current: 1, longest: 1 })
  })
})

describe('pieceRecency', () => {
  const today = '2026-12-22'
  // Each piece's days practiced, as days ago.
  const from = (pieces: Record<number, number[]>) => {
    const l = log({})
    for (const [id, agos] of Object.entries(pieces))
      for (const ago of agos) {
        const d = addDays(today, -ago)
        l.set(d, [...(l.get(d) ?? []), Number(id)])
      }
    return pieceRecency(addDays(today, -100), today, l)
  }

  it('groups by how long ago each was last played, through day 90', () => {
    const g = from({
      1: [40, 41, 42],
      2: [10, 11, 40],
      3: [2, 6],
      4: [91, 92, 93],
      5: [90, 91, 92],
    })
    expect(g.thisWeek.map((p) => [p.pieceId, p.ago, p.days])).toEqual([[3, 2, 2]])
    expect(g.recent.map((p) => [p.pieceId, p.ago, p.days])).toEqual([[2, 10, 3]])
    // Piece 5 (90 days ago) is still going cold; piece 4 (91) has rolled off.
    expect(g.cold.map((p) => [p.pieceId, p.ago])).toEqual([
      [1, 40],
      [5, 90],
    ])
  })

  it('lists the most practiced first in each group, then the latest played', () => {
    const g = from({
      1: [0],
      2: [5, 6, 20],
      3: [3, 4],
      4: [1, 2],
      5: [8, 9],
      6: [20, 21, 22, 23],
      7: [30, 31],
      8: [80, 81, 82],
    })
    expect(g.thisWeek.map((p) => p.pieceId)).toEqual([2, 4, 3, 1])
    expect(g.recent.map((p) => p.pieceId)).toEqual([6, 5])
    expect(g.cold.map((p) => p.pieceId)).toEqual([8, 7])
  })

  it('past this week, lists only pieces practiced on 2 or more days', () => {
    const g = from({ 1: [6], 2: [7], 3: [7, 8], 4: [28], 5: [28, 29] })
    expect(g.thisWeek.map((p) => p.pieceId)).toEqual([1])
    expect(g.recent.map((p) => p.pieceId)).toEqual([3])
    expect(g.cold.map((p) => p.pieceId)).toEqual([5])
  })
})

describe('custom ranges', () => {
  it('blanks the days after an earlier end, never marking them future', () => {
    const rows = historyRows('2026-11-01', '2026-11-18', 0, '2026-12-22')
    const last = rows[rows.length - 1]
    expect(last.cells.map((c) => c.iso)).toEqual([
      '2026-11-15',
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      null,
      null,
      null,
    ])
    expect(last.cells.some((c) => c.future)).toBe(false)
  })
})

describe('span options and start', () => {
  const today = '2026-12-22'
  it('offers longer spans only once the history reaches past the shorter one', () => {
    expect(spanOptions(today, null)).toEqual([3])
    expect(spanOptions(today, '2026-10-15')).toEqual([3])
    expect(spanOptions(today, '2026-09-30')).toEqual([3, 6])
    expect(spanOptions(today, '2026-06-30')).toEqual([3, 6, 12])
  })
  it('starts at the first practiced day when the history is shorter', () => {
    expect(historyStart('2026-10-01', '2026-11-12')).toBe('2026-11-12')
    expect(historyStart('2026-10-01', '2026-03-02')).toBe('2026-10-01')
    expect(historyStart('2026-10-01', null)).toBe('2026-10-01')
  })
  it('finds the first practiced day, its pieces deleted or not', () => {
    expect(firstPracticedDay(log({ '2026-12-01': [1], '2026-10-01': [] }))).toBe('2026-10-01')
    expect(firstPracticedDay(log({ '2026-12-01': [1], '2026-11-02': [2] }))).toBe('2026-11-02')
  })
})
