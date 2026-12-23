import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  IconArrowLeft,
  IconCalendarPlus,
  IconHeart,
  IconHeartOff,
  IconPencil,
  IconPlaylistAdd,
  IconPlaylistX,
  IconTrash,
} from '@tabler/icons-react'
import { BinderPlusIcon } from '../components/BinderIcons'
import { ContextMenu, type ContextMenuItem } from '../components/ContextMenu'
import { confirmAction } from '../lib/dialogs'
import { LETTER, letterDiagonal, pageAtDiagonal } from '../lib/pageSize'
import { PracticeStatusStrip } from './AddToSetlistMockup'
import { EmptyState } from '../components/EmptyState'
import { SingleSelect } from '../components/SingleSelect'
import { useContentWidth } from '../hooks/useContentWidth'
import { useFitToScreen } from '../hooks/useFitToScreen'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useStuck } from '../hooks/useStuck'
import { CONTENT_MAX_W } from '../lib/layout'
import { formatDateOnly, todayDateOnly } from '../lib/dateOnly'
import { useMockupTitle } from '../lib/useMockupTitle'
import { formatDateRange, plural, relativeDays } from '../lib/localeFormat'
import {
  addDays,
  dailySummary,
  dayStreaks,
  daysBetween,
  defaultWeek,
  firstPracticedDay,
  GOING_COLD_DAYS,
  historyRows,
  historyStart,
  MIN_DAYS_LISTED,
  newestFirst,
  pieceRecency,
  spanOptions,
  spanStart,
  weekDays,
  weekResult,
  weeklySummary,
  weekStreaks,
  type HistoryRow,
  type PieceRecency,
  type PracticeLog,
  type TargetChange,
} from '../lib/practiceHistory'
import {
  HISTORY_PIECES,
  mockGigs,
  mockPracticeLog,
  mockTargetChanges,
  type HistoryGig,
  type HistoryPiece,
  type HistoryPreview,
} from './mockPracticeHistory'

// Practice History (design A24 of
// https://claude.ai/artifact/YBQo4P5CJvXayHbsGgeYjs): opened from the
// Practice Dashboard week box's History link. A summary line, the span's
// weeks as rows in newspaper columns (oldest top-left; on phones one column,
// newest first), the picked week's pieces in a panel beside them, and every
// piece practiced lately grouped by how recently. The span is picked at the top right (last
// 3, 6 or 12 months, offered only as far back as the history reaches, or a
// custom range); the calendar never starts before the first practiced day.
// The goal mode and week start follow the week box's Customize. Gig days
// (a setlist's gig date) are ringed in the gig yellow. The calendar logic
// is lib/practiceHistory.ts.

type Goal = 'daily' | 'target'
/** Where the picked week's panel goes: beside the calendar, locked to the
 * right, or — wherever there isn't room for that — a popover pointing at
 * its week (option C of https://claude.ai/artifact/EdX3ZfHz4RZ6Tfy8mG2ieF).
 * Never below the calendar. */
type PanelLayout = 'side' | 'popover'

/** One calendar column's width: the row's padding, the 30px month gutter,
 * seven 20px days, the 14px check, and the 4px gaps between. */
const COLUMN_W = 8 + 30 + 7 * 20 + 14 + 8 * 4
const COLUMN_GAP = 16
const PANEL_W = 320
const PANEL_GAP = 24
/** A week row's height with the gap under it (taller for a finger, more so on
 * a phone, whose circles are bigger too), and the weekday header's. */
const ROW_H = 28
const TOUCH_ROW_H = 36
const PHONE_ROW_H = 40
const HEADER_H = 22
/** At most this many calendar columns. */
const MAX_COLUMNS = 4
/** Never add a column that would make the calendar shorter than this. */
const MIN_CALENDAR_H = 300
/** Room around the panel beside a single column, so it isn't cramped. */
const PANEL_COMFORT = 24
/** The panel beside the calendar is never shorter than this, however little
 * history there is (a screen too short for it aside). */
const PANEL_MIN_H = 350
/** The gap between grouped columns, where there's room for it. */
const GROUP_GAP = 40

const pieceById = new Map(HISTORY_PIECES.map((p) => [p.id, p]))

export function PracticeHistoryMockup() {
  useMockupTitle('Practice History')
  const today = todayDateOnly()
  const [setRootEl, width] = useContentWidth<HTMLDivElement>(1024)

  // Mockup-only switches (the real page reads the week box's settings).
  const [goal, setGoal] = useState<Goal>('daily')
  const [weekStartsOn, setWeekStartsOn] = useState<0 | 1>(0)
  const [preview, setPreview] = useState<HistoryPreview>('full')

  const [span, setSpan] = useState('6')
  const [customFrom, setCustomFrom] = useState(spanStart(today, 3))
  const [customTo, setCustomTo] = useState(today)
  const [picked, setPicked] = useState<string | null>(null)
  /** The picked row's place in the calendar, which the popover points at;
   * null while closed. */
  const [popAnchor, setPopAnchor] = useState<{ top: number; height: number } | null>(null)
  /** How tall the calendar can be and still show every circle without
   * scrolling the page: the view's height below the calendar's top. */
  const [calEl, setCalEl] = useState<HTMLDivElement | null>(null)
  const [room, setRoom] = useState(600)
  /** The calendar columns' height, which caps the floating panel. */
  const [colsEl, setColsEl] = useState<HTMLDivElement | null>(null)
  const [calH, setCalH] = useState<number | null>(null)
  useEffect(() => {
    if (!colsEl) return
    const observer = new ResizeObserver(([entry]) => setCalH(entry.contentRect.height))
    observer.observe(colsEl)
    return () => observer.disconnect()
  }, [colsEl])
  const [stuckMarker, headerStuck] = useStuck<HTMLDivElement>()
  useEffect(() => {
    if (!calEl) return
    const measure = () => {
      const scroller = document.getElementById('app-scroll-container')
      const viewTop = scroller?.getBoundingClientRect().top ?? 0
      const viewH = scroller?.clientHeight ?? window.innerHeight
      const topInPage = calEl.getBoundingClientRect().top - viewTop + (scroller?.scrollTop ?? 0)
      setRoom(Math.max(ROW_H * 4, viewH - topInPage - 24))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [calEl])

  const log = mockPracticeLog(today, preview)
  const gigs = mockGigs(today, preview)
  const gigOn = new Map(gigs.map((g) => [g.date, g]))
  const changes = mockTargetChanges(today)
  const first = firstPracticedDay(log)
  const options = spanOptions(today, first)
  // A span no longer offered (the history got shorter) falls back to the
  // longest one that is.
  const months = span === 'custom' ? null : Math.min(Number(span), options[options.length - 1])
  const custom = months === null
  const end = custom ? (customTo < today ? customTo : today) : today
  const start = historyStart(custom ? customFrom : spanStart(today, months), first)
  const rows = start <= end ? historyRows(start, end, weekStartsOn, today) : []
  const selected =
    picked && rows.some((r) => r.weekStart === picked)
      ? picked
      : rows.length
        ? defaultWeek(rows, today)
        : null
  const practiced = (iso: string) => log.has(iso)

  const empty = log.size === 0
  // The panel is locked to the right once it sits comfortably beside one
  // column, the columns grouped in the middle of the rest; narrower, the page
  // uses the popover, with the calendar in one column at the left so the
  // popover's right two-thirds leave each row's start showing.
  const side = width >= COLUMN_W + PANEL_COMFORT + PANEL_GAP + PANEL_W
  const layout: PanelLayout = side ? 'side' : 'popover'
  // Phones: the newest week first, so this week isn't a long scroll down,
  // and bigger circles. Any touch screen: taller rows.
  const phone = !side
  const coarse = useMediaQuery('(pointer: coarse)')
  const rowH = phone ? PHONE_ROW_H : coarse ? TOUCH_ROW_H : ROW_H
  const shownRows = phone ? newestFirst(rows) : rows
  const fitByWidth = side
    ? Math.max(
        1,
        Math.min(
          MAX_COLUMNS,
          Math.floor((width - PANEL_W - PANEL_GAP + COLUMN_GAP) / (COLUMN_W + COLUMN_GAP)),
        ),
      )
    : 1
  // As few columns as keep every circle in view, adding another (up to
  // four) when that's what it takes, they fit, and the calendar would still
  // be at least MIN_CALENDAR_H tall.
  const heightWith = (n: number) => HEADER_H + Math.ceil(rows.length / n) * rowH
  let columnCount = 1
  while (
    columnCount < fitByWidth &&
    heightWith(columnCount) > room &&
    heightWith(columnCount + 1) >= MIN_CALENDAR_H
  )
    columnCount++
  const perColumn = Math.ceil(rows.length / columnCount) || 1
  const columns = Array.from({ length: Math.ceil(rows.length / perColumn) }, (_, i) =>
    shownRows.slice(i * perColumn, (i + 1) * perColumn),
  )
  // COLUMN_W is an estimate (month names vary), so leave a few px a column.
  const groupGap = Math.max(
    COLUMN_GAP,
    Math.min(
      GROUP_GAP,
      (width - PANEL_W - PANEL_GAP - columns.length * (COLUMN_W + 4)) /
        Math.max(1, columns.length - 1),
    ),
  )
  const popOpen = layout === 'popover' && popAnchor !== null

  // The popover closes on a tap anywhere but itself or a week row (a row
  // picks its week and keeps it open), or on Escape.
  useEffect(() => {
    if (!popOpen) return
    const down = (e: PointerEvent) => {
      const t = e.target
      if (t instanceof Element && t.closest('[data-week-row], [data-week-popover]')) return
      setPopAnchor(null)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPopAnchor(null)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [popOpen])

  const pick = <T,>(value: T, current: T, set: (v: T) => void, label: string) => (
    <button
      key={label}
      type="button"
      onClick={() => {
        set(value)
        setPicked(null)
      }}
      className={`mx-0.5 cursor-pointer rounded px-1.5 ${
        value === current ? 'bg-accent-soft font-semibold text-accent' : 'hover:text-ink'
      }`}
    >
      {label}
    </button>
  )

  const long = (iso: string) => formatDateOnly(iso, { month: 'long', day: 'numeric' })
  const since =
    first && start === first
      ? `Since your first practice on ${long(first)}.`
      : custom
        ? `From ${long(start)} to ${end === today ? 'today' : long(end)}.`
        : `From ${long(start)} to today.`

  const columnEls = columns.map((col, i) => (
    <div
      key={i}
      role="list"
      className={`${phone ? PHONE_COLUMN_GRID : COLUMN_GRID} shrink-0 items-start`}
    >
      <HeaderRow weekStartsOn={weekStartsOn} stuck={headerStuck} />
      {col.map((row) => {
        const result = weekResult(row.weekStart, practiced, today, changes)
        return (
          <WeekRow
            key={row.weekStart}
            row={row}
            today={today}
            practiced={practiced}
            log={log}
            gigOn={gigOn}
            selected={row.weekStart === selected}
            rowH={rowH}
            phone={phone}
            onPick={(el) => {
              setPicked(row.weekStart)

              // The popover points at the picked row and moves with it.
              setPopAnchor({ top: el.offsetTop, height: el.offsetHeight })
            }}
            check={goal === 'target' && result.met ? result : null}
          />
        )
      })}
      {/* The legend stays under the first column. */}
      {i === 0 && (
        <div className="col-span-full pt-2">
          <Legend />
        </div>
      )}
    </div>
  ))

  const panelProps =
    selected === null
      ? null
      : {
          weekStart: selected,
          first,
          goal,
          today,
          log,
          gigOn,
          practiced,
          changes,
        }

  return (
    <div
      ref={setRootEl}
      className={`${CONTENT_MAX_W} @container/hist flex flex-1 flex-col gap-5 px-4 py-6 md:px-8`}
    >
      <Link
        to="/mockup/practice-dashboard"
        className="relative inline-flex min-h-9.5 w-fit items-center gap-1.5 text-sm whitespace-nowrap text-ink-soft hover:text-ink"
      >
        <span data-hit aria-hidden="true" className="hit-area" />
        <IconArrowLeft size={24} />
        Back to Practice
      </Link>

      {/* The title, with the span picker in the top-right corner (where
          A24 said "Last 6 months"), or under it at the left on a phone. */}
      <div className="flex flex-col items-start justify-between gap-x-4 gap-y-3 @min-[36rem]/hist:flex-row">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="font-display text-2xl font-medium text-ink">Practice history</h1>
          {!empty && <p className="text-sm text-ink-soft">{since}</p>}
        </div>
        {!empty && (
          <div className="flex flex-col items-start gap-2 @min-[36rem]/hist:items-end">
            <SingleSelect
              ariaLabel="Span"
              size="sm"
              fitOptions
              value={custom ? 'custom' : String(months)}
              onChange={(next) => {
                setSpan(next)
                setPicked(null)
              }}
              options={[
                ...options.map((m) => ({ value: String(m), label: `Last ${m} months` })),
                { value: 'custom', label: 'Custom range' },
              ]}
            />
            {custom && (
              <div className="flex items-center gap-2 text-sm text-ink-soft">
                <input
                  type="date"
                  aria-label="From"
                  value={customFrom}
                  min={first ?? undefined}
                  max={customTo}
                  onChange={(e) => e.target.value && setCustomFrom(e.target.value)}
                  className="rounded-md border border-border bg-paper-raised px-2 py-1 text-sm text-ink"
                />
                to
                <input
                  type="date"
                  aria-label="To"
                  value={customTo}
                  min={customFrom}
                  max={today}
                  onChange={(e) => e.target.value && setCustomTo(e.target.value)}
                  className="rounded-md border border-border bg-paper-raised px-2 py-1 text-sm text-ink"
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="rounded-md border border-dashed border-accent/40 bg-accent-soft/40 px-4 py-2 text-sm text-ink-soft">
        Mockup only: goal {pick<Goal>('daily', goal, setGoal, 'Every day')}
        {pick<Goal>('target', goal, setGoal, 'Weekly target')}• week starts{' '}
        {pick<0 | 1>(0, weekStartsOn, setWeekStartsOn, 'Sunday')}
        {pick<0 | 1>(1, weekStartsOn, setWeekStartsOn, 'Monday')}• history{' '}
        {pick<HistoryPreview>('full', preview, setPreview, 'Over a year')}
        {pick<HistoryPreview>('twoMonths', preview, setPreview, 'Two months')}
        {pick<HistoryPreview>('new', preview, setPreview, 'Two weeks')}
        {pick<HistoryPreview>('none', preview, setPreview, 'None')}
      </div>

      {empty ? (
        <EmptyState
          title="No practice yet"
          detail="Days you practice show here: open a piece in the Sheet Viewer, or check it off on your Practice List."
          className="py-16"
        />
      ) : (
        <>
          <Summary
            goal={goal}
            rows={rows}
            start={start}
            end={end}
            today={today}
            weekStartsOn={weekStartsOn}
            log={log}
            changes={changes}
          />

          {/* The calendar and the picked week's panel: the panel locked to
              the right where there's room, the columns grouped in the middle of the rest
              (as many, up to four, as keep the circles in view); narrower,
              the page uses a popover over the right two-thirds pointing at
              its week. The panel never goes below the calendar. */}
          <div className="flex flex-col gap-3">
            {/* Marks where the weekday rows start floating. */}
            <div ref={stuckMarker} />
            <div ref={setCalEl} className="-mt-3 flex w-full items-start gap-6">
              {/* The columns, centered in the room the panel leaves;
                    the popover is placed against them, so it scrolls with its
                    week. */}
              <div
                ref={setColsEl}
                style={{ columnGap: groupGap }}
                className={`relative flex min-w-0 flex-1 items-start ${
                  phone ? 'justify-start' : 'justify-center'
                }`}
              >
                {columnEls}
                {panelProps && popOpen && popAnchor && (
                  <WeekPopover top={popAnchor.top + popAnchor.height / 2 - 20}>
                    <WeekPanel {...panelProps} />
                  </WeekPopover>
                )}
              </div>
              {/* The panel floats: its column runs the calendar's full
                  height and the card sticks near the top of the screen
                  inside it, so it stays in view while the weeks scroll by. */}
              {panelProps && side && (
                <div className="w-80 shrink-0 self-stretch">
                  <PanelCard calendarH={calH}>
                    <WeekPanel {...panelProps} />
                  </PanelCard>
                </div>
              )}
            </div>
          </div>

          <Pieces today={today} log={log} gigs={gigs} />
        </>
      )}
    </div>
  )
}

/** The phone's week panel: a popover over the right two-thirds, placed
 * against its week (so it scrolls with it), with a little triangle pointing
 * back at the row; like the card, it never reaches past the screen's bottom. */
function WeekPopover({ top, children }: { top: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useFitToScreen(ref, { query: 'all', max: true, minHeight: 200, bottomGap: 16 })
  return (
    <div
      ref={ref}
      data-week-popover
      style={{ top }}
      className="absolute right-0 left-1/3 z-30 flex flex-col rounded-lg border border-border bg-paper-raised shadow-xl"
    >
      <span
        aria-hidden="true"
        className="absolute top-3.5 -left-[7px] size-3 rotate-45 border-b border-l border-border bg-paper-raised"
      />
      {children}
    </div>
  )
}

/** How far from the screen's top and bottom the floating card stays. */
const FLOAT_GAP = 24

/** The panel's card, floating (sticky FLOAT_GAP from the screen's top
 * beside the calendar). Its tallest is the room it has while floating (the
 * screen's height less a FLOAT_GAP above and below) and never more than the
 * calendar's own height, so its size never changes as it floats into place
 * and it always has room to float; a longer week's day list scrolls under
 * the dates. Never shorter than PANEL_MIN_H, even beside a calendar that
 * is. */
function PanelCard({
  children,
  calendarH,
}: {
  children: ReactNode
  /** The calendar's height beside it: the card is never taller, or it
   * would have no room to float. */
  calendarH: number | null
}) {
  const [maxH, setMaxH] = useState<number | null>(null)
  useEffect(() => {
    const scroller = document.getElementById('app-scroll-container')
    const fit = () => setMaxH((scroller?.clientHeight ?? window.innerHeight) - 2 * FLOAT_GAP)
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  return (
    <div
      style={{
        top: FLOAT_GAP,
        minHeight: maxH === null ? PANEL_MIN_H : Math.min(maxH, PANEL_MIN_H),
        maxHeight:
          maxH === null
            ? undefined
            : calendarH === null
              ? maxH
              : Math.min(maxH, Math.max(calendarH, PANEL_MIN_H)),
      }}
      className="sticky flex min-w-0 flex-col rounded-lg border border-border bg-paper-raised shadow-sm"
    >
      {children}
    </div>
  )
}

function Summary({
  goal,
  rows,
  start,
  end,
  today,
  weekStartsOn,
  log,
  changes,
}: {
  goal: Goal
  rows: HistoryRow[]
  start: string
  end: string
  today: string
  weekStartsOn: 0 | 1
  log: PracticeLog
  changes: TargetChange[]
}) {
  // Streaks count the whole history, whatever the span; the current one is
  // about now, so a range that ended earlier leaves it out.
  const pastRange = end < today
  const streaks = (s: { current: number; longest: number }, unit: string): [string, string][] => [
    ...(pastRange ? [] : [[String(s.current), `current ${unit} streak`] as [string, string]]),
    [String(s.longest), `longest ${unit} streak ever`],
  ]
  const stats: [string, string][] =
    goal === 'daily'
      ? (() => {
          const s = dailySummary(start, end, log)
          return [
            [`${s.practicedDays} of ${s.totalDays}`, 'days practiced'],
            ...streaks(dayStreaks(log, today), 'day'),
            [String(s.pieces), plural(s.pieces, { one: 'piece', other: 'pieces' })],
          ]
        })()
      : (() => {
          const s = weeklySummary(rows, start, end, log, changes, today)
          return [
            [`${s.metWeeks} of ${s.doneWeeks}`, 'weeks met their target'],
            ...streaks(weekStreaks(log, today, weekStartsOn, changes), 'week'),
            // Weekly mode counts the days alone; "of N" is the daily view's.
            [
              String(s.practicedDays),
              plural(s.practicedDays, { one: 'day practiced', other: 'days practiced' }),
            ],
            [String(s.pieces), plural(s.pieces, { one: 'piece', other: 'pieces' })],
          ]
        })()
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3">
      {stats.map(([value, label]) => (
        <div key={label} className="flex flex-col">
          <span className="font-display text-xl font-medium text-ink tabular-nums">{value}</span>
          <span className="text-xs text-ink-soft">{label}</span>
        </div>
      ))}
    </div>
  )
}

// A calendar column is one grid, and each row takes its tracks (subgrid),
// so every row's month gutter is as wide as the longest month name in that
// column ("Dec", "févr.", "сент."). Tracks: a 0-wide edge (the 4px gap
// beside it pads the row), the gutter, the seven days, room for a
// weekly-target check, and the other 0-wide edge.
const COLUMN_GRID = 'grid grid-cols-[0_auto_repeat(7,20px)_14px_0] gap-1'
/** The phone's, for its bigger circles. */
const PHONE_COLUMN_GRID = 'grid grid-cols-[0_auto_repeat(7,28px)_14px_0] gap-1'
const ROW_GRID = 'col-span-full grid grid-cols-subgrid items-center'

/** A known Sunday, to name the weekdays in the viewer's language. */
const A_SUNDAY = '2026-01-04'

function HeaderRow({ weekStartsOn, stuck }: { weekStartsOn: 0 | 1; stuck: boolean }) {
  const letters = Array.from({ length: 7 }, (_, i) =>
    formatDateOnly(addDays(A_SUNDAY, i + weekStartsOn), { weekday: 'narrow' }),
  )
  return (
    // Floats at the top of the screen while its column scrolls by, on the
    // page's own paper so the rows pass under it, with a hairline under it
    // while it floats (transparent otherwise, so nothing shifts).
    <div
      aria-hidden="true"
      className={`${ROW_GRID} sticky top-0 z-10 border-b bg-paper pt-3 pb-1 ${
        stuck ? 'border-border' : 'border-transparent'
      }`}
    >
      <span />
      <span />
      {letters.map((l, i) => (
        <span
          key={i}
          className="text-center text-[10px] font-semibold tracking-wider text-ink-muted"
        >
          {l}
        </span>
      ))}
      <span />
      <span />
    </div>
  )
}

function WeekRow({
  row,
  today,
  practiced,
  log,
  gigOn,
  selected,
  rowH,
  phone,
  onPick,
  check,
}: {
  row: HistoryRow
  today: string
  practiced: (iso: string) => boolean
  log: PracticeLog
  gigOn: Map<string, HistoryGig>
  selected: boolean
  /** The row's height, the 4px gap under it included. */
  rowH: number
  phone: boolean
  /** Given the row itself (the popover points at it). */
  onPick: (el: HTMLElement) => void
  check: { days: number; target: number } | null
}) {
  const end = addDays(row.weekStart, 6)
  return (
    <button
      type="button"
      role="listitem"
      data-week-row
      onClick={(e) => onPick(e.currentTarget)}
      aria-pressed={selected}
      aria-label={`Week of ${formatDateOnly(row.weekStart, { month: 'long', day: 'numeric' })}`}
      title={formatDateRange(row.weekStart, end)}
      style={{ height: rowH - 4 }}
      className={`${ROW_GRID} cursor-pointer rounded-lg ${
        selected ? 'shadow-[inset_0_0_0_2px_var(--color-accent)]' : 'hover:bg-paper-hover'
      }`}
    >
      <span />
      <span className="pr-1 text-right font-display text-xs font-bold whitespace-nowrap text-ink">
        {row.monthLabel && formatDateOnly(row.monthLabel, { month: 'short' })}
      </span>
      {row.cells.map((c, i) => (
        <DayDot
          key={c.iso ?? `blank-${i}`}
          iso={c.iso}
          future={c.future}
          today={c.iso === today}
          practiced={c.iso != null && !c.future && practiced(c.iso)}
          pieces={c.iso ? (log.get(c.iso) ?? []).length : 0}
          gig={c.iso ? (gigOn.get(c.iso) ?? null) : null}
          phone={phone}
        />
      ))}
      <span className="text-center text-sm leading-none font-bold text-accent">
        {check && (
          <span
            title={`Met the target of ${check.target} ${plural(check.target, { one: 'day', other: 'days' })} (${check.days} ${plural(check.days, { one: 'day', other: 'days' })})`}
          >
            ✓
          </span>
        )}
      </span>
      <span />
    </button>
  )
}

function DayDot({
  iso,
  future,
  today,
  practiced,
  pieces,
  gig,
  phone,
}: {
  iso: string | null
  future: boolean
  today: boolean
  practiced: boolean
  pieces: number
  gig: HistoryGig | null
  phone: boolean
}) {
  const size = phone ? 'size-7 text-[11px]' : 'size-5 text-[9px]'
  if (iso === null) return <span className={size} />
  const first = iso.endsWith('-01') ? '1' : ''
  const date = formatDateOnly(iso, { weekday: 'long', month: 'long', day: 'numeric' })
  const what = future
    ? ''
    : practiced
      ? pieces > 0
        ? `${pieces} ${plural(pieces, { one: 'piece', other: 'pieces' })}`
        : 'practiced'
      : today
        ? 'today'
        : 'off'
  const title = [date, what, gig && `gig: ${gig.name}`].filter(Boolean).join(' • ')
  const base = `flex ${size} items-center justify-center rounded-full leading-none font-semibold`
  if (today && !practiced) {
    // Dashed like the week box's today: an SVG stroke whose dashes divide
    // the circle evenly (a CSS dashed border splits unevenly this small).
    const r = 9.25
    const dash = (2 * Math.PI * r) / 8
    return (
      <span title={title} className={`relative ${base} text-accent`}>
        <svg viewBox="0 0 20 20" className="absolute inset-0" aria-hidden="true">
          <circle
            cx="10"
            cy="10"
            r={r}
            fill="none"
            strokeWidth="1.5"
            strokeDasharray={`${dash * 0.55} ${dash * 0.45}`}
            className="stroke-accent"
          />
        </svg>
        {first}
      </span>
    )
  }
  // A gig day keeps its fill or ring and takes the gig yellow as its edge.
  const look = practiced
    ? `bg-accent-fill text-white ${gig ? 'border-2 border-gig-hover' : ''}`
    : future
      ? 'border border-border text-ink-faint'
      : gig
        ? 'border-2 border-gig-hover text-accent'
        : 'border-[1.5px] border-accent-muted text-accent'
  return (
    <span title={title} className={`${base} ${look}`}>
      {first}
    </span>
  )
}

/** What the circles mean, under the calendar. */
function Legend() {
  const dot = 'inline-block size-3 rounded-full align-[-2px]'
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
      <span>
        <span className={`${dot} bg-accent-fill`} /> Practiced
      </span>
      <span>
        <span className={`${dot} border-[1.5px] border-accent-muted`} /> Off
      </span>
      <span>
        <span className={`${dot} border-2 border-gig-hover`} /> Gig
      </span>
    </p>
  )
}

function WeekPanel({
  weekStart,
  first,
  goal,
  today,
  log,
  gigOn,
  practiced,
  changes,
}: {
  weekStart: string
  /** The first practiced day. */
  first: string | null
  goal: Goal
  today: string
  log: PracticeLog
  gigOn: Map<string, HistoryGig>
  practiced: (iso: string) => boolean
  changes: TargetChange[]
}) {
  const end = addDays(weekStart, 6)
  const short = (iso: string) => formatDateOnly(iso, { month: 'short', day: 'numeric' })
  const w = weekResult(weekStart, practiced, today, changes)
  // The whole week, the days outside the picked range included, but none
  // from before the history began.
  const days = weekDays(weekStart, today).filter((d) => first !== null && d >= first)
  // A day gets its own block when practiced or a gig; the rest are "Off".
  const shown = days.filter((d) => practiced(d) || gigOn.has(d))
  const off = days.filter((d) => !practiced(d) && !gigOn.has(d) && d !== today)
  const result =
    goal === 'daily' ? (
      `${w.days} ${plural(w.days, { one: 'day', other: 'days' })} practiced`
    ) : w.met ? (
      <>
        <span className="font-semibold text-accent">Target met</span>: {w.days} of {w.target}{' '}
        {plural(w.target, { one: 'day', other: 'days' })}
      </>
    ) : w.current ? (
      `${w.days} of ${w.target} ${plural(w.target, { one: 'day', other: 'days' })} so far`
    ) : (
      `${w.days} of ${w.target} ${plural(w.target, { one: 'day', other: 'days' })}, target missed`
    )

  return (
    // The dates and result stay put; the days under them scroll when the
    // card is taller than the screen allows.
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-0.5 px-4 pt-4 pb-3">
        <span className="font-display text-base font-medium text-ink">
          {formatDateRange(weekStart, end)}
        </span>
        <span className="text-sm text-ink-soft">{result}</span>
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pb-4">
        {shown.map((d) => {
          const gig = gigOn.get(d)
          const pieces = log.get(d) ?? []
          return (
            <div key={d} className="flex gap-3 border-t border-border pt-2.5">
              <span className="flex w-12 shrink-0 flex-col text-sm font-medium text-ink">
                {formatDateOnly(d, { weekday: 'short' })}
                <span className="text-xs font-normal text-ink-soft">{short(d)}</span>
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                {gig && <span className="text-xs font-medium text-gig-ink">Gig: {gig.name}</span>}
                {/* The day outlives its pieces: deleting them leaves it practiced. */}
                {practiced(d) && pieces.length === 0 && (
                  <span className="text-sm text-ink-muted italic">
                    All practiced pieces deleted
                  </span>
                )}
                {pieces.map((id) => {
                  const p = pieceById.get(id)!
                  return (
                    <Link
                      key={id}
                      to="/mockup/piece-details"
                      className="min-w-0 text-sm leading-snug hover:underline"
                    >
                      <span className="font-display font-medium text-ink">{p.title}</span>{' '}
                      <span className="text-xs text-ink-soft">{p.composer}</span>
                    </Link>
                  )
                })}
              </span>
            </div>
          )
        })}
        {off.length > 0 && (
          <div className="flex gap-3 border-t border-border pt-2.5 text-sm text-ink-muted italic">
            <span className="w-12 shrink-0">Off</span>
            <span>{off.map((d) => formatDateOnly(d, { weekday: 'short' })).join(', ')}</span>
          </div>
        )}
        {shown.length === 0 && off.length === 0 && (
          <p className="text-sm text-ink-muted italic">The week has only just started.</p>
        )}
      </div>
    </div>
  )
}

function Pieces({ today, log, gigs }: { today: string; log: PracticeLog; gigs: HistoryGig[] }) {
  // The rows' right-click / long-press menu (the real page's is the shared
  // piece menu); what it changes lasts for the visit.
  const [status, setStatus] = useState<Record<number, string | null>>({})
  const [favorites, setFavorites] = useState<Set<number>>(new Set([1]))
  const [listed, setListed] = useState<Set<number>>(new Set())
  const flip = (set: Set<number>, id: number) => {
    const next = new Set(set)
    if (!next.delete(id)) next.add(id)
    return next
  }
  const menuFor = (piece: HistoryPiece): ContextMenuItem[] => [
    {
      label: favorites.has(piece.id) ? 'Remove from Favorites' : 'Add to Favorites',
      icon: favorites.has(piece.id) ? IconHeartOff : IconHeart,
      onSelect: () => setFavorites((cur) => flip(cur, piece.id)),
    },
    {
      label: listed.has(piece.id) ? 'Remove from Practice List' : 'Add to Practice List',
      icon: listed.has(piece.id) ? IconPlaylistX : IconPlaylistAdd,
      onSelect: () => setListed((cur) => flip(cur, piece.id)),
    },
    { label: 'Add to setlist', icon: IconCalendarPlus, onSelect: () => {} },
    { label: 'Add to binder', icon: BinderPlusIcon, onSelect: () => {} },
    { label: 'Edit piece…', icon: IconPencil, onSelect: () => {} },
    {
      label: 'Delete piece',
      icon: IconTrash,
      destructive: true,
      onSelect: () =>
        void confirmAction({
          title: `Delete "${piece.title}"?`,
          message: 'Nothing is deleted in this mockup.',
          confirmLabel: 'Delete piece',
        }),
    },
  ]
  // Where each piece stands today, from the last 90 days (a piece rolls off
  // going cold on day 91), whatever the span or week picked above.
  const g = pieceRecency(addDays(today, -GOING_COLD_DAYS), today, log)
  const groups: [string, PieceRecency[], boolean][] = [
    ['This week', g.thisWeek, false],
    ['1 to 4 weeks ago', g.recent, false],
    ['Going cold', g.cold, true],
  ]
  // A cold piece that was on a setlist for a gig 28 or more days ago says
  // so: the latest such gig.
  const oldGigFor = (pieceId: number) =>
    gigs
      .filter((x) => x.pieceIds.includes(pieceId) && daysBetween(x.date, today) >= 28)
      .sort((a, b) => b.date.localeCompare(a.date))[0]
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-5">
      <div className="flex flex-col gap-0.5">
        <h2 className="font-display text-lg font-medium text-ink">Your pieces, at a glance</h2>
        <p className="text-sm text-ink-soft">
          When you last played each piece, counted from today, then how many of the last{' '}
          {GOING_COLD_DAYS} days you played it. After a week without playing it, a piece stays
          listed only if you played it on at least {MIN_DAYS_LISTED} of those days.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 @min-[42rem]/hist:grid-cols-3">
        {groups.map(([heading, list, cold]) => (
          <div key={heading} className="flex min-w-0 flex-col">
            <h3 className="mb-1 flex items-baseline justify-between text-sm font-medium text-ink">
              {heading}
              <span className="text-xs font-normal text-ink-muted tabular-nums">{list.length}</span>
            </h3>
            {list.length === 0 ? (
              <p className="border-t border-border py-2 text-sm text-ink-muted italic">None</p>
            ) : (
              list.map((p) => {
                const piece = pieceById.get(p.pieceId)!
                const gig = cold ? oldGigFor(p.pieceId) : undefined
                return (
                  <div key={p.pieceId} className="border-t border-border">
                    {/* The line is the wrapper's; the row reaches 1px over it and the
                        next one, so its hover fill covers both and keeps its corners. */}
                    <ContextMenu
                      hideTriggerButton
                      items={menuFor(piece)}
                      header={(close) => (
                        <PracticeStatusStrip
                          status={status[piece.id] ?? null}
                          onChange={(s) => setStatus((cur) => ({ ...cur, [piece.id]: s }))}
                          close={close}
                        />
                      )}
                    >
                      <Link
                        to="/mockup/piece-details"
                        className="relative -mx-1.5 -my-px flex items-center gap-3 rounded-md px-1.5 py-2.25 hover:bg-paper-hover"
                      >
                        {/* A fixed slot as wide as a landscape page, so titles
                        line up and rows are one height whatever each page's shape. */}
                        <span className="flex h-11.5 w-12 shrink-0 items-center justify-center">
                          <MiniPage seed={p.pieceId} shape={piece.shape} />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span
                            className={`truncate font-display text-sm font-medium ${cold ? 'text-ink-soft' : 'text-ink'}`}
                          >
                            {piece.title}
                          </span>
                          <span className="truncate text-xs text-ink-soft">
                            {relativeDays(p.ago)} • {p.days}{' '}
                            {plural(p.days, { one: 'day', other: 'days' })}
                          </span>
                          {gig && (
                            <span className="text-xs text-gig-ink">
                              On the {gig.name} setlist,{' '}
                              {formatDateOnly(gig.date, { month: 'short', day: 'numeric' })}
                            </span>
                          )}
                        </span>
                      </Link>
                    </ContextMenu>
                  </div>
                )
              })
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

/** Mockup stand-in for a piece's thumbnail: a tiny score page in its own
 * page's shape, every one with a 44px-tall letter page's diagonal, so no
 * shape looks bigger than another (as the real page's PageThumb). */
function MiniPage({ seed, shape = LETTER }: { seed: number; shape?: number }) {
  const w = 44 * shape
  const staffYs = shape > 1 ? [9, 19, 29] : [10, 18, 26, 34]
  return (
    <span
      style={pageAtDiagonal(letterDiagonal(44), shape)}
      className="box-content shrink-0 overflow-hidden rounded-sm border border-border bg-white"
    >
      <svg viewBox={`0 0 ${w} 44`} className="score-page h-full w-full" aria-hidden="true">
        <rect
          x={w * 0.3 + (seed % 3) * 2}
          y="4"
          width={w * 0.4 - (seed % 4)}
          height="1.6"
          fill="#3a342c"
          opacity="0.4"
        />
        {staffYs.map((y) =>
          Array.from({ length: 5 }, (_, i) => (
            <line
              key={`${y}-${i}`}
              x1="3"
              x2={w - 3}
              y1={y + i * 1.2}
              y2={y + i * 1.2}
              stroke="#3a342c"
              strokeWidth="0.35"
              opacity="0.55"
            />
          )),
        )}
      </svg>
    </span>
  )
}
