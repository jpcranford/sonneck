import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  IconArrowsMinimize,
  IconAdjustmentsHorizontal,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowLeft,
  IconArrowRight,
  IconBallpen,
  IconLasso,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconCircleOff,
  IconCircleCheckFilled,
  IconClef,
  IconClock,
  IconContrast,
  IconDots,
  IconEraser,
  IconGripVertical,
  IconHighlight,
  IconNote,
  IconListNumbers,
  IconMetronome,
  IconChevronDown,
  IconHandFinger,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconMinus,
  IconNotebook,
  IconHeart,
  IconHeartFilled,
  IconPencil,
  IconLink,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlaylist,
  IconDownload,
  IconPlus,
  IconRefresh,
  IconStopwatch,
  IconSun,
  IconTypography,
  IconX,
  IconEye,
  IconEyeOff,
  IconStack2,
  IconCrop,
  IconCopy,
  IconTrash,
  IconRuler2,
  IconWand,
  IconFilePencil,
} from '@tabler/icons-react'
import type { EvenOut, Piece } from '../api/types'
import { getPiece, getPiecePageUrl, getPieceThumbnailUrl, searchPieces } from '../api/pieces'
import { listPracticeStatuses } from '../api/lookups'
import { Checkbox } from '../components/Checkbox'
import { InfoTooltip } from '../components/InfoTooltip'
import { MarkdownText } from '../components/MarkdownText'
import { PracticeStatusKeyIcon } from '../components/PracticeStatusIcon'
import { SingleSelect } from '../components/SingleSelect'
import { Toggle } from '../components/Toggle'
import { useAnchoredPanel } from '../hooks/useAnchorRect'
import { useLabelsThatFit } from '../hooks/useLabelsThatFit'
import { useNoPageScroll } from '../hooks/useNoPageScroll'
import { useKeepScreenAwake } from '../hooks/useKeepScreenAwake'
import { useNoContextMenu } from '../hooks/useNoContextMenu'
import { stageTurn, type StagePoint } from '../lib/sheetViewerGestures'
import { sortPracticeStatuses } from '../lib/practiceStatusOrder'
import { COMMAND_KEY, type ShortcutSection } from '../lib/shortcuts'
import { Shortcuts } from '../components/Shortcuts'
import { ShortcutHelp } from '../components/ShortcutHelp'
import { isAnyModalOpen } from '../components/Modal'
import { canFullscreen, toggleFullscreen } from '../lib/fullscreen'
import { useMockupTitle } from '../lib/useMockupTitle'
import { takeTip } from '../lib/sheetViewerTips'
import {
  fitPages,
  groupSpreads,
  pagesShown,
  shownRange,
  SPREAD_GAP,
  turnTarget,
} from '../lib/sheetViewerSpreads'
import { ManagePagesWindow } from './ManagePagesMockup'
import { TrimFrame } from '../components/SheetViewerTrimFrame'
import { RULER_WIDTH, StaffRulerOverlay } from '../components/SheetViewerStaffRuler'
import { EvenOutPanel, LevelLines } from '../components/SheetViewerEvenOut'
import { measurePageImage } from '../lib/pageMeasure'
import { autoTrimImage, autoTrimMessage } from '../lib/autoTrim'
import { EVEN_OUT_LABELS, TRIM_LABELS } from '../lib/prepBarLabels'
import {
  applyMeasured,
  evenOutCounts,
  evenOutStatus,
  isAdjusted,
  measuredMessage,
  NO_NOTE_SIZES,
  noteScales,
  noteSizeFor,
  resetPage,
  sameSize,
  tidyEvenOut,
  withRotation,
  withSize,
  type Measured,
} from '../lib/sheetViewerEvenOut'
import {
  pointOnRotated,
  roomForRotation,
  rotatedBack,
  rotationAbout,
  type DrawnRotation,
} from '../lib/sheetViewerRotation'
import { RULER_START, rulerFor, rulerSpace, type StaffRuler } from '../lib/sheetViewerStaffRuler'
import {
  FULL_PAGE,
  PREP_ROW_MIN_WIDTH,
  TRIMMED_GAP,
  clipStroke,
  isTrimmed,
  offerFoot,
  sameFrame,
  placeTrimmed,
  trimExtent,
  trimmedAspect,
  type TrimBox,
} from '../lib/sheetViewerTrim'
import { holdWhileZoomed } from '../lib/pinchZoom'
import {
  easeMousePoint,
  applyChange,
  clampMove,
  eraserTouches,
  highlighterBlend,
  lassoTouches,
  markAt,
  marksBounds,
  offsetMark,
  removedSince,
  strokeLayer,
  strokeLayers,
  strokePath,
  strokeTouchesPage,
  TEXT_LINE_HEIGHT,
  type LayerItem,
  type Mark,
  type MarkChange,
  type MarkPoint,
  type PageBox,
  type StrokeMark,
  type TextMark,
} from '../lib/sheetViewerMarks'
import { loadToolMemory, saveToolMemory } from '../lib/sheetViewerToolMemory'
import { labelColorOn } from '../lib/sheetViewerTools'
import { copyToClipboard } from '../lib/clipboard'
import {
  clearInterruptedTurnTest,
  interruptedTurnTest,
  runTurnTest,
} from '../lib/sheetViewerTurnTest'
import { MarkdownHint } from '../components/MarkdownHint'
import { TimeText } from '../components/TimeText'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import {
  clampBpm,
  markingFor,
  MetronomeEngine,
  wakeMetronomeAudio,
  METRONOME_HOLD_STEP,
  METRONOME_MAX_BEATS,
  METRONOME_MAX_BPM,
  METRONOME_MIN_BEATS,
  METRONOME_MIN_BPM,
  nextLevel,
  parseBpm,
  resizeBeats,
  seedMetronome,
  SUBDIVISIONS,
  tapTempo,
  TEMPO_MARKINGS,
  type MetronomeSettings,
  type Subdivision,
} from '../lib/metronome'
import { counted } from '../lib/localeFormat'

/** Keeps the picked tool's circle in view in a tools row that scrolls
 * sideways (narrow screens). Scrolls that row only, never the page:
 * `scrollIntoView` also scrolls the page, and pinch-zoomed in it pulled the
 * zoomed view up to the toolbar's circle at the top. A module-level
 * function, so React calls it once when the circle appears rather than on
 * every render (an inline ref runs again each time). */
function keepCircleInRow(el: HTMLElement | null) {
  const row = el?.closest<HTMLElement>('.overflow-x-auto')
  if (!el || !row) return
  const r = row.getBoundingClientRect()
  const c = el.getBoundingClientRect()
  if (c.left < r.left) row.scrollLeft -= r.left - c.left
  else if (c.right > r.right) row.scrollLeft += c.right - r.right
}

// Sheet Viewer, Phase 2 of its plan: the mode's working page — score and
// toolbar — with no annotations and no new backend. Built from the Phase 1
// picks (https://claude.ai/artifact/5s44AKhdG75qTVCazN3A7d): a top bar in
// every orientation; Annotate swaps in a tinted toolbar of tools; the
// ‹ n / N › page cyclers sit in the same spot in both modes; Annotate opens
// with no tool, and tapping the picked tool again puts it down; side-thirds
// tap zones; the clock in the toolbar, its icon following its mode; the
// theory reference's icon is the clef. Notes and practice status will live
// in the Info drawer (Phases 3–4); photo filters are Phase 5; the
// annotation tools here are placeholders until Phase 11.
//
// Pages are the selected piece's real page images from the existing
// thumbnail endpoint (read-only) — the mode's own full-resolution pages
// come with the Phase 9 rendering core.
//
// Every control's hit area is 48×48 (Phase 0): a 48px button around a
// smaller drawn face. Each carries data-hit for
// frontend/scripts/check-hit-areas.mjs, which measures them.

const HIT =
  'relative flex h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center group-data-[hits=true]/sv:outline group-data-[hits=true]/sv:outline-1 group-data-[hits=true]/sv:-outline-offset-1 group-data-[hits=true]/sv:outline-dashed group-data-[hits=true]/sv:outline-danger'
const FACE =
  'flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-[10px] whitespace-nowrap'
// The hover fill follows the surface: paper-hover on the Play toolbar and in
// menus, a lighter step of the tint on Annotate's accent-soft toolbar. Each
// surface sets --sv-hover.
const FACE_HOVER = 'group-hover/b:bg-(--sv-hover)'

const TOOLS = [
  { key: 'pen', label: 'Pen', Icon: IconBallpen },
  { key: 'highlighter', label: 'Highlighter', Icon: IconHighlight },
  { key: 'text', label: 'Text', Icon: IconTypography },
  // After the three tools that draw in a color.
  { key: 'eraser', label: 'Eraser', Icon: IconEraser },
  // Select (the lasso): picks marks up to move, recolor, duplicate or
  // delete. It draws nothing and has no color or size.
  { key: 'select', label: 'Select', Icon: IconLasso },
] as const
type Tool = (typeof TOOLS)[number]['key']
// See toolsInline.
const TOOLS_INLINE_MIN_WIDTH = 900
// In that one row, Done has its word from this width, clear of the centered
// page cyclers.
const TOOLS_DONE_WORD_MIN_WIDTH = 990
// Below TOOLS_INLINE_MIN_WIDTH the tools take a second row: at the left on a
// phone, at the right from this width (every iPad in portrait).
const TOOLS_ROW_RIGHT_MIN_WIDTH = 720
// See toolsAllRight.
const TOOLS_ALL_RIGHT_MIN_WIDTH = 1300
// Select: a press this near the selection's box drags it; a press that
// moves less than TAP_PX is a tap, taking a mark within TAP_REACH_PX;
// copies land DUPLICATE_STEP_PX down and to the right; the box sits
// SELECT_PAD_PX outside the marks.
const SELECT_GRAB_PX = 14
const TAP_PX = 8
const TAP_REACH_PX = 12
const DUPLICATE_STEP_PX = 24
const SELECT_PAD_PX = 8
// The action bar goes under the selection when less room than this is
// above it on the page.
const SELECT_BAR_ROOM_PX = 72
// The annotation palette (Phases 11–13): six colors, each its own layer.
// Each is tuned so a mark reads as well where it crosses a note as on blank
// paper, which lands on nearly the same value on a white page and on Dark
// Mode Scores — one set for both — and a little deeper on the dark theme's
// dimmed page. Ink is the exception: it's for correcting the print, so it
// stays close to (not quite) the printed ink, and on an inverted page it's
// that ink as the page's own invert shows it. Yellow is the highlighter's;
// it sits behind the notes, multiplied on light pages and screened on dark
// ones.
const LAYER_COLORS: { name: string; light: string; dim: string; dark: string }[] = [
  { name: 'Red', light: '#d73d2d', dim: '#c43426', dark: '#d63a2a' },
  { name: 'Yellow', light: '#f2c12e', dim: '#f2c12e', dark: '#f2c12e' },
  { name: 'Blue', light: '#2c71e2', dim: '#1d64d8', dark: '#2a70e2' },
  { name: 'Green', light: '#1b8749', dim: '#187941', dark: '#1a8548' },
  { name: 'Purple', light: '#8e5fc3', dim: '#8350bd', dark: '#8d5ec3' },
  { name: 'Ink', light: '#2b2622', dim: '#2b2622', dark: '#d3cfcb' },
]
// How the page currently looks: white, the dark theme's dimmed page, or
// inverted (Dark Mode Scores, or the photo panel's Invert).
type PageLook = 'light' | 'dim' | 'dark'
const layerColor = (layer: number, look: PageLook) => LAYER_COLORS[layer][look]
// The tools' sizes, as a share of the page's width (picked in the size
// playground; the pen's retuned on the iPad), so a mark keeps its weight at
// any screen size. The eraser's is the width of its reach; M is about 28pt
// across on an iPad in landscape.
// The pen and eraser have four sizes: a smaller S under what were S, M and
// L, which moved up a step to M, L and XL keeping their numbers (a saved
// mark keeps its own number, so no mark changes); the highlighter and text
// keep their three (https://claude.ai/artifact/6xe2m4JqWWz6W376tZhb4y).
type Size = 'S' | 'M' | 'L' | 'XL'
const SIZES: Record<Tool, Partial<Record<Size, number>>> = {
  pen: { S: 0.15, M: 0.25, L: 0.39, XL: 0.58 },
  highlighter: { S: 1.2, M: 2, L: 3 },
  text: { S: 1.4, M: 1.8, L: 2.4 },
  eraser: { S: 1.9, M: 3, L: 5, XL: 8 },
  select: {},
}
/** A tool's sizes, smallest first. */
const sizesOf = (tool: Tool) => Object.keys(SIZES[tool]) as Size[]
/** A size's number for a tool, the nearest it has for a size it doesn't. */
function sizeValue(tool: Tool, size: Size): number {
  const own = SIZES[tool][size]
  if (own !== undefined) return own
  const list = sizesOf(tool)
  return SIZES[tool][list[list.length - 1]]!
}
// Each tool remembers its own color and size; these are where they start:
// the pen in Ink, the highlighter in Yellow, text in Blue.
type ColorTool = 'pen' | 'highlighter' | 'text'
const TOOL_START: Record<ColorTool, { color: number; size: Size }> = {
  pen: { color: 5, size: 'L' },
  highlighter: { color: 1, size: 'M' },
  text: { color: 2, size: 'M' },
}
// Annotate's last-used colors and sizes start where this device left them
// (lib/sheetViewerToolMemory.ts, shared with the real viewer).
const TOOL_MEMORY_START = {
  toolStyle: TOOL_START,
  eraserSize: 'L' as Size,
  lastDrawTool: 'pen' as ColorTool,
}
// Sample marks the pages start with, so the layers have something to hide
// before anything is drawn. Each is in fractions of the page — x of its width, y
// of its height — so it lands in the same place on any page, and drawn at
// the tools' medium sizes. Page 1 has a mark on every color, page 2 on two,
// the rest on one.
type SampleMark =
  | { layer: number; kind: 'ring'; x: number; y: number; rx: number; ry: number }
  | { layer: number; kind: 'line'; points: [number, number][]; highlight?: boolean }
  | { layer: number; kind: 'text'; x: number; y: number; text: string; italic?: boolean }
const SAMPLE_MARKS: SampleMark[][] = [
  [
    { layer: 0, kind: 'ring', x: 0.5, y: 0.3, rx: 0.07, ry: 0.035 },
    { layer: 2, kind: 'text', x: 0.62, y: 0.22, text: '2' },
    { layer: 2, kind: 'text', x: 0.67, y: 0.22, text: '1' },
    { layer: 2, kind: 'text', x: 0.72, y: 0.22, text: '3' },
    {
      layer: 1,
      kind: 'line',
      points: [
        [0.3, 0.45],
        [0.55, 0.45],
      ],
      highlight: true,
    },
    {
      layer: 3,
      kind: 'line',
      points: [
        [0.18, 0.62],
        [0.25, 0.6],
        [0.32, 0.62],
      ],
    },
    {
      layer: 4,
      kind: 'line',
      points: [
        [0.42, 0.7],
        [0.28, 0.715],
        [0.42, 0.73],
      ],
    },
    { layer: 5, kind: 'text', x: 0.12, y: 0.85, text: 'cresc.', italic: true },
  ],
  [
    { layer: 0, kind: 'ring', x: 0.35, y: 0.5, rx: 0.06, ry: 0.03 },
    { layer: 5, kind: 'text', x: 0.7, y: 0.35, text: 'p sub.', italic: true },
  ],
  [{ layer: 2, kind: 'text', x: 0.4, y: 0.3, text: '4' }],
]
// A page's starting marks as real marks (lib/sheetViewerMarks.ts), so they
// can be erased and their erasing undone like anything drawn. A ring becomes
// a pen stroke around it.
function seedMarks(page: number): Mark[] {
  return SAMPLE_MARKS[Math.min(page, SAMPLE_MARKS.length) - 1].map((m, i): Mark => {
    const id = `s${page}-${i}`
    if (m.kind === 'text')
      return {
        id,
        kind: 'text',
        layer: m.layer,
        x: m.x,
        y: m.y,
        size: 1.8,
        text: m.text,
        italic: m.italic,
      }
    const tool = m.kind === 'line' && m.highlight ? 'highlighter' : 'pen'
    const points: MarkPoint[] =
      m.kind === 'ring'
        ? Array.from({ length: 49 }, (_, k) => {
            const t = (k / 48) * 2 * Math.PI
            return [m.x + m.rx * Math.cos(t), m.y + m.ry * Math.sin(t), 0.5]
          })
        : m.points.map(([x, y]) => [x, y, 0.5])
    return {
      id,
      kind: 'stroke',
      tool,
      layer: m.layer,
      // Today's numbers, written out so the sizes' labels can't move them.
      size: tool === 'pen' ? 0.39 : 2,
      points,
      // An even pressure: their few far-apart points would read as a fast,
      // thin stroke if it were simulated from speed.
      pressure: true,
    }
  })
}
// An undo or redo of a change on another page turns there first, then
// applies it after this long, so you see it happen.
const UNDO_TURN_MS = 450
const UNDO_WAIT_MS = 10_000

// Practice statuses in practice order, by their durable icon (the real
// strip reads the viewer's own list; this mockup writes nothing).
// Shown when the picked piece has no notes of its own yet.
const EXAMPLE_NOTES =
  '**Big picture:** keep it moving; the middle section is a waltz, not a ballad.\nOct 12 — first time through at tempo. Left hand still heavy in the bridge.'
// Phase 3: notes are broad strokes and practice-log entries; markings on the
// music itself belong in Annotate.
const EMPTY_NOTES =
  'Nothing yet. Big picture notes go here: what to remember about this piece, or a log of how practice is going. Markings on the music can be made in Annotate mode.'
const INFO_WIDTH = 380
// Fitting the toolbar's right-hand group (see fitLevel): the page cyclers'
// width (two 48pt buttons around the page count), the divider before
// Annotate with its margins, the labeled Annotate button, and the clock
// button's usual width until it's measured.
const CYCLERS_WIDTH = 173
const SEPARATOR_WIDTH = 9
const ANNOTATE_LABELED_WIDTH = 126
const CLOCK_WIDTH_GUESS = 129
// Practice Notes, Metronome, Theory reference and Display. (Info opens from
// the title.)
const TOOL_COUNT = 4
const QUEUE_WIDTH = 380
// A piece counts as practiced today once at least this long has been spent
// on it (30s; no longer also needing its last page reached, user 2026-10-27).
const PRACTICED_MS = 30_000

// A setlist's custom entries (Phase 6): each gets a placeholder page in the
// session, drawn like the Setlist PDF's Generated Program Page. Fixtures.
interface CustomEntry {
  name: string
  role: string
  notes?: string
  duration?: string
  // Counted as music: its name is set like a piece title.
  music?: boolean
}
const CUSTOM_ENTRIES: Record<string, CustomEntry> = {
  'c:welcome': {
    name: 'Welcome and Announcements',
    role: 'Welcome',
    notes: 'Introduce the guest choir before the prelude.',
    duration: '3:00',
  },
  'c:offering': { name: 'Offering', role: 'Offertory', duration: '4:00', music: true },
  'c:benediction': { name: 'Benediction', role: 'Sending' },
}
type QueueKey = number | string
const PHOTO_WIDTH = 320
// The metronome's panel, and the list of tempo markings it opens.
const METRONOME_WIDTH = 320
const MARKS_WIDTH = 220
const NOTES_WIDTH = 240
// What the metronome's toolbar button shows beside its icon while it plays.
type MetronomeShow = 'beat' | 'tempo' | 'icon'
// How much wider the metronome button is with its beat or tempo showing
// (measured in Chromium).
const METRONOME_BEAT_EXTRA = 24
const METRONOME_TEMPO_EXTRA = 33
const METRONOME_SHOW: [MetronomeShow, string][] = [
  ['beat', 'Beat'],
  ['tempo', 'Tempo'],
  ['icon', 'Icon only'],
]

// Photo controls (Phase 5): discrete steps, never live-dragged values.
// The Display panel's settings, per piece: the page layout (more pages on
// bigger screens, https://claude.ai/artifact/J9T8zCieMcc82cRqRJXKFD) and
// the photo filters.
interface Photo {
  brightness: number
  contrast: number
  grayscale: boolean
  invert: boolean
  margin: boolean
  // As many pages as fit (lib/sheetViewerSpreads.ts' fitPages), or one.
  pages: 'auto' | 'one'
  // By spread, or sliding one page at a time.
  turn: 'spread' | 'slide'
  // Page 1 alone, and each page linked to the next (a link on 4 keeps 4
  // and 5 together); both only when turning by spread.
  firstAlone: boolean
  links: number[]
}
const PHOTO_DEFAULT: Photo = {
  brightness: 100,
  contrast: 100,
  grayscale: false,
  invert: false,
  margin: false,
  pages: 'auto',
  turn: 'spread',
  firstAlone: false,
  links: [],
}
// The Mockup panel's pieces (see picks): Just a Closer Walk with Thee
// (engraved, upright Letter, 3 pp.), Toccata in F Major (an upright scan,
// 8 pp.), Allegro (a landscape A4 scan, 7 pp.), Andante con moto (landscape
// Letter, 4 pp.), Merry-Go-Round of Life (upright A4, 5 pp., 80 BPM in 3),
// How Many More Times (26 pp.), Benedictus (6 pp., 60 BPM in 6) and Waltz
// in E♭ (one page).
const MOCKUP_PICKS = [159, 29, 157, 144, 10, 61, 3, 129]
const PHOTO_STEP = 10
const PHOTO_MIN = 50
const PHOTO_MAX = 150

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  return `${m}:${String(seconds % 60).padStart(2, '0')}`
}
// The notes bar shows the first line, Markdown and all.
function firstLine(markdown: string) {
  return (markdown.split('\n').find((l) => l.trim()) ?? '').trim()
}

// Debounced turns (locked plan rule): a turn in the same direction within
// this long of the last one is ignored; the opposite direction always fires.
const DEBOUNCE_MS = 500
const CLOSE_CONFIRM_MS = 3000
const HINT_MS = 1800

function subscribeResize(callback: () => void) {
  window.addEventListener('resize', callback)
  return () => window.removeEventListener('resize', callback)
}
// The layout viewport's width, which pinch-zoom never changes: iPad Safari
// shrinks window.innerWidth as you zoom in, which switched the toolbar to
// its phone layout mid-zoom and redrew every page.
function useWindowWidth() {
  return useSyncExternalStore(subscribeResize, () => document.documentElement.clientWidth)
}

// Whether the page is pinch-zoomed in (the visual viewport scaled up).
// Browsers without visualViewport never report it.
// iPad Safari doesn't always fire resize at a pinch's end, so a lifted
// finger and a viewport scroll check again too.
function subscribeViewportZoom(callback: () => void) {
  window.visualViewport?.addEventListener('resize', callback)
  window.visualViewport?.addEventListener('scroll', callback)
  window.addEventListener('touchend', callback)
  return () => {
    window.visualViewport?.removeEventListener('resize', callback)
    window.visualViewport?.removeEventListener('scroll', callback)
    window.removeEventListener('touchend', callback)
  }
}
function usePinchZoomed() {
  return useSyncExternalStore(
    subscribeViewportZoom,
    () => (window.visualViewport?.scale ?? 1) > 1.05,
  )
}

/** The clock and stopwatch readouts, in the app's time figures
 * (`time-figures`: Atkinson Hyperlegible Next, tabular, spaced) at the
 * button's 500 weight (400, the durations' weight, read too thin here), so the time never shifts as it ticks;
 * picked from https://claude.ai/artifact/MErMxck4q46QJopCX3fGs1. Its colons
 * sit on the baseline, so each is raised 0.09em — centered on the figures'
 * height, measured from the font's own outlines. */
function ClockText({ text }: { text: string }) {
  return (
    <span className="time-figures whitespace-nowrap">
      {text.split(':').map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="relative -top-[0.09em]">:</span>}
          {part}
        </Fragment>
      ))}
    </span>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
// The stopwatch always shows seconds — without them it sat at 00:00 for its
// first minute and read as broken.
// Started or resumed between two of the readout's 250ms ticks, "now" is still
// the last tick's time, a moment before the start — clamped, so it never
// reads as negative (-1 seconds).
function stopwatchText(ms: number) {
  const s = Math.floor(Math.max(0, ms) / 1000)
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
}
// The clock's seconds are the menu's Show seconds switch (off by default);
// it keeps its leading zeros either way.
const clockFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const clockFormatSeconds = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

// No title tooltips on the viewer's controls (user, 2026-10-21): once Chrome
// on the Mac shows one, it keeps the plain arrow cursor while tooltip mode
// lasts, and a toolbar of touching buttons never lets it reset — so the hand
// cursor vanished across the whole bar. Each control keeps its aria-label.
function HitButton({
  label,
  onClick,
  children,
  faceClassName = '',
  disabled,
  inset,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  faceClassName?: string
  disabled?: boolean
  /** Keeps a face wider than 40px 4px inside its tap area, as a 40px face
   * always is — so a wide toolbar button (the armed "Exit?", the labeled
   * Annotate, the clock) sits as far from the screen's edge and its
   * neighbors as an icon does. */
  inset?: boolean
}) {
  return (
    <button
      type="button"
      data-hit
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`${HIT} group/b disabled:opacity-50 ${inset ? 'px-1' : ''}`}
    >
      <span className={`${FACE} ${faceClassName || FACE_HOVER}`}>{children}</span>
    </button>
  )
}

/** The metronome icon (Tabler's metronome, same strokes) in two drawings
 * for the swing: the body is drawn at identical coordinates in both, so not
 * even a fraction of a pixel of it moves; only the arm, its weight and the
 * gap where the arm crosses the body switch sides. (Mirroring the whole
 * icon with a transform moved the body slightly: its center line, x 11 of
 * 24, falls between screen pixels.) The second drawing is the first with
 * every x mirrored around 11. */
/** A subdivision as engraved notes: a quarter, two beamed eighths, three
 * eighths under a 3, or two beamed sixteenths. */
function NoteValueIcon({ value, size = 24 }: { value: Subdivision; size?: number }) {
  const note = (cx: number, top: number) => (
    <g key={cx}>
      <ellipse cx={cx} cy={18.6} rx={3.1} ry={2.25} transform={`rotate(-22 ${cx} 18.6)`} />
      <rect x={cx + 1.75} y={top} width={1.5} height={18.4 - top} />
    </g>
  )
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {value === 1 && note(10, 4)}
      {value === 2 && (
        <>
          {note(6, 4)}
          {note(16.5, 4)}
          <rect x={7.75} y={4} width={11.75} height={2.8} />
        </>
      )}
      {value === 3 && (
        <>
          {note(3.6, 8)}
          {note(11.1, 8)}
          {note(18.6, 8)}
          <rect x={5.35} y={8} width={15} height={2.4} />
          <text
            x={12.6}
            y={6}
            fontSize={6.5}
            fontWeight={700}
            textAnchor="middle"
            fontFamily="var(--font-sans)"
          >
            3
          </text>
        </>
      )}
      {value === 4 && (
        <>
          {note(6, 4)}
          {note(16.5, 4)}
          <rect x={7.75} y={4} width={11.75} height={2.5} />
          <rect x={7.75} y={8.4} width={11.75} height={2.5} />
        </>
      )}
    </svg>
  )
}

function MetronomeIcon({ size = 22, swung = false }: { size?: number; swung?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {swung ? (
        <>
          <path d="M7.847 8.188l.72 -3.236a2.493 2.493 0 0 1 4.867 0l3.025 13.614a2 2 0 0 1 -1.952 2.434h-7.014a2 2 0 0 1 -1.952 -2.434l.524 -2.357m4.935 1.791l-9 -13" />
          <path d="M3 5a1 1 0 1 1 -2 0a1 1 0 1 1 2 0" />
        </>
      ) : (
        <>
          <path d="M14.153 8.188l-.72 -3.236a2.493 2.493 0 0 0 -4.867 0l-3.025 13.614a2 2 0 0 0 1.952 2.434h7.014a2 2 0 0 0 1.952 -2.434l-.524 -2.357m-4.935 1.791l9 -13" />
          <path d="M19 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" />
        </>
      )}
    </svg>
  )
}

/** The metronome's panel (option A5 of
 * https://claude.ai/artifact/FqYsh6YjuaqHNeFBzmuqZD): the tempo, "BPM" beside
 * it between − and +, the Italian marking under them (a list to jump to),
 * one tile per beat with a dot per click under it, "− 3 beats +" beside the
 * subdivision's note menu (option B with C's dots, of
 * https://claude.ai/artifact/1ueVX73wWrosYCdRbVCftG), then Start and Tap.
 * Typing a tempo, the two lists, holding − or + and tap tempo keep their
 * state here; the settings themselves are the piece's, kept by the viewer. */
function MetronomeBody({
  settings,
  onChange,
  playing,
  beat,
  click,
  onToggle,
  hint,
  show,
  onShowChange,
}: {
  settings: MetronomeSettings
  onChange: (update: (m: MetronomeSettings) => MetronomeSettings) => void
  playing: boolean
  beat: number
  click: number
  onToggle: () => void
  hint: string | null
  show: MetronomeShow
  onShowChange: (show: MetronomeShow) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [marksOpen, setMarksOpen] = useState(false)
  const markRef = useRef<HTMLButtonElement>(null)
  const marksStyle = useAnchoredPanel(markRef, marksOpen, 'below-center', {
    gap: 2,
    panelWidth: MARKS_WIDTH,
  })
  const [notesOpen, setNotesOpen] = useState(false)
  const noteRef = useRef<HTMLButtonElement>(null)
  const notesStyle = useAnchoredPanel(noteRef, notesOpen, 'below-right', {
    gap: 2,
    panelWidth: NOTES_WIDTH,
  })
  const subdivision = SUBDIVISIONS.find((d) => d.value === settings.subdivision) ?? SUBDIVISIONS[0]
  const taps = useRef<number[]>([])
  // Holding − or + steps by 5 after a moment; the click that ends a hold
  // doesn't step again.
  const hold = useRef<{ timer: number | null; held: boolean }>({ timer: null, held: false })
  const n = settings.levels.length
  const marking = markingFor(settings.bpm)

  function stepBpm(by: number) {
    onChange((m) => ({ ...m, bpm: clampBpm(m.bpm + by) }))
  }
  function holdStart(dir: -1 | 1) {
    hold.current.held = false
    const repeat = () => {
      hold.current.held = true
      stepBpm(dir * METRONOME_HOLD_STEP)
      hold.current.timer = window.setTimeout(repeat, 180)
    }
    hold.current.timer = window.setTimeout(repeat, 450)
  }
  function holdEnd() {
    if (hold.current.timer !== null) window.clearTimeout(hold.current.timer)
    hold.current.timer = null
  }
  function commitDraft(keep: boolean) {
    const bpm = keep ? parseBpm(draft) : null
    if (bpm !== null) onChange((m) => ({ ...m, bpm }))
    setEditing(false)
  }
  function tap() {
    const result = tapTempo(taps.current, performance.now())
    taps.current = result.taps
    const bpm = result.bpm
    if (bpm !== null) onChange((m) => ({ ...m, bpm }))
  }

  const bordered = `${FACE} border border-border bg-paper-raised group-hover/b:border-accent`
  const stepper = (dir: -1 | 1) => (
    <button
      type="button"
      data-hit
      aria-label={dir < 0 ? 'Slower' : 'Faster'}
      disabled={dir < 0 ? settings.bpm <= METRONOME_MIN_BPM : settings.bpm >= METRONOME_MAX_BPM}
      onPointerDown={() => holdStart(dir)}
      onPointerUp={holdEnd}
      onPointerLeave={holdEnd}
      onPointerCancel={holdEnd}
      onClick={() => {
        if (!hold.current.held) stepBpm(dir)
        hold.current.held = false
      }}
      className={`${HIT} group/b disabled:opacity-50`}
    >
      <span className={bordered}>{dir < 0 ? <IconMinus size={20} /> : <IconPlus size={20} />}</span>
    </button>
  )

  return (
    <div className="flex flex-col gap-3 px-5 pt-3 pb-5">
      <div className="grid grid-cols-[auto_auto_auto] items-center justify-center gap-x-2">
        {stepper(-1)}
        {/* The tempo and "BPM" as one pair, centered between − and +. Tap
            the number to type one. */}
        <span className="flex items-baseline justify-self-center gap-1.5">
          {editing ? (
            <input
              autoFocus
              inputMode="numeric"
              maxLength={3}
              value={draft}
              aria-label="Tempo in BPM"
              onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
              onFocus={(event) => event.target.select()}
              onBlur={() => commitDraft(true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitDraft(true)
                if (event.key === 'Escape') {
                  event.preventDefault()
                  commitDraft(false)
                }
              }}
              className="h-12 w-[3.2ch] rounded-lg border border-accent bg-paper-raised text-center time-figures text-[44px] font-medium leading-none text-ink outline-none"
            />
          ) : (
            <button
              type="button"
              data-hit
              aria-label={`Tempo ${settings.bpm} BPM. Tap to type one`}
              onClick={() => {
                setDraft(String(settings.bpm))
                setEditing(true)
              }}
              className="flex h-12 min-w-12 cursor-text items-center justify-center rounded-lg px-1 time-figures text-[44px] font-medium leading-none text-ink hover:bg-(--sv-hover)"
            >
              <TimeText text={String(settings.bpm)} />
            </button>
          )}
          <span className="text-[15px] text-ink-soft">BPM</span>
        </span>
        {stepper(1)}
        <div className="col-span-3 flex justify-center">
          <button
            ref={markRef}
            type="button"
            data-hit
            aria-expanded={marksOpen}
            aria-label={`Tempo marking ${marking}. Choose another`}
            onClick={() => setMarksOpen(!marksOpen)}
            className={`${HIT} group/b`}
          >
            <span
              className={`${FACE} ${marksOpen ? 'bg-(--sv-hover)' : FACE_HOVER} gap-0.5 px-2 font-display text-sm font-medium italic`}
            >
              {marking}
              <IconChevronDown size={14} className="text-ink-faint" />
            </span>
          </button>
        </div>
      </div>

      {/* One tile per beat: tap to go played → accented → silent. Option D
          of https://claude.ai/artifact/RfnXwd9X9xMmBWgUXnd9DZ: the muted
          green level in a well of the panel's own paper. The beat
          playing now is outlined, and, with a subdivision picked, under each
          tile a dot per click (the beat's own first, stronger) lights the
          click playing now. */}
      <div className="-mx-3 flex flex-wrap justify-center" role="group" aria-label="Beats">
        {settings.levels.map((level, i) => (
          <button
            key={i}
            type="button"
            data-hit
            aria-label={`Beat ${i + 1}: ${['silent', 'played', 'accented'][level]}`}
            onClick={() =>
              onChange((m) => ({
                ...m,
                levels: m.levels.map((l, j) => (j === i ? nextLevel(l) : l)),
              }))
            }
            className={`flex ${settings.subdivision > 1 ? 'h-[84px]' : 'h-[74px]'} w-[50px] cursor-pointer flex-col items-center justify-end gap-1 p-1`}
          >
            <span
              className={`flex h-[46px] w-[44px] items-end overflow-hidden rounded-lg border bg-paper ${
                playing && beat === i
                  ? 'border-accent ring-2 ring-accent'
                  : level === 0
                    ? 'border-dashed border-ink-faint'
                    : 'border-border'
              }`}
            >
              <span
                className={`w-full ${playing && beat === i ? 'bg-accent' : 'bg-accent-muted'} ${
                  level === 2 ? 'h-full' : level === 1 ? 'h-1/2' : 'h-0'
                }`}
              />
            </span>
            {settings.subdivision > 1 && (
              <span className="flex h-1.5 items-center gap-[3px]">
                {Array.from({ length: settings.subdivision }, (_, j) => (
                  <span
                    key={j}
                    className={`size-1.5 rounded-full ${
                      playing && beat === i && click === j
                        ? 'bg-accent'
                        : level === 0
                          ? 'ring-1 ring-border ring-inset'
                          : j === 0
                            ? 'bg-ink-faint'
                            : 'bg-border'
                    }`}
                  />
                ))}
              </span>
            )}
            <span className="time-figures text-xs text-ink-soft">{i + 1}</span>
          </button>
        ))}
      </div>
      {/* The beat count on the left, the subdivision's note menu on the
          right. */}
      <div className="-mx-1 -mt-3 flex items-center justify-between">
        <div className="flex items-center">
          <HitButton
            label="Fewer beats"
            disabled={n <= METRONOME_MIN_BEATS}
            onClick={() => onChange((m) => ({ ...m, levels: resizeBeats(m.levels, n - 1) }))}
          >
            <IconMinus size={20} />
          </HitButton>
          <span className="w-[7ch] text-center">{counted(n, 'beat')}</span>
          <HitButton
            label="More beats"
            disabled={n >= METRONOME_MAX_BEATS}
            onClick={() => onChange((m) => ({ ...m, levels: resizeBeats(m.levels, n + 1) }))}
          >
            <IconPlus size={20} />
          </HitButton>
        </div>
        <button
          ref={noteRef}
          type="button"
          data-hit
          aria-expanded={notesOpen}
          aria-label={`Clicks: ${subdivision.label}. Choose another`}
          onClick={() => setNotesOpen(!notesOpen)}
          className={`${HIT} group/b`}
        >
          <span className={`${bordered} gap-0.5 px-2`}>
            <NoteValueIcon value={settings.subdivision} />
            <IconChevronDown size={14} className="text-ink-faint" />
          </span>
        </button>
      </div>

      {/* What the toolbar button shows beside its swinging icon while it
          plays: the beat number, the tempo, or nothing. Your choice on every
          piece. Drawn like the clock menu's Clock / Stopwatch switch, with
          its label above it so all three fit the panel's width. */}
      <div className="flex flex-col gap-1">
        <span className="text-sm text-ink-soft">Toolbar shows:</span>
        <div
          role="radiogroup"
          aria-label="While playing, the toolbar button shows"
          className="flex rounded-[13px] bg-paper-sunken px-1"
        >
          {METRONOME_SHOW.map(([value, label]) => (
            <button
              key={value}
              type="button"
              data-hit
              role="radio"
              aria-checked={show === value}
              onClick={() => onShowChange(value)}
              className={`${HIT} min-w-0 flex-1 group/b`}
            >
              <span
                className={`${FACE} w-full min-w-0 px-1 ${
                  show === value ? 'bg-paper-raised font-medium shadow-sm' : 'text-ink-soft'
                }`}
              >
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-1 flex">
        <button type="button" data-hit onClick={onToggle} className={`${HIT} group/b flex-1 px-1`}>
          <span
            className={`${FACE} w-full bg-accent-fill font-medium text-white group-hover/b:bg-accent-fill/90`}
          >
            {playing ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
            {playing ? 'Stop' : 'Start'}
          </span>
        </button>
        <button type="button" data-hit onClick={tap} className={`${HIT} group/b px-1`}>
          <span className={`${bordered} px-3`}>
            <IconHandFinger size={20} />
            Tap
          </span>
        </button>
      </div>
      {/* A piece with no tempo of its own says where it started. */}
      {hint && <p className="-mt-1 text-center text-xs text-ink-muted italic">{hint}</p>}

      {notesOpen &&
        notesStyle &&
        createPortal(
          <>
            {/* A tap anywhere else closes the list, not the panel. */}
            <div className="fixed inset-0 z-[55]" onPointerDown={() => setNotesOpen(false)} />
            <div
              role="listbox"
              aria-label="Clicks"
              style={{ ...notesStyle, width: NOTES_WIDTH }}
              className="z-[60] rounded-xl border border-border bg-paper py-1 shadow-xl [--sv-hover:var(--color-paper-hover)]"
            >
              {SUBDIVISIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  data-hit
                  role="option"
                  aria-selected={settings.subdivision === d.value}
                  onClick={() => {
                    onChange((m) => ({ ...m, subdivision: d.value }))
                    setNotesOpen(false)
                  }}
                  className={`${HIT} group/b w-full px-1`}
                >
                  <span className={`${FACE} ${FACE_HOVER} w-full justify-start gap-3 px-3`}>
                    <NoteValueIcon value={d.value} />
                    <span className="flex-1 text-left">{d.label}</span>
                    <span className="w-3.5">
                      {settings.subdivision === d.value && (
                        <IconCheck size={14} className="text-accent" />
                      )}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}

      {marksOpen &&
        marksStyle &&
        createPortal(
          <>
            {/* A tap anywhere else closes the list, not the panel. */}
            <div className="fixed inset-0 z-[55]" onPointerDown={() => setMarksOpen(false)} />
            <div
              role="listbox"
              aria-label="Tempo markings"
              style={{ ...marksStyle, width: MARKS_WIDTH }}
              className="z-[60] rounded-xl border border-border bg-paper py-1 shadow-xl [--sv-hover:var(--color-paper-hover)]"
            >
              {TEMPO_MARKINGS.map((mark) => (
                <button
                  key={mark.name}
                  type="button"
                  data-hit
                  role="option"
                  aria-selected={marking === mark.name}
                  onClick={() => {
                    onChange((m) => ({ ...m, bpm: mark.bpm }))
                    setMarksOpen(false)
                  }}
                  className={`${HIT} group/b w-full px-1`}
                >
                  <span className={`${FACE} ${FACE_HOVER} w-full justify-start gap-3 px-3`}>
                    <span className="flex-1 text-left font-display italic">{mark.name}</span>
                    <TimeText text={String(mark.bpm)} className="text-sm text-ink-muted" />
                    <span className="w-3.5">
                      {marking === mark.name && <IconCheck size={14} className="text-accent" />}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}
    </div>
  )
}

// Display's page layout as one choice of three pictures (design B of
// https://claude.ai/artifact/J9T8zCieMcc82cRqRJXKFD): one page, spreads, or
// pages sliding a page at a time. Spreads and Sliding grey out while the
// screen fits only one page (or the whole piece); One page never does, so
// it can always be switched back from.
type LayoutChoice = 'one' | 'spread' | 'slide'
function LayoutPicture({ kind }: { kind: LayoutChoice }) {
  const page = (x: number, dashed = false) => (
    <rect
      x={x}
      y={6}
      width={16}
      height={22}
      rx={1.5}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeDasharray={dashed ? '2.5 2' : undefined}
    />
  )
  return (
    <svg width={56} height={34} viewBox="0 0 56 34" aria-hidden="true">
      {kind === 'one' && page(20)}
      {kind === 'spread' && (
        <>
          {page(11)}
          {page(29)}
        </>
      )}
      {kind === 'slide' && (
        <>
          {page(2, true)}
          {page(20)}
          {page(38)}
          <path
            d="M23 31h12m-3 -2.5l3 2.5l-3 2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  )
}
function LayoutPictures({
  value,
  onChange,
  screenIdle,
}: {
  value: LayoutChoice
  onChange: (v: LayoutChoice) => void
  screenIdle: boolean
}) {
  const items: [LayoutChoice, string][] = [
    ['one', 'One page'],
    ['spread', 'Spreads'],
    ['slide', 'Sliding'],
  ]
  return (
    <div role="radiogroup" aria-label="Pages" className="grid grid-cols-3 gap-1.5 pb-1">
      {items.map(([kind, label]) => (
        <button
          key={kind}
          type="button"
          data-hit
          role="radio"
          aria-checked={value === kind}
          disabled={screenIdle && kind !== 'one'}
          onClick={() => onChange(kind)}
          className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-1 pt-2.5 pb-2 text-[13px] disabled:opacity-50 ${
            value === kind
              ? 'border-accent bg-accent-soft font-medium text-accent'
              : 'border-border bg-paper-raised text-ink-soft hover:border-accent'
          }`}
        >
          <LayoutPicture kind={kind} />
          {label}
        </button>
      ))}
    </div>
  )
}

/** A faint, tappable "coming soon" button — the app's InfoTooltip treatment. */
function SoonButton({
  label,
  message,
  children,
}: {
  label: string
  message: string
  children: ReactNode
}) {
  return (
    <span data-hit className={HIT}>
      <InfoTooltip
        message={message}
        ariaLabel={label}
        showPointerCursor={false}
        triggerClassName="flex size-12 items-center justify-center text-ink-fainter"
      >
        {children}
      </InfoTooltip>
    </span>
  )
}

type ClockMode = 'clock' | 'stopwatch'

export function SheetViewerMockup() {
  useMockupTitle('Sheet Viewer')
  // Nothing here scrolls: no page bounce, no browser pull-to-refresh.
  useNoPageScroll()
  // The screen stays awake, as in the real viewer (User Settings' switch
  // is on by default).
  useKeepScreenAwake(true)
  useNoContextMenu()
  const navigate = useNavigate()
  const width = useWindowWidth()
  // Pinch-zoomed in, the score pans instead of turning: taps and swipes
  // on it do nothing (the pedal keys and the toolbar still turn).
  const zoomed = usePinchZoomed()
  const clockAnchorRef = useRef<HTMLDivElement>(null)
  // The clock button's width as drawn (seconds, a stopwatch's hours and the
  // clock face's own size all change it), for fitting the toolbar below.
  // Watched through the element itself (clockEl, set by its ref), which is
  // a new one whenever the toolbar changes layout; a detached one measures 0.
  const [clockWidth, setClockWidth] = useState(CLOCK_WIDTH_GUESS)
  const [clockEl, setClockEl] = useState<HTMLDivElement | null>(null)
  const clockRef = useCallback((node: HTMLDivElement | null) => {
    clockAnchorRef.current = node
    setClockEl(node)
  }, [])
  useEffect(() => {
    if (!clockEl) return
    const observer = new ResizeObserver(() => {
      const w = clockEl.getBoundingClientRect().width
      if (w > 0) setClockWidth(w)
    })
    observer.observe(clockEl)
    return () => observer.disconnect()
  }, [clockEl])
  // Phones, and any window too narrow for the one-row toolbar even with
  // its right-hand group at its most compact (see fitLevel), take the
  // two-row layout.
  const oneRowFits = clockWidth + SEPARATOR_WIDTH + 2 * 48 <= (width - 8 - CYCLERS_WIDTH) / 2
  const tier = width < 640 || !oneRowFits ? 'phone' : width >= 1100 ? 'wide' : 'mid'

  const [pieceId, setPieceId] = useState<number | null>(null)
  // The Mockup panel's turn test (lib/sheetViewerTurnTest.ts). A run that
  // Safari cut short by reloading the tab shows its report on return.
  const [turnTestResult, setTurnTestResult] = useState<string | null>(interruptedTurnTest)
  const [turnTestRunning, setTurnTestRunning] = useState(false)
  const [turnTestCopied, setTurnTestCopied] = useState(false)
  const { data: recent = [] } = useQuery({
    queryKey: ['pieces', 'sheet-viewer-mockup'],
    queryFn: () => searchPieces({ sort: 'dateAdded', dir: 'desc', limit: 60 }),
  })
  // The Mockup panel's pieces: eight from the dev library spanning its
  // formats (engraved and scanned, upright and landscape, Letter and A4,
  // one page to twenty-six), or the newest eight in another library.
  const { data: picked = [] } = useQuery({
    queryKey: ['pieces', 'sheet-viewer-mockup-picks'],
    queryFn: async () =>
      (await Promise.all(MOCKUP_PICKS.map((id) => getPiece(id).catch(() => null)))).filter(
        (p): p is Piece => p !== null,
      ),
  })
  const picks = picked.length ? picked : recent.slice(0, 8)
  const activeId = pieceId ?? picks[0]?.id ?? recent.find((p) => p.pageCount > 1)?.id ?? null
  const { data: piece } = useQuery({
    queryKey: ['piece', activeId],
    queryFn: () => getPiece(activeId as number),
    enabled: activeId !== null,
  })
  // A setlist session's custom entry showing instead of a piece.
  // Entry points link here with ?from=list (the sidebar's Practice List)
  // or ?from=setlist (Play Set); plain Play opens a single piece.
  const [searchParams] = useSearchParams()
  const from = searchParams.get('from')
  const [customKey, setCustomKey] = useState<string | null>(() =>
    from === 'setlist' ? 'c:welcome' : null,
  )
  const custom = customKey ? CUSTOM_ENTRIES[customKey] : null
  const pageCount = custom ? 1 : (piece?.pageCount ?? 1)

  // Practice List (Phase 6). Mockup fixtures from the library's newest
  // multi-page pieces; nothing is written.
  type SessionKind = 'piece' | 'list' | 'setlist'
  const [sessionKind, setSessionKind] = useState<SessionKind>(() =>
    from === 'list' ? 'list' : from === 'setlist' ? 'setlist' : 'piece',
  )
  const [listOverride, setListOverride] = useState<number[] | null>(null)
  const multi = recent.filter((p) => p.pageCount > 1)
  const practiceList = listOverride ?? multi.slice(0, 5).map((p) => p.id)
  const setlistPieces = multi.slice(5, 10).map((p) => p.id)
  const setlistQueue: QueueKey[] = [
    'c:welcome',
    ...setlistPieces.slice(0, 2),
    'c:offering',
    ...setlistPieces.slice(2),
    'c:benediction',
  ]
  // The setlist pieces' roles, in order (fixtures; the last has none).
  const SETLIST_PIECE_ROLES = ['Prelude', 'Opening Hymn', 'Anthem', 'Hymn of Response']
  const setlistRole = (id: number) =>
    sessionKind === 'setlist' ? (SETLIST_PIECE_ROLES[setlistPieces.indexOf(id)] ?? null) : null
  const SETLIST_NAME = 'Sunday Service (example)'
  const queueIds: QueueKey[] =
    sessionKind === 'list' ? practiceList : sessionKind === 'setlist' ? setlistQueue : []
  const currentKey: QueueKey | null = customKey ?? activeId
  const queueIndex = currentKey === null ? -1 : queueIds.indexOf(currentKey)
  const byId = new Map([...recent, ...picked].map((p) => [p.id, p]))
  // Practiced today: true marked, false explicitly unmarked (not re-marked
  // automatically that day). Clears at midnight in the real thing.
  const [practiced, setPracticed] = useState<Record<number, boolean>>({})
  // User Settings' Sheet Viewer switches at their defaults (the Mockup
  // panel's toggles for them came out once they were settled): practice
  // tracking on, after the real 30 seconds; hidden colors shown faintly;
  // the notes banner off for a piece whose own switch hasn't been set.
  const fastMinute = false
  const trackingOn = true
  const ghostsOn = true
  const barDefault = false
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  // The floating card that follows the pointer while dragging (Edit
  // Program's own pattern): where the pointer is, and where it grabbed the
  // row, so the card keeps that offset.
  const [dragGhost, setDragGhost] = useState<{
    x: number
    y: number
    dx: number
    dy: number
    width: number
  } | null>(null)

  const [pageState, setPage] = useState(1)
  // Manage Pages: pages skipped at a piece's start and end (a piece's own
  // setting, shared by everyone). Benedictus (piece 3, among the picks)
  // starts with its cover and blank page skipped. Display's Show skipped
  // pages lasts while the piece is open.
  const [skipByPiece, setSkipByPiece] = useState<Record<number, { start: number; end: number }>>({
    3: { start: 2, end: 0 },
  })
  const skip = (activeId !== null && skipByPiece[activeId]) || { start: 0, end: 0 }
  const skippedCount = custom ? 0 : skip.start + skip.end
  const [showSkippedFor, setShowSkippedFor] = useState<number | null>(null)
  const showSkipped = showSkippedFor !== null && showSkippedFor === activeId
  const [managePagesOpen, setManagePagesOpen] = useState(false)
  // Piece Preparation (S2 and Trim mode B of
  // https://claude.ai/artifact/3mpmGQfJggWhAUPXV5nNVg): each piece's trim
  // frames by page (shared by everyone in the real thing), your own Show
  // original pages per piece (on until you do a step yourself), and the
  // frames being edited while the Trim mode is open.
  const [trimsByPiece, setTrimsByPiece] = useState<Record<number, Record<number, TrimBox>>>({})
  // Pieces whose trims Reset switched off: kept for the Trim mode to start
  // from, the pages shown untrimmed. Saving frames switches them back on.
  const [trimsOff, setTrimsOff] = useState<number[]>([])
  const [originalByPiece, setOriginalByPiece] = useState<Record<number, boolean>>({})
  const [trimDraft, setTrimDraft] = useState<Record<number, TrimBox> | null>(null)
  const [resetArmed, setResetArmed] = useState(false)
  // The Trim mode's advice shows until the first drag.
  const [trimAdvice, setTrimAdvice] = useState(false)
  // The page whose frame was just set by hand (offered to all pages), and how
  // far Auto all pages has got.
  const [trimOffer, setTrimOffer] = useState<number | null>(null)
  const [autoTrimming, setAutoTrimming] = useState<{ done: number; total: number } | null>(null)
  const trimming = trimDraft !== null
  // Even Out Pages (S1 and M3 of
  // https://claude.ai/artifact/8Y17Ajmff4JToSMJCPzgFc): how far each of a
  // piece's pages is rotated and how large its notes are (shared by everyone
  // in the real thing), and the settings being made while its mode is open.
  const [evenOutByPiece, setEvenOutByPiece] = useState<Record<number, EvenOut>>({})
  const [evenDraft, setEvenDraft] = useState<EvenOut | null>(null)
  // Where the ruler sits on each page.
  const [rulers, setRulers] = useState<Record<number, StaffRuler>>({})
  const [evenAdvice, setEvenAdvice] = useState(false)
  // Its by-hand panel, the page whose size was just changed by hand (offered
  // to all pages), the pages the automatic buttons couldn't read, how far
  // they've got, and whether the level lines show.
  const [evenPanel, setEvenPanel] = useState(false)
  const [sizeOffer, setSizeOffer] = useState<number | null>(null)
  const [evenUnread, setEvenUnread] = useState<number[]>([])
  const [measuring, setMeasuring] = useState<{ done: number; total: number } | null>(null)
  const [leveling, setLeveling] = useState(false)
  const evening = evenDraft !== null
  // Either Piece Preparation mode: one page, the edge margin on, and the
  // piece's own pages only.
  const preparing = trimming || evening
  const evenOut: EvenOut = (activeId !== null && !custom && evenOutByPiece[activeId]) || {
    rotations: {},
    sizes: NO_NOTE_SIZES,
  }
  const noteSizes = evenOut.sizes
  const [pageAspect, setPageAspect] = useState(8.5 / 11)
  // The page's height in millimeters, for the staff size: a thumbnail is
  // drawn at 100 pixels to the inch.
  const [pageMm, setPageMm] = useState(279.4)
  const savedTrims = (activeId !== null && !custom && trimsByPiece[activeId]) || {}
  const trims = activeId !== null && trimsOff.includes(activeId) ? {} : savedTrims
  // The pages this piece runs through: `first` to `last`. The viewer counts
  // from `first` ("1 / 4"), so its page 1 is the first page of the music.
  const pageRange =
    custom || showSkipped
      ? { first: 1, last: pageCount }
      : shownRange(pageCount, skip.start, skip.end)
  const shownCount = pageRange.last - pageRange.first + 1
  // `page` is the file's page number, kept inside the range: opening a
  // piece at page 1 lands on its first shown page, its end on its last.
  const page = Math.min(Math.max(pageState, pageRange.first), pageRange.last)
  const viewerNumber = (n: number) => n - pageRange.first + 1
  // The shown pages' frames (a page with none is the whole page). Trimmed,
  // every page is drawn at the one scale their extent sets, until Note
  // Size sets one of its own; the edge margin stays on.
  const shownTrims = Array.from(
    { length: pageRange.last - pageRange.first + 1 },
    (_, i) => trims[pageRange.first + i] ?? FULL_PAGE,
  )
  const trimmedCount = shownTrims.filter(isTrimmed).length
  const evenDone = noteSizes.all !== null || Object.keys(evenOut.rotations).length > 0
  const evenCounts = evenOutCounts(evenOut, pageRange.first, pageRange.last)
  const prepared = Object.keys(trims).length > 0
  const showOriginal = activeId === null || (originalByPiece[activeId] ?? true)
  const trimView = prepared && !showOriginal && !preparing
  // How a page is drawn rotated: about its frame's middle when trimmed, and
  // about its own while evening out.
  const rotationOf = (n: number): DrawnRotation | null =>
    evenDraft
      ? rotationAbout(FULL_PAGE, evenDraft.rotations[n] ?? 0)
      : trimView
        ? rotationAbout(trims[n] ?? FULL_PAGE, evenOut.rotations[n] ?? 0)
        : null
  // The part of the page its frame covers once rotated.
  const rotatedFrame = (n: number) =>
    roomForRotation(trims[n] ?? FULL_PAGE, evenOut.rotations[n] ?? 0, pageAspect)
  // Even Out Pages draws a page with smaller notes larger, so every page's
  // notes come out one size; the page that grows most sets the extent.
  const pageScale = (n: number) =>
    noteScales(noteSizes, [
      n,
      ...Array.from({ length: shownCount }, (_, i) => pageRange.first + i),
    ])[0]
  const extent = trimExtent(
    shownTrims.map((_, i) => rotatedFrame(pageRange.first + i)),
    noteScales(
      noteSizes,
      shownTrims.map((_, i) => pageRange.first + i),
    ),
  )
  const [mode, setMode] = useState<'play' | 'annotate'>('play')
  const [tool, setTool] = useState<Tool | null>(null)
  // Each tool's own color and size (B2: a tool remembers what it last used).
  const [toolStyle, setToolStyle] = useState(() => loadToolMemory(TOOL_MEMORY_START).toolStyle)
  // The eraser has a size but no color.
  const [eraserSize, setEraserSize] = useState(() => loadToolMemory(TOOL_MEMORY_START).eraserSize)
  useEffect(() => saveToolMemory({ toolStyle, eraserSize }), [toolStyle, eraserSize])
  const eraserRadius = sizeValue('eraser', eraserSize) / 200
  const [menu, setMenu] = useState<
    | 'clock'
    | 'more'
    | 'info'
    | 'notes'
    | 'photo'
    | 'metronome'
    | 'queue'
    | 'layers'
    | 'size'
    | 'style'
    | null
  >(null)
  // Phase 11 trial: color layers hidden (kept per piece in the real thing),
  // and the page image's shape, so the marks can be laid over it.
  const [hiddenLayers, setHiddenLayers] = useState<number[]>([])
  // Phase 15: every page's marks, by "pieceId:page" (a page not yet touched
  // shows its sample marks), the stroke being drawn, where the eraser is,
  // and the session's undo history.
  const [marksByPage, setMarksByPage] = useState<Record<string, Mark[]>>({})
  const [live, setLive] = useState<StrokeMark | null>(null)
  const [eraserAt, setEraserAt] = useState<[number, number] | null>(null)
  // Phase 17: the text box open for typing, how far the page is lifted to
  // keep it clear of the keyboard, and a text mark being dragged.
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null)
  const [lift, setLift] = useState(0)
  const [textDrag, setTextDrag] = useState<{ id: string; dx: number; dy: number } | null>(null)
  // Select: the marks picked on a page, the loop being drawn, how far a
  // drag has moved them (shares of the page), and the color choice open.
  // Its text marks' drawn boxes are kept with it (measured when it's made,
  // moved with it), since a text's size is only known from the page.
  const [selection, setSelection] = useState<{
    key: string
    ids: string[]
    boxes: Map<string, PageBox>
  } | null>(null)
  const [lasso, setLasso] = useState<[number, number][] | null>(null)
  const [selectDrag, setSelectDrag] = useState<[number, number] | null>(null)
  const [selectColors, setSelectColors] = useState(false)
  // An on-screen keyboard is only real on a device (the Mockup panel's
  // pretend one came out once the text box's lift was settled).
  const fakeKeyboard = false
  const [history, setHistory] = useState<{ done: MarkChange[]; undone: MarkChange[] }>({
    done: [],
    undone: [],
  })
  // Photo controls and the margin, per piece (a practice setting).
  const [photoByPiece, setPhotoByPiece] = useState<Record<number, Photo>>({})
  // The metronome's tempo and beats, per piece (a practice setting; a piece
  // never set starts from its own BPM and beats per measure). It plays for
  // one piece at a time: moving to another stops it.
  const [metroByPiece, setMetroByPiece] = useState<Record<number, MetronomeSettings>>({})
  const [metroFor, setMetroFor] = useState<number | null>(null)
  const [metroBeat, setMetroBeat] = useState(-1)
  // The click within the beat (0 for the beat itself), for the tiles' dots.
  const [metroClick, setMetroClick] = useState(-1)
  const [swing, setSwing] = useState(false)
  const metroEngine = useRef<MetronomeEngine | null>(null)
  const reducedMotion = usePrefersReducedMotion()
  // A choice of yours that follows you to every piece, like the clock's.
  const [metroShow, setMetroShow] = useState<MetronomeShow>('icon')
  // The theme and Dark Mode Scores as the page opened with them; the Mockup
  // panel can try the other theme (restored on leaving).
  const [initialTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme)
  const [darkScores, setDarkScores] = useState(() =>
    document.documentElement.hasAttribute('data-dark-scores'),
  )
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    return () => {
      document.documentElement.dataset.theme = initialTheme
    }
  }, [theme, initialTheme])
  // Info (Phases 3–4). Everything here is local to the mockup: edits,
  // statuses and the bar's on/off are kept per piece but never written.
  const [notesOverride, setNotesOverride] = useState<Record<number, string>>({})
  const [statusOverride, setStatusOverride] = useState<Record<number, string | null>>({})
  // The favorite heart beside the title in About this piece (option B of
  // https://claude.ai/artifact/PFNMqbNZoR42qUDCyiPbuB), per piece.
  const [favoriteOverride, setFavoriteOverride] = useState<Record<number, boolean>>({})
  // Info's description: clamped to three lines until More; More shows only
  // when the text runs past them (measured as it lays out).
  const [descOpen, setDescOpen] = useState(false)
  const [descEl, setDescEl] = useState<HTMLDivElement | null>(null)
  const [descClipped, setDescClipped] = useState(false)
  useEffect(() => {
    if (!descEl) return
    const observer = new ResizeObserver(() =>
      setDescClipped(descEl.scrollHeight > descEl.clientHeight + 1),
    )
    observer.observe(descEl)
    return () => observer.disconnect()
  }, [descEl])
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null)
  // Your own statuses (read only — the mockup writes nothing).
  const { data: practiceStatuses = [] } = useQuery({
    queryKey: ['practice-statuses'],
    queryFn: listPracticeStatuses,
  })
  // Each piece's own banner choice; a piece without one follows barDefault.
  const [barShown, setBarShown] = useState<Record<number, boolean>>({})
  const barOn = activeId !== null && (barShown[activeId] ?? barDefault)
  const [hasNotes, setHasNotes] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [sheetFull, setSheetFull] = useState(false)
  const [closeArmed, setCloseArmed] = useState(false)
  // The queue row the arrow keys have picked (Enter opens it).
  const [queueCursor, setQueueCursor] = useState<number | null>(null)
  const [hint, setHint] = useState<{ text: string; id: number } | null>(null)
  const [showZones, setShowZones] = useState(false)
  const [showHits, setShowHits] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)

  const [clockOn, setClockOn] = useState(true)
  const [clockMode, setClockMode] = useState<ClockMode>('clock')
  const [showSeconds, setShowSeconds] = useState(false)
  const [swStart, setSwStart] = useState<number | null>(null)
  const [swAcc, setSwAcc] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [])
  const readout =
    clockMode === 'stopwatch'
      ? stopwatchText(swAcc + (swStart !== null ? Math.max(0, now - swStart) : 0))
      : (showSeconds ? clockFormatSeconds : clockFormat).format(now)

  const edited =
    activeId !== null && activeId in notesOverride ? notesOverride[activeId] : undefined
  const notes = edited !== undefined ? edited : hasNotes ? piece?.userNotes || EXAMPLE_NOTES : ''
  const notesAreExample = edited === undefined && hasNotes && !piece?.userNotes
  const status =
    activeId !== null && activeId in statusOverride
      ? statusOverride[activeId]
      : (piece?.practiceStatus ?? null)
  const favorite =
    activeId !== null && activeId in favoriteOverride
      ? favoriteOverride[activeId]
      : (piece?.favorite ?? false)
  const infoOpen = menu === 'info'
  const notesOpen = menu === 'notes'
  // Hidden while another menu or panel is open, so nothing stacks over it.
  // Practice Notes keeps it, so its banner switch shows its effect behind it.
  const showBar = notes !== '' && barOn && (menu === null || notesOpen) && !customKey

  const photo = (activeId !== null && photoByPiece[activeId]) || PHOTO_DEFAULT
  function setPhoto(change: Partial<Photo>) {
    if (activeId === null) return
    setPhotoByPiece({ ...photoByPiece, [activeId]: { ...photo, ...change } })
  }

  // More pages on bigger screens: as many as pass fitPages' two rules in
  // the score area, unless Display's Pages is One; grouped into spreads
  // (links, page 1 alone) or slid a page at a time. `page` is the first
  // page on screen.
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null)
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    if (!stageEl) return
    const observer = new ResizeObserver(() => {
      const r = stageEl.getBoundingClientRect()
      setStageSize({ width: Math.round(r.width), height: Math.round(r.height) })
    })
    observer.observe(stageEl)
    return () => observer.disconnect()
  }, [stageEl])
  // Trimmed, pages fit and spread in their trimmed shape.
  const slotAspect = trimView ? trimmedAspect(pageAspect, extent) : pageAspect
  // The Trim mode keeps the margin too, so a handle at the page's edge is
  // never at the screen's.
  const margin = photo.margin || trimView || preparing
  const pageGap = trimView ? TRIMMED_GAP : SPREAD_GAP
  const fit = fitPages(stageSize, slotAspect, custom ? 1 : shownCount, pageGap)
  // The Trim mode shows one page at a time.
  const perScreen = custom || photo.pages === 'one' || preparing ? 1 : fit.count
  const sliding = photo.turn === 'slide' && perScreen > 1
  const spreads = groupSpreads(
    pageRange.last,
    perScreen,
    photo.firstAlone,
    new Set(photo.links),
    pageRange.first,
  )
  const shown = pagesShown(page, pageRange.last, perScreen, sliding, spreads, pageRange.first)
  // Annotate marks the page on screen you touch, which stays the one marked
  // (the focused page) until you touch another or turn it away.
  const [focusPage, setFocusPage] = useState(1)
  const markPage = shown.includes(focusPage) ? focusPage : shown[0]
  // Display's Turn and Keep pages together grey out while nothing turns.
  // Spreads and Sliding grey out while the screen (or the piece) leaves
  // nothing to turn; Keep pages together also while showing one page.
  const screenIdle = custom
    ? null
    : fit.count >= shownCount
      ? 'The whole piece fits on screen, so nothing turns.'
      : fit.count === 1
        ? 'This screen fits one page at a time.'
        : null
  const layoutIdle = screenIdle ?? (photo.pages === 'one' ? 'Showing one page at a time.' : null)
  // Display's Keep pages together page, in place of the panel's own.
  const [displaySub, setDisplaySub] = useState(false)
  function openDisplay(open: boolean) {
    setDisplaySub(false)
    setMenu(open ? 'photo' : null)
  }

  // The metronome (option A5 of https://claude.ai/artifact/FqYsh6YjuaqHNeFBzmuqZD).
  const metro = (activeId !== null && metroByPiece[activeId]) || seedMetronome(piece ?? {})
  const metroPlaying = metroFor !== null && metroFor === activeId && !customKey
  // Beat or Tempo puts text beside the button's icon at all times: the
  // tempo, or the beat playing now (a dash while it's stopped).
  const metroText =
    customKey || metroShow === 'icon'
      ? null
      : metroShow === 'tempo'
        ? String(metro.bpm)
        : metroPlaying && metroBeat >= 0
          ? String(metroBeat + 1)
          : '\u2013'
  // A piece with no tempo of its own says where it started, until it's set.
  const metroHint =
    piece && piece.bpm == null && !(activeId !== null && activeId in metroByPiece)
      ? 'No tempo on this piece: 100 BPM, 4 beats'
      : null
  function changeMetro(update: (m: MetronomeSettings) => MetronomeSettings) {
    if (activeId === null) return
    const base = seedMetronome(piece ?? {})
    setMetroByPiece((prev) => ({ ...prev, [activeId]: update(prev[activeId] ?? base) }))
  }
  // Opening the panel wakes the audio (from the tap or key press, which
  // browsers require) and keeps it awake while it's open, so Start sounds
  // at once; closing it lets the audio sleep again (lib/metronome.ts).
  function showMetronomePanel(open: boolean) {
    if (open) wakeMetronomeAudio(true)
    setMenu(open ? 'metronome' : null)
  }
  useEffect(() => {
    if (menu !== 'metronome') wakeMetronomeAudio(false)
  }, [menu])
  useEffect(() => () => wakeMetronomeAudio(false), [])
  function toggleMetronome() {
    if (activeId === null || customKey) return
    if (metroPlaying) {
      metroEngine.current?.stop()
      setMetroFor(null)
      return
    }
    metroEngine.current ??= new MetronomeEngine()
    metroEngine.current.start(metro, (beat, click) => {
      setMetroClick(click)
      if (click > 0) return
      setMetroBeat(beat)
      setSwing((s) => !s)
    })
    setMetroBeat(-1)
    setMetroClick(-1)
    setMetroFor(activeId)
  }
  // A change while it plays applies from the next beat.
  useEffect(() => {
    if (metroPlaying) metroEngine.current?.update(metro)
  }, [metro, metroPlaying])
  // Moving to another piece (or leaving) stops it; the next piece's own
  // tempo is ready to start.
  useEffect(() => () => metroEngine.current?.stop(), [activeId, customKey])
  // Phase 5: with Dark Mode Scores on, the page is already inverted, so
  // Invert shows as on and locked, and the user's own invert is set aside
  // (not cleared) until Dark Mode Scores is off again.
  const invertHidden = theme === 'dark' && darkScores
  // The theme's own treatment sits underneath, never shown as a setting
  // (plan): the dark theme's 85% dim, or Dark Mode Scores' invert — then
  // the user's filters on top, so their values stay relative to the theme.
  // On the page and its mat together (so an invert doesn't leave a white
  // frame), never on the annotation layer, a sibling.
  const scoreFilter =
    [
      theme === 'dark' ? (darkScores ? 'invert(0.95) hue-rotate(180deg)' : 'brightness(0.85)') : '',
      photo.brightness !== 100 ? `brightness(${photo.brightness / 100})` : '',
      photo.contrast !== 100 ? `contrast(${photo.contrast / 100})` : '',
      photo.grayscale ? 'grayscale(1)' : '',
      // A full invert, deliberately unlike Dark Mode Scores' invert(0.95):
      // a light-theme Invert reaches true black, where Dark Mode Scores
      // stops at near-black (#0d0d0d). Kept as is for now (user, Phase 5);
      // matching the two is an open question for later.
      photo.invert && !invertHidden ? 'invert(1) hue-rotate(180deg)' : '',
    ]
      .filter(Boolean)
      .join(' ') || 'none'
  const photoChanged =
    photo.brightness !== 100 || photo.contrast !== 100 || photo.grayscale || photo.invert

  const last = useRef({ dir: 0, at: 0 })
  const photoAnchorRef = useRef<HTMLDivElement>(null)
  const metronomeAnchorRef = useRef<HTMLDivElement>(null)
  const queueAnchorRef = useRef<HTMLDivElement>(null)
  const layersAnchorRef = useRef<HTMLDivElement>(null)
  const phoneRow2Ref = useRef<HTMLDivElement>(null)
  const infoAnchorRef = useRef<HTMLDivElement>(null)
  const notesAnchorRef = useRef<HTMLDivElement>(null)
  const moreAnchorRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  const hintTimer = useRef<number | undefined>(undefined)
  const undoTimer = useRef<number | undefined>(undefined)
  const pageBoxRef = useRef<HTMLDivElement>(null)
  // Every page box on screen, by page number; pageBoxRef is the marked one.
  const pageBoxes = useRef(new Map<number, HTMLDivElement>())
  useEffect(
    () => () => {
      window.clearTimeout(closeTimer.current)
      window.clearTimeout(hintTimer.current)
      window.clearTimeout(undoTimer.current)
    },
    [],
  )

  // An instruction pill: a tip, shown only its first few times
  // (lib/sheetViewerTips.ts).
  function tip(id: string, text: string) {
    if (takeTip(id)) flash(text)
  }
  function flash(text: string, ms = HINT_MS) {
    window.clearTimeout(hintTimer.current)
    setHint({ text, id: Date.now() })
    hintTimer.current = window.setTimeout(() => setHint(null), ms)
  }

  function turn(dir: -1 | 1) {
    finishText()
    const t = performance.now()
    if (dir === last.current.dir && t - last.current.at < DEBOUNCE_MS) {
      flash('Double-turn ignored')
      return
    }
    last.current = { dir, at: t }
    const next = turnTarget(page, dir, pageRange.last, perScreen, sliding, spreads, pageRange.first)
    if (next === null) {
      // In a queue (the Practice List or a setlist), turning past a piece's
      // end goes on to the next piece; back from its start, to the previous
      // piece's last page. Not in the Trim mode, which stays on its piece.
      const neighbor = queueIndex >= 0 && !preparing ? queueIds[queueIndex + dir] : undefined
      if (neighbor !== undefined) {
        const target = typeof neighbor === 'number' ? byId.get(neighbor) : undefined
        goToPiece(neighbor, dir > 0 ? 1 : (target?.pageCount ?? 1))
        const name = typeof neighbor === 'string' ? CUSTOM_ENTRIES[neighbor]?.name : target?.title
        flash(`${dir > 0 ? 'Next' : 'Previous'}: ${name ?? 'entry'}`)
        return
      }
      flash(
        dir < 0 ? 'First page' : queueIds.length && !preparing ? 'End of the list' : 'Last page',
      )
      return
    }
    setPage(next)
  }
  function goToPiece(key: QueueKey, toPage = 1) {
    setEditing(false)
    if (typeof key === 'string') {
      setCustomKey(key)
      setPage(1)
      return
    }
    setCustomKey(null)
    setPieceId(key)
    setPage(toPage)
  }
  function openSession(kind: SessionKind) {
    setSessionKind(kind)
    setMenu(null)
    setCustomKey(null)
    if (kind === 'list') {
      // The sidebar entry always starts at the top of the list (user, Phase
      // 6 review — not where you last were).
      if (practiceList.length === 0) {
        setMenu('queue')
        return
      }
      setPieceId(practiceList[0])
      setPage(1)
    } else if (kind === 'piece') {
      // Play on a piece that's on the list opens the list at it.
      if (activeId !== null && practiceList.includes(activeId)) setSessionKind('list')
      setPage(1)
    } else if (kind === 'setlist') {
      setCustomKey(setlistQueue[0] as string)
      setPage(1)
    }
  }
  const turnRef = useRef(turn)
  const stepHistoryRef = useRef(stepHistory)
  // The keys the viewer handles itself (below), each render's own.
  const keysRef = useRef<{
    menu: typeof menu
    escape: () => boolean
    goEnd: (end: 'first' | 'last') => void
    stepPiece: (dir: -1 | 1) => void
    moveQueue: (dir: -1 | 1) => void
    openQueued: () => void
    annotateKey: (key: string) => boolean
    metronome: () => void
  } | null>(null)
  useEffect(() => {
    turnRef.current = turn
    stepHistoryRef.current = stepHistory
    keysRef.current = {
      menu,
      escape: pressEscape,
      goEnd: goToEnd,
      stepPiece,
      moveQueue,
      openQueued,
      annotateKey,
      metronome: toggleMetronome,
    }
  })

  // Page-turner pedals pair as keyboards sending this fixed set (plan:
  // hardcoded, no remapping). Space/Enter would also press whichever
  // toolbar button last took focus, so the viewer claims them.
  // Pedals keep turning while Info is open (only taps close it first).
  const menuOpen = menu === 'clock' || menu === 'more'
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      // Typing in a field (a text mark, the notes): its own keys, ⌘Z too.
      const target = event.target as Element | null
      if (target?.closest('input, textarea, select, [role="listbox"]')) return
      const keys = keysRef.current
      if (!keys) return
      // ⌘Z undoes; ⇧⌘Z or ⌘Y redoes (Ctrl elsewhere), with a keyboard
      // attached.
      const command = (event.metaKey || event.ctrlKey) && !event.altKey
      const key = event.key.toLowerCase()
      if (command && (key === 'z' || (key === 'y' && !event.shiftKey))) {
        event.preventDefault()
        if (!event.repeat) stepHistoryRef.current(key === 'y' || event.shiftKey ? 'redo' : 'undo')
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // Shift+M starts or stops the metronome, anywhere in the viewer. Its
      // own handler, since the shortcut registry takes letters without Shift
      // only (M alone opens the panel, through the registry).
      if (event.shiftKey && key === 'm') {
        event.preventDefault()
        if (!event.repeat) keys.metronome()
        return
      }
      // Esc closes the open panel; with none open, it presses Exit (twice
      // to leave). A window over the viewer takes its own Esc.
      // Marked used (preventDefault), so in full screen Esc stays the
      // viewer's and doesn't leave full screen (lib/fullscreen.ts); F does.
      if (event.key === 'Escape') {
        if (!isAnyModalOpen() && keys.escape()) event.preventDefault()
        return
      }
      // In the open queue, ↑ and ↓ pick a piece and Enter opens it.
      if (keys.menu === 'queue' && ['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
        event.preventDefault()
        if (event.repeat && event.key === 'Enter') return
        if (event.key === 'Enter') keys.openQueued()
        else keys.moveQueue(event.key === 'ArrowUp' ? -1 : 1)
        return
      }
      // Annotate's own keys (tools, colors, sizes, Layers), only while
      // annotating — they work with its panels open, too.
      if (!event.shiftKey && keys.annotateKey(event.key.toLowerCase())) {
        event.preventDefault()
        return
      }
      if (menuOpen) return
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        if (!event.repeat) keys.goEnd(event.key === 'Home' ? 'first' : 'last')
        return
      }
      if (event.key === '[' || event.key === ']') {
        event.preventDefault()
        if (!event.repeat) keys.stepPiece(event.key === '[' ? -1 : 1)
        return
      }
      const back = ['ArrowLeft', 'ArrowUp', 'PageUp']
      const forward = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter']
      if (back.includes(event.key)) {
        event.preventDefault()
        if (!event.repeat) turnRef.current(-1)
      } else if (forward.includes(event.key)) {
        event.preventDefault()
        if (!event.repeat) turnRef.current(1)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [menuOpen])

  // Practiced today: time on each piece adds up while it's showing; past
  // PRACTICED_MS, it's marked.
  // A custom entry isn't a piece: nothing to mark.
  const viewId = customKey ? null : activeId
  const spent = useRef(new Map<number, number>())
  const viewing = useRef<{ id: number | null; since: number }>({ id: null, since: 0 })
  const threshold = useRef(PRACTICED_MS)
  const tracking = useRef(true)
  useEffect(() => {
    threshold.current = fastMinute ? 5_000 : PRACTICED_MS
    tracking.current = trackingOn
  }, [fastMinute, trackingOn])
  useEffect(() => {
    const now = Date.now()
    const prev = viewing.current
    if (prev.id !== null)
      spent.current.set(prev.id, (spent.current.get(prev.id) ?? 0) + now - prev.since)
    viewing.current = { id: viewId, since: now }
  }, [viewId])
  useEffect(() => {
    const t = window.setInterval(() => {
      const { id, since } = viewing.current
      // User Settings' practice-tracking switch off: nothing is recorded.
      if (!tracking.current || id === null) return
      if ((spent.current.get(id) ?? 0) + Date.now() - since < threshold.current) return
      setPracticed((prev) => (id in prev ? prev : { ...prev, [id]: true }))
    }, 1000)
    return () => window.clearInterval(t)
  }, [])

  // Neighbors load ahead so a turn shows the next page at once.
  useEffect(() => {
    if (activeId === null) return
    for (const p of [shown[0] - 1, shown[shown.length - 1] + 1]) {
      if (p >= pageRange.first && p <= pageRange.last)
        new Image().src = getPieceThumbnailUrl(activeId, p)
    }
  }, [activeId, shown, pageRange.first, pageRange.last])

  function pressClose() {
    window.clearTimeout(closeTimer.current)
    if (closeArmed) {
      setCloseArmed(false)
      navigate('/mockup')
      return
    }
    setCloseArmed(true)
    closeTimer.current = window.setTimeout(() => setCloseArmed(false), CLOSE_CONFIRM_MS)
  }

  function enterAnnotate() {
    setMode('annotate')
    // A tool is always picked in Annotate — the drawing tool last used —
    // and only ever switched; leaving Annotate is how it's put down.
    setTool(lastDrawTool)
    setMenu(null)
    tip('annotate', 'Annotate: draw on the page; turn with the arrows or a pedal')
  }
  function leaveAnnotate() {
    finishText()
    clearSelection()
    setMode('play')
    setTool(null)
    tip('play', 'Play: taps turn pages')
  }

  // The Trim mode (design B): its own bar in place of the toolbar, the page
  // whole and full size with its frame on it; turning works as usual. It
  // starts from the piece's frames; Done keeps the edits, Cancel drops them.
  function enterTrim() {
    if (activeId === null || custom) return
    if (mode === 'annotate') leaveAnnotate()
    setMenu(null)
    setTrimDraft({ ...savedTrims })
    setTrimOffer(null)
    setTrimAdvice(true)
  }
  function cancelTrim() {
    trimRun.current++
    setAutoTrimming(null)
    setTrimDraft(null)
  }
  function finishTrim() {
    if (activeId === null || !trimDraft) return
    const kept = Object.fromEntries(
      Object.entries(trimDraft).filter(([, box]) => isTrimmed(box)),
    ) as Record<number, TrimBox>
    const { [activeId]: _, ...others } = trimsByPiece
    void _
    setTrimsByPiece(Object.keys(kept).length ? { ...trimsByPiece, [activeId]: kept } : others)
    setTrimsOff(trimsOff.filter((id) => id !== activeId))
    cancelTrim()
    // Doing a step turns your own Show original pages off, so you see it.
    if (Object.keys(kept).length) {
      setOriginalByPiece({ ...originalByPiece, [activeId]: false })
      flash('Trimmed (mockup: nothing is written)')
    } else flash('No pages trimmed')
  }
  // The frame on the page in the Trim mode, and its helpers.
  const trimPage = shown[0]
  const trimBox = trimDraft?.[trimPage] ?? FULL_PAGE
  function setTrimBox(box: TrimBox) {
    if (!trimDraft) return
    setTrimAdvice(false)
    setTrimOffer(null)
    const { [trimPage]: _, ...rest } = trimDraft
    void _
    setTrimDraft(isTrimmed(box) ? { ...trimDraft, [trimPage]: box } : rest)
  }
  function trimLikePrevious() {
    if (!trimDraft || trimPage <= pageRange.first) return
    setTrimBox(trimDraft[trimPage - 1] ?? FULL_PAGE)
    flash(`Same as page ${viewerNumber(trimPage - 1)}`)
  }
  // The frame just set by hand, given to every page (offered once a drag
  // ends, as Even Out Pages offers a size).
  function giveFrameToAllPages() {
    if (!trimDraft) return
    const all = { ...trimDraft }
    for (let n = pageRange.first; n <= pageRange.last; n++) {
      if (isTrimmed(trimBox)) all[n] = trimBox
      else delete all[n]
    }
    setTrimDraft(all)
    setTrimOffer(null)
    flash(`This frame on all ${shownCount} pages`)
  }
  // Auto trim (this page) and Auto all pages: each page's edges drawn in to
  // the ink inside its own frame (lib/autoTrim.ts), only ever inward, three
  // pages at a time. A page whose frame moved while it was read is left alone.
  const trimRun = useRef(0)
  const trimDraftRef = useRef(trimDraft)
  useLayoutEffect(() => {
    trimDraftRef.current = trimDraft
  })
  async function autoTrimPages(pages: number[]) {
    if (!trimDraft || activeId === null || autoTrimming) return
    const id = activeId
    const before = trimDraft
    const run = ++trimRun.current
    setTrimAdvice(false)
    setTrimOffer(null)
    setAutoTrimming({ done: 0, total: pages.length })
    const found: Record<number, TrimBox | null> = {}
    const waiting = [...pages]
    let done = 0
    await Promise.all(
      [1, 2, 3].map(async () => {
        for (let n = waiting.shift(); n !== undefined; n = waiting.shift()) {
          try {
            found[n] = await autoTrimImage(getPieceThumbnailUrl(id, n), before[n] ?? FULL_PAGE)
          } catch {
            // It didn't load: left as it was.
          }
          if (trimRun.current !== run) return
          setAutoTrimming({ done: ++done, total: pages.length })
        }
      }),
    )
    if (trimRun.current !== run) return
    setAutoTrimming(null)
    if (!Object.keys(found).length) {
      flash(pages.length > 1 ? 'Couldn’t load the pages' : 'Couldn’t load the page')
      return
    }
    const next = { ...trimDraftRef.current }
    for (const n of Object.keys(found).map(Number)) {
      const from = before[n] ?? FULL_PAGE
      const box = found[n]
      if (!sameFrame(next[n] ?? FULL_PAGE, from)) delete found[n]
      else if (box && !sameFrame(box, from)) next[n] = box
    }
    if (!Object.keys(found).length) return
    setTrimDraft(next)
    flash(autoTrimMessage(before, found, viewerNumber), pages.length > 1 ? 4500 : undefined)
  }
  // The Even Out Pages mode: its own bar, the page whole and rotated, with a
  // five-line ruler on it for the size of its notes. Each page has its own
  // rotation and size. Done keeps the settings, Cancel drops them.
  const evenDraftRef = useRef(evenDraft)
  useLayoutEffect(() => {
    evenDraftRef.current = evenDraft
  })
  // Counts the automatic runs, so one still going when the mode closes is
  // dropped.
  const measureRun = useRef(0)
  const levelTimer = useRef(0)
  function enterEvenOut() {
    if (activeId === null || custom) return
    if (mode === 'annotate') leaveAnnotate()
    setMenu(null)
    setEvenDraft(evenOut)
    setRulers({})
    setEvenUnread([])
    setSizeOffer(null)
    setEvenAdvice(true)
  }
  function leaveEvenOut() {
    measureRun.current++
    setMeasuring(null)
    setEvenDraft(null)
    setEvenPanel(false)
  }
  function finishEvenOut() {
    if (activeId === null || !evenDraft) return
    const kept = tidyEvenOut(evenDraft)
    leaveEvenOut()
    if (kept.sizes.all === null && !Object.keys(kept.rotations).length) {
      const { [activeId]: _, ...others } = evenOutByPiece
      void _
      setEvenOutByPiece(others)
      flash('Nothing to even out')
      return
    }
    setEvenOutByPiece({ ...evenOutByPiece, [activeId]: kept })
    setOriginalByPiece({ ...originalByPiece, [activeId]: false })
    flash('Pages evened out (mockup: nothing is written)')
  }
  const evenPage = shown[0]
  // The ruler on screen takes the page's size, where it has one.
  const evenSpace = evenDraft ? noteSizeFor(evenDraft.sizes, evenPage) : null
  // It starts toward the page's right, clear of the panel.
  const rulerLeft = Math.max(0.05, 0.92 - RULER_WIDTH / fit.alone)
  const shownRuler = rulerFor(rulers[evenPage] ?? { ...RULER_START, left: rulerLeft }, evenSpace)
  function showLevelLines() {
    setLeveling(true)
    window.clearTimeout(levelTimer.current)
    levelTimer.current = window.setTimeout(() => setLeveling(false), 1400)
  }
  function rotatePage(deg: number) {
    if (!evenDraft) return
    setEvenAdvice(false)
    setEvenDraft({ ...evenDraft, rotations: withRotation(evenDraft.rotations, evenPage, deg) })
    showLevelLines()
  }
  function changeRuler(next: StaffRuler) {
    if (!evenDraft) return
    setEvenAdvice(false)
    setRulers({ ...rulers, [evenPage]: next })
    // Moved without being stretched, it measures nothing new.
    if (evenSpace !== null && next.height === shownRuler.height) return
    setEvenDraft({ ...evenDraft, sizes: withSize(evenDraft.sizes, evenPage, rulerSpace(next)) })
    setSizeOffer(evenPage)
  }
  function giveSizeToAllPages() {
    if (!evenDraft || evenSpace === null) return
    setEvenDraft({ ...evenDraft, sizes: sameSize(evenSpace) })
    setSizeOffer(null)
    flash(`Same note size on all ${shownCount} pages`)
  }
  function resetEvenPage() {
    if (!evenDraft) return
    setEvenDraft(resetPage(evenDraft, evenPage))
    const { [evenPage]: _, ...rest } = rulers
    void _
    setRulers(rest)
    setSizeOffer(null)
  }
  // The automatic buttons: each page's tilt and staff size, found from its
  // thumbnail (lib/pageMeasure.ts), three pages at a time. The ruler lands on
  // the first staff found.
  async function autoMeasure(pages: number[]) {
    if (activeId === null || measuring) return
    const id = activeId
    const run = ++measureRun.current
    setEvenAdvice(false)
    setSizeOffer(null)
    setMeasuring({ done: 0, total: pages.length })
    const found: Measured = {}
    const waiting = [...pages]
    let done = 0
    await Promise.all(
      [1, 2, 3].map(async () => {
        for (let n = waiting.shift(); n !== undefined; n = waiting.shift()) {
          try {
            found[n] = await measurePageImage(getPieceThumbnailUrl(id, n))
          } catch {
            // It didn't load: left as it was, like a page not measured.
          }
          if (measureRun.current !== run) return
          setMeasuring({ done: ++done, total: pages.length })
        }
      }),
    )
    const now = evenDraftRef.current
    if (measureRun.current !== run || !now) return
    setMeasuring(null)
    const read = Object.keys(found).map(Number)
    if (!read.length) {
      flash('Couldn’t load the pages')
      return
    }
    const next = applyMeasured(now, found, pages.length === shownCount)
    setEvenDraft(next)
    setEvenUnread([
      ...evenUnread.filter((n) => !read.includes(n)),
      ...read.filter((n) => found[n] === null),
    ])
    setRulers({
      ...rulers,
      ...Object.fromEntries(
        read.flatMap((n) => {
          const m = found[n]
          return m ? [[n, { left: rulerLeft, top: m.staffTop, height: m.space * 4 }]] : []
        }),
      ),
    })
    showLevelLines()
    flash(measuredMessage(next, found, viewerNumber), 4500)
  }

  // Reset undoes Trim onward (skipped pages stay), after a second tap.
  const resetTimer = useRef(0)
  function pressReset() {
    if (activeId === null) return
    if (!resetArmed) {
      setResetArmed(true)
      window.clearTimeout(resetTimer.current)
      resetTimer.current = window.setTimeout(() => setResetArmed(false), CLOSE_CONFIRM_MS)
      return
    }
    window.clearTimeout(resetTimer.current)
    setResetArmed(false)
    setTrimsOff([...trimsOff, activeId])
    setOriginalByPiece({ ...originalByPiece, [activeId]: true })
    flash('Piece Preparation reset (mockup: nothing is written)')
  }

  // Keyboard shortcuts (approved list): letters through the app's shortcut
  // registry (lib/shortcuts.ts — the same rules as every page, and listed
  // in the shortcut help, which the viewer renders for itself); page turns,
  // Home/End, [ ], Esc and undo/redo in the viewer's own key handler above,
  // listed here for the help.
  // Returns whether it used the press — always, so in full screen Esc
  // never leaves it here (lib/fullscreen.ts): it closes, then arms Exit,
  // and F leaves full screen.
  function pressEscape(): boolean {
    if (menu !== null) {
      setMenu(null)
      return true
    }
    // With Select, Esc closes the color choice, then clears the selection.
    if (selectColors) {
      setSelectColors(false)
      return true
    }
    if (selectedIds.length) {
      clearSelection()
      return true
    }
    // Even Out Pages' panel closes first; then, there and in the Trim mode,
    // Esc is Cancel.
    if (evenPanel) {
      setEvenPanel(false)
      return true
    }
    if (trimming) {
      cancelTrim()
      return true
    }
    if (evening) {
      leaveEvenOut()
      return true
    }
    // In Annotate (a panel already closed above) Esc leaves it — a tool is
    // never put down any other way — and never arms Exit.
    if (mode === 'annotate') {
      leaveAnnotate()
      return true
    }
    pressClose()
    return true
  }
  // Annotate's keys: D/H/T/E pick a tool (its own key again opens its color and size),
  // 1–6 the picked tool's color, - and = its size, L the Layers menu.
  // Returns whether the key was one of them.
  const TOOL_KEYS: Record<string, Tool> = {
    d: 'pen',
    h: 'highlighter',
    t: 'text',
    e: 'eraser',
    s: 'select',
  }
  const SIZE_NAMES: Record<Size, string> = {
    S: 'Small',
    M: 'Medium',
    L: 'Large',
    XL: 'Extra large',
  }
  function annotateKey(key: string): boolean {
    if (mode !== 'annotate') return false
    const picked = TOOL_KEYS[key]
    if (picked) {
      if (tool === picked) pickTool(picked)
      else {
        pickTool(picked)
        flash(TOOLS.find((t) => t.key === picked)?.label ?? '')
      }
      return true
    }
    // With a selection, Delete or Backspace deletes it, and 1–6 recolor it.
    if ((key === 'delete' || key === 'backspace') && tool === 'select') {
      if (selectedIds.length) deleteSelection()
      return true
    }
    if (/^[1-6]$/.test(key) && tool === 'select') {
      if (selectedIds.length) recolorSelection(Number(key) - 1)
      return true
    }
    if (/^[1-6]$/.test(key)) {
      const color = Number(key) - 1
      if (!tool || tool === 'eraser' || tool === 'select') return true
      setToolStyle({ ...toolStyle, [tool]: { ...toolStyle[tool], color } })
      if (tool === 'text' && textEdit) setTextEdit({ ...textEdit, layer: color })
      flash(`${TOOLS.find((t) => t.key === tool)?.label}: ${LAYER_COLORS[color].name}`)
      return true
    }
    if (key === '-' || key === '=') {
      if (!tool || tool === 'select') return true
      const current = tool === 'eraser' ? eraserSize : toolStyle[tool].size
      const order = sizesOf(tool)
      const at = order.indexOf(current) + (key === '=' ? 1 : -1)
      const size = order[Math.max(0, Math.min(order.length - 1, at))]
      if (tool === 'eraser') setEraserSize(size)
      else setToolStyle({ ...toolStyle, [tool]: { ...toolStyle[tool], size } })
      if (tool === 'text' && textEdit) setTextEdit({ ...textEdit, size: sizeValue('text', size) })
      flash(`${TOOLS.find((t) => t.key === tool)?.label}: ${SIZE_NAMES[size]}`)
      return true
    }
    if (key === 'l') {
      setMenu(menu === 'layers' ? null : 'layers')
      return true
    }
    return false
  }
  function goToEnd(end: 'first' | 'last') {
    finishText()
    setPage(end === 'first' ? 1 : pageCount)
  }
  function stepPiece(dir: -1 | 1) {
    finishText()
    if (preparing) return
    const neighbor = queueIndex >= 0 ? queueIds[queueIndex + dir] : undefined
    if (neighbor === undefined) {
      if (queueIds.length) flash(dir < 0 ? 'Start of the list' : 'End of the list')
      return
    }
    goToPiece(neighbor)
    const name =
      typeof neighbor === 'string' ? CUSTOM_ENTRIES[neighbor]?.name : byId.get(neighbor)?.title
    flash(`${dir > 0 ? 'Next' : 'Previous'}: ${name ?? 'entry'}`)
  }
  function moveQueue(dir: -1 | 1) {
    const count = queueIds.length
    if (!count) return
    const from = queueCursor ?? queueIndex
    const next = from < 0 ? (dir > 0 ? 0 : count - 1) : (from + dir + count) % count
    setQueueCursor(next)
    queueList.current?.querySelectorAll('[data-row]')[next]?.scrollIntoView({ block: 'nearest' })
  }
  function openQueued() {
    if (queueCursor === null || queueIds[queueCursor] === undefined) return
    goToPiece(queueIds[queueCursor])
    setMenu(null)
  }
  function toggleQueue() {
    setMenu(menu === 'queue' ? null : 'queue')
    setQueueCursor(null)
    setSheetFull(false)
  }
  function toggleStopwatch() {
    setClockOn(true)
    if (clockMode !== 'stopwatch') setClockMode('stopwatch')
    if (swStart !== null) {
      setSwAcc(swAcc + Date.now() - swStart)
      setSwStart(null)
      flash('Stopwatch paused')
    } else {
      setSwStart(Date.now())
      flash('Stopwatch started')
    }
  }
  const inQueue = sessionKind !== 'piece'
  const shortcutSections: ShortcutSection[] = [
    {
      title: 'Turning pages',
      before: true,
      rows: [
        { keys: ['→'], or: [['↓'], ['PgDn'], ['Space'], ['Enter']], label: 'Next page' },
        { keys: ['←'], or: [['↑'], ['PgUp']], label: 'Previous page' },
        { keys: ['Home'], or: [['End']], label: 'First / last page' },
        ...(inQueue ? [{ keys: ['['], or: [[']']], label: 'Previous / next piece' }] : []),
      ],
    },
    ...(inQueue
      ? [
          {
            title: 'In the queue',
            rows: [
              { keys: ['↑'], or: [['↓']], label: 'Pick a piece' },
              { keys: ['Enter'], label: 'Open it' },
            ],
          },
        ]
      : []),
    ...(mode === 'annotate'
      ? [
          {
            title: 'Annotate',
            rows: [
              { keys: ['D'], label: 'Pen' },
              { keys: ['H'], label: 'Highlighter' },
              { keys: ['T'], label: 'Text' },
              { keys: ['E'], label: 'Eraser' },
              { keys: ['S'], label: 'Select' },
              { keys: ['1', '6'], label: 'Color: Red, Yellow, Blue, Green, Purple, Ink' },
              { keys: ['-'], or: [['=']], label: 'Smaller / larger' },
              { keys: ['L'], label: 'Layers' },
              { keys: ['Delete'], label: 'Delete the selection' },
              { keys: ['Shift', 'Enter'], or: [['Esc']], label: 'Finish a text box' },
            ],
          },
        ]
      : []),
    ...(!customKey
      ? [{ title: 'Metronome', rows: [{ keys: ['Shift', 'M'], label: 'Start or stop' }] }]
      : []),
    {
      title: mode === 'annotate' ? 'Undo and leave' : 'Undo and exit',
      rows: [
        { keys: [COMMAND_KEY, 'Z'], label: 'Undo' },
        { keys: ['Shift', COMMAND_KEY, 'Z'], or: [[COMMAND_KEY, 'Y']], label: 'Redo' },
        {
          keys: ['Esc'],
          label:
            mode === 'annotate'
              ? 'Close a panel or clear the selection, then leave Annotate'
              : 'Close a panel, or exit (twice)',
        },
      ],
    },
  ]
  // A tool is never put down in Annotate, only switched: tapping the picked
  // one again opens its color and size, as the circle beside it does.
  // The drawing tool last picked (Pen, Highlighter or Text), for the zoomed
  // Annotate bar's tool button.
  const [lastDrawTool, setLastDrawTool] = useState<ColorTool>(
    () => loadToolMemory(TOOL_MEMORY_START).lastDrawTool,
  )
  if (tool && tool !== 'eraser' && tool !== 'select' && tool !== lastDrawTool) setLastDrawTool(tool)
  useEffect(() => saveToolMemory({ lastDrawTool }), [lastDrawTool])

  function pickTool(key: Tool) {
    if (tool !== key) {
      finishText()
      clearSelection()
      setTool(key)
      setMenu(null)
      tip(
        `tool-${key}`,
        key === 'text'
          ? 'Text: tap the page to write; tap text to edit it, or drag it to move it'
          : key === 'select'
            ? 'Select: draw a loop around marks, or tap one'
            : `${TOOLS.find((t) => t.key === key)?.label}: taps mark the page`,
      )
    } else if (key !== 'select') {
      const panel = key === 'eraser' ? 'size' : 'style'
      setMenu(menu === panel ? null : panel)
    }
  }

  // One finger on the score: a tap turns by where it lands, a swipe by which
  // way it goes (lib/sheetViewerGestures.ts). A second finger (a pinch)
  // cancels it.
  const down = useRef<StagePoint | null>(null)
  const fingers = useRef(new Set<number>())
  function onStagePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    // A tap anywhere while a text box is open finishes it, and only that.
    if (textEdit) {
      finishText()
      down.current = null
      return
    }
    // In Annotate, a touch on another page on screen makes it the marked
    // one, then is handled again by the handler that page's render made.
    if (mode === 'annotate' && !custom) {
      const hit = shown.find((n) => {
        const r = pageBoxes.current.get(n)?.getBoundingClientRect()
        return (
          r &&
          event.clientX >= r.left &&
          event.clientX <= r.right &&
          event.clientY >= r.top &&
          event.clientY <= r.bottom
        )
      })
      if (hit !== undefined && hit !== markPage) {
        flushSync(() => setFocusPage(hit))
        stagePointerDownRef.current(event)
        return
      }
    }
    // Pen, highlighter or eraser picked: the pointer marks the page, zoomed
    // in or not (two fingers still pinch and pan).
    if (markTool()) {
      startMark(event)
      return
    }
    // Select picked: a loop, a tap, or a drag of the selection.
    if (selectTool()) {
      startSelect(event)
      return
    }
    // Zoomed in, a drag pans the page; leave it to the browser.
    if (zoomed) return
    fingers.current.add(event.pointerId)
    // Its lift always reaches the score, even over the toolbar, so a
    // finger is never left counted as down.
    event.currentTarget.setPointerCapture(event.pointerId)
    if (fingers.current.size > 1) down.current = null
    else if (event.button === 0)
      down.current = { x: event.clientX, y: event.clientY, t: performance.now() }
  }
  const stagePointerDownRef = useRef(onStagePointerDown)
  useLayoutEffect(() => {
    stagePointerDownRef.current = onStagePointerDown
  })
  function onStagePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (finishMark(event)) return
    if (finishSelect(event)) return
    fingers.current.delete(event.pointerId)
    const start = down.current
    down.current = null
    if (!start) return
    if (mode === 'annotate' && tool) {
      // The Text tool: a tap on the page opens a text box there.
      if (tool === 'text' && !custom && activeId !== null) {
        const p = pagePoint({ clientX: start.x, clientY: start.y })
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
        if (p && moved < 10 && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1) startTextBox(p)
      }
      return
    }
    const end = { x: event.clientX, y: event.clientY, t: performance.now() }
    const dir = stageTurn(start, end, event.currentTarget.getBoundingClientRect())
    if (dir) turn(dir)
  }
  function onStagePointerCancel(event: React.PointerEvent<HTMLDivElement>) {
    if (marking.current?.id === event.pointerId) cancelMark()
    if (selecting.current?.id === event.pointerId) cancelSelect()
    fingers.current.delete(event.pointerId)
    down.current = null
  }

  // Marking (Phase 15). Strokes go through perfect-freehand
  // (lib/sheetViewerMarks.ts) with an Apple Pencil's real pressure, or
  // pressure simulated from speed for a finger or mouse. Every point is a
  // share of the page, so marks keep their place at any size.
  const pageKey = `${activeId}:${markPage}`
  const marksFor = (key: string) => marksByPage[key] ?? seedMarks(Number(key.split(':')[1]))
  // Info's Download PDF + Annotations: how many of the piece's marks it
  // would carry, and how many it leaves out for being in a hidden color.
  const pieceMarks = Array.from({ length: pageCount }, (_, i) =>
    marksFor(`${activeId}:${i + 1}`),
  ).flat()
  const exportHidden = pieceMarks.filter((m) => hiddenLayers.includes(m.layer)).length
  const exportShown = pieceMarks.length - exportHidden
  const marking = useRef<{ id: number; type: string } | null>(null)
  const liveRef = useRef<StrokeMark | null>(null)
  // Where the pointer is, while a pen stroke without a stylus is drawn.
  const mouseRaw = useRef<[number, number] | null>(null)
  const erasing = useRef<{
    key: string
    before: Mark[]
    removed: Set<string>
    last: [number, number]
    // Each text mark's drawn box: text wraps, so its size is only known
    // from the page.
    textBoxes: Map<string, PageBox>
  } | null>(null)
  const markCount = useRef(0)
  function markTool() {
    if (mode !== 'annotate' || custom || activeId === null) return null
    return tool === 'pen' || tool === 'highlighter' || tool === 'eraser' ? tool : null
  }
  function pagePoint(event: { clientX: number; clientY: number }): [number, number] | null {
    const box = pageBoxRef.current?.getBoundingClientRect()
    if (!box?.width) return null
    return pointOnRotated(box, rotationOf(markPage), event.clientX, event.clientY)
  }
  function startMark(event: React.PointerEvent<HTMLDivElement>) {
    const current = marking.current
    if (current && current.id !== event.pointerId) {
      // A palm that landed before the Pencil: drop its mark, take the Pencil.
      // A finger while the Pencil draws: ignored. A second finger: a pinch,
      // so the mark it would have left is dropped.
      if (current.type === 'pen' && event.pointerType !== 'pen') return
      cancelMark()
      if (event.pointerType !== 'pen') return
    }
    if (event.button !== 0) return
    const p = pagePoint(event)
    const t = markTool()
    if (!p || !t) return
    event.currentTarget.setPointerCapture(event.pointerId)
    marking.current = { id: event.pointerId, type: event.pointerType }
    if (t === 'eraser') {
      erasing.current = {
        key: pageKey,
        before: marksFor(pageKey),
        removed: new Set(),
        last: p,
        textBoxes: drawnTextBoxes(),
      }
      eraseTo(p)
      return
    }
    const style = toolStyle[t]
    // Drawing in a hidden color shows that layer again.
    if (hiddenLayers.includes(style.color)) {
      setHiddenLayers(hiddenLayers.filter((l) => l !== style.color))
      flash(`${LAYER_COLORS[style.color].name} unhidden`)
    }
    markCount.current += 1
    // A pen stroke without a stylus is eased as it's drawn (easeMousePoint)
    // and saved with its own pressures; the raw pointer is kept for where it
    // lifts.
    const eased = t === 'pen' && event.pointerType !== 'pen'
    mouseRaw.current = eased ? p : null
    const mark: StrokeMark = {
      id: `m${markCount.current}`,
      kind: 'stroke',
      tool: t,
      layer: style.color,
      size: sizeValue(t, style.size),
      pressure: event.pointerType === 'pen' || eased,
      points: [[p[0], p[1], eased ? 0.5 : event.pressure || 0.5]],
    }
    liveRef.current = mark
    setLive(mark)
  }
  function onStagePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (selecting.current?.id === event.pointerId) {
      moveSelect(event)
      return
    }
    if (marking.current?.id !== event.pointerId) return
    // A Pencil reports far more often than the screen draws; take every
    // point it sent since the last frame.
    const events = event.nativeEvent.getCoalescedEvents?.() ?? []
    const all = events.length ? events : [event.nativeEvent]
    if (erasing.current) {
      for (const e of all) {
        const p = pagePoint(e)
        if (p) eraseTo(p)
      }
      return
    }
    const mark = liveRef.current
    if (!mark) return
    const added: MarkPoint[] = []
    let last = mark.points[mark.points.length - 1]
    for (const e of all) {
      const p = pagePoint(e)
      if (!p) continue
      if (mouseRaw.current) {
        mouseRaw.current = p
        last = easeMousePoint(last, p, mark.size, pageAspect)
        added.push(last)
      } else added.push([p[0], p[1], e.pressure || 0.5])
    }
    const next = { ...mark, points: [...mark.points, ...added] }
    liveRef.current = next
    setLive(next)
  }
  // The eraser removes every visible mark it touches, any color, text too,
  // whole marks only; a hidden layer's marks are never erased.
  function eraseTo(p: [number, number]) {
    const e = erasing.current
    if (!e) return
    const from = e.last
    e.last = p
    setEraserAt(p)
    const hit = e.before.filter(
      (m) =>
        !e.removed.has(m.id) &&
        !hiddenLayers.includes(m.layer) &&
        eraserTouches(m, from, p, eraserRadius, pageAspect, e.textBoxes.get(m.id)),
    )
    if (!hit.length) return
    const ids = new Set(hit.map((m) => m.id))
    for (const id of ids) e.removed.add(id)
    const key = e.key
    setMarksByPage((prev) => ({
      ...prev,
      [key]: (prev[key] ?? e.before).filter((m) => !ids.has(m.id)),
    }))
  }
  function finishMark(event: React.PointerEvent<HTMLDivElement>) {
    if (marking.current?.id !== event.pointerId) return false
    marking.current = null
    const e = erasing.current
    if (e) {
      erasing.current = null
      setEraserAt(null)
      const removed = removedSince(e.before, e.removed)
      if (removed.length) record({ key: e.key, added: [], removed })
      return true
    }
    let mark = liveRef.current
    liveRef.current = null
    setLive(null)
    // An eased stroke ends exactly where the pointer lifted.
    const raw = mouseRaw.current
    mouseRaw.current = null
    if (mark && raw) {
      const end = mark.points[mark.points.length - 1]
      if (end[0] !== raw[0] || end[1] !== raw[1])
        mark = { ...mark, points: [...mark.points, [raw[0], raw[1], end[2]]] }
    }
    // A stroke that never touched the page isn't kept.
    if (mark && strokeTouchesPage(mark)) {
      const key = pageKey
      // Trimmed, a stroke is cut at the frame's edge: no mark is made
      // where the trim hides it.
      const added: StrokeMark[] = trimView
        ? clipStroke(mark.points, trims[markPage] ?? FULL_PAGE).map((points, i) => ({
            ...mark,
            id: i ? `${mark.id}-${i}` : mark.id,
            points,
          }))
        : [mark]
      if (!added.length) return true
      setMarksByPage((prev) => ({ ...prev, [key]: [...(prev[key] ?? marksFor(key)), ...added] }))
      record({ key, added, removed: [] })
    }
    return true
  }
  function cancelMark() {
    marking.current = null
    mouseRaw.current = null
    liveRef.current = null
    setLive(null)
    const e = erasing.current
    if (e) {
      erasing.current = null
      setEraserAt(null)
      setMarksByPage((prev) => ({ ...prev, [e.key]: e.before }))
    }
  }

  // Select (the lasso; action bar A and look 2 of
  // https://claude.ai/artifact/JY84LH3NnTLwv3T7MKYcZh). A loop takes every
  // visible mark it touches (crosses or encloses); a tap takes the topmost
  // one under it, or clears; a drag that starts on the selection moves it,
  // kept on the page. A floating bar over the selection recolors,
  // duplicates or deletes it. Each is one undo step. The selection lives on
  // the marked page and goes with a page turn, another tool or leaving
  // Annotate.
  if (selection && (selection.key !== pageKey || tool !== 'select')) setSelection(null)
  const visibleMark = (m: Mark) => !hiddenLayers.includes(m.layer)
  const selectedIds =
    selection && selection.key === pageKey && tool === 'select'
      ? selection.ids.filter((id) => marksFor(pageKey).some((m) => m.id === id && visibleMark(m)))
      : []
  const selecting = useRef<{
    id: number
    start: [number, number]
    startClient: [number, number]
    // The selection's box when the press began on it (a drag), else null
    // (a loop or a tap).
    drag: PageBox | null
    loop: [number, number][]
    textBoxes: Map<string, PageBox>
    moved: boolean
  } | null>(null)
  function selectTool() {
    return mode === 'annotate' && !custom && activeId !== null && tool === 'select'
  }
  function clearSelection() {
    setSelection(null)
    setSelectColors(false)
    setSelectDrag(null)
  }
  // Pixels to page shares of its width.
  function pxToPage(px: number) {
    const w = pageBoxRef.current?.offsetWidth
    return w ? px / w : 0
  }
  function startSelect(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || selecting.current) return
    const p = pagePoint(event)
    if (!p) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setSelectColors(false)
    const textBoxes = drawnTextBoxes()
    const box = marksBounds(
      marksFor(pageKey).filter((m) => selectedIds.includes(m.id)),
      pageAspect,
      textBoxes,
    )
    const gx = pxToPage(SELECT_GRAB_PX)
    const gy = gx * pageAspect
    const onBox =
      !!box &&
      p[0] >= box.left - gx &&
      p[0] <= box.right + gx &&
      p[1] >= box.top - gy &&
      p[1] <= box.bottom + gy
    selecting.current = {
      id: event.pointerId,
      start: p,
      startClient: [event.clientX, event.clientY],
      drag: onBox ? box : null,
      loop: [p],
      textBoxes,
      moved: false,
    }
    if (!onBox) setLasso([p])
  }
  function moveSelect(event: React.PointerEvent<HTMLDivElement>) {
    const sel = selecting.current
    if (!sel) return
    if (
      !sel.moved &&
      Math.hypot(event.clientX - sel.startClient[0], event.clientY - sel.startClient[1]) > TAP_PX
    )
      sel.moved = true
    if (sel.drag) {
      const p = pagePoint(event)
      if (p && sel.moved)
        setSelectDrag(clampMove(sel.drag, p[0] - sel.start[0], p[1] - sel.start[1]))
      return
    }
    const events = event.nativeEvent.getCoalescedEvents?.() ?? []
    for (const e of events.length ? events : [event.nativeEvent]) {
      const p = pagePoint(e)
      if (p) sel.loop.push(p)
    }
    setLasso([...sel.loop])
  }
  function finishSelect(event: React.PointerEvent<HTMLDivElement>) {
    const sel = selecting.current
    if (sel?.id !== event.pointerId) return false
    selecting.current = null
    setLasso(null)
    setSelectDrag(null)
    const list = marksFor(pageKey)
    if (sel.drag && sel.moved) {
      const p = pagePoint(event)
      const [dx, dy] = p ? clampMove(sel.drag, p[0] - sel.start[0], p[1] - sel.start[1]) : [0, 0]
      if (dx || dy) {
        replaceSelection((m) => offsetMark(m, dx, dy), 'move')
        if (selection)
          setSelection({ ...selection, boxes: shiftBoxes(selection.boxes, selectedIds, dx, dy) })
      }
      return true
    }
    if (!sel.moved) {
      // A tap: the topmost visible mark under it, or nothing.
      const hit = markAt(
        list,
        sel.start,
        pxToPage(TAP_REACH_PX),
        pageAspect,
        sel.textBoxes,
        visibleMark,
      )
      setSelection(hit ? { key: pageKey, ids: [hit.id], boxes: sel.textBoxes } : null)
      return true
    }
    const ids = list
      .filter(
        (m) => visibleMark(m) && lassoTouches(m, sel.loop, pageAspect, sel.textBoxes.get(m.id)),
      )
      .map((m) => m.id)
    setSelection(ids.length ? { key: pageKey, ids, boxes: sel.textBoxes } : null)
    return true
  }
  function cancelSelect() {
    selecting.current = null
    setLasso(null)
    setSelectDrag(null)
  }
  // The selected marks, each with its place in the page's list.
  function selectedEntries() {
    return marksFor(pageKey)
      .map((mark, index) => ({ mark, index }))
      .filter((r) => selectedIds.includes(r.mark.id))
  }
  // Apply a change to this page and keep it for Undo.
  function applySelectChange(change: MarkChange) {
    const key = change.key
    setMarksByPage((prev) => ({
      ...prev,
      [key]: applyChange(prev[key] ?? marksFor(key), change, 'redo'),
    }))
    record(change)
  }
  // A move or a recolor: the marks keep their ids and go on top.
  function replaceSelection(f: (m: Mark) => Mark, what: string) {
    const removed = selectedEntries()
    if (!removed.length) return
    applySelectChange({ key: pageKey, added: removed.map((r) => f(r.mark)), removed, what })
  }
  // Recoloring to a hidden color shows that color again.
  function recolorSelection(layer: number) {
    setSelectColors(false)
    if (hiddenLayers.includes(layer)) {
      setHiddenLayers(hiddenLayers.filter((l) => l !== layer))
      flash(`${LAYER_COLORS[layer].name} unhidden`)
    }
    replaceSelection((m) => ({ ...m, layer }), 'color change')
  }
  function deleteSelection() {
    const removed = selectedEntries()
    if (!removed.length) return
    applySelectChange({ key: pageKey, added: [], removed, what: 'delete' })
    clearSelection()
  }
  // Copies land a little down and to the right (up or left at the page's
  // edge), and become the selection.
  function duplicateSelection() {
    setSelectColors(false)
    const picked = selectedEntries().map((r) => r.mark)
    const box = marksBounds(picked, pageAspect, drawnTextBoxes())
    if (!box) return
    const step = pxToPage(DUPLICATE_STEP_PX)
    let [dx, dy] = clampMove(box, step, step * pageAspect)
    if (!dx) dx = clampMove(box, -step, 0)[0]
    if (!dy) dy = clampMove(box, 0, -step * pageAspect)[1]
    const added = picked.map((m) => {
      markCount.current += 1
      return { ...offsetMark(m, dx, dy), id: `c${markCount.current}` }
    })
    applySelectChange({ key: pageKey, added, removed: [], what: 'duplicate' })
    const boxes = new Map(selection?.boxes)
    picked.forEach((m, i) => {
      const b = boxes.get(m.id)
      if (b) boxes.set(added[i].id, shiftBox(b, dx, dy))
    })
    setSelection({ key: pageKey, ids: added.map((m) => m.id), boxes })
  }

  // Text marks (Phase 17). One text field stays mounted while the Text tool
  // is picked, so a tap can move it into place and focus it inside the tap
  // itself: iPad Safari raises the keyboard only for a focus made in the
  // user's own gesture. Return starts a new line; a tap anywhere else, or
  // another tool, finishes the box; a box finished empty adds nothing (or,
  // when editing, removes the mark). Each finished box is one undo step.
  const textFieldRef = useRef<HTMLTextAreaElement>(null)
  const textWrapRef = useRef<HTMLDivElement>(null)
  function openTextBox(edit: TextEdit) {
    const wrap = textWrapRef.current
    const field = textFieldRef.current
    if (!wrap || !field) return
    Object.assign(wrap.style, textBoxStyle(edit), { visibility: 'visible' })
    wrap.dataset.value = edit.text
    field.value = edit.text
    // The page lifts itself clear of the keyboard; Safari mustn't scroll too.
    field.focus({ preventScroll: true })
    const end = edit.text.length
    field.setSelectionRange(end, end)
    // A touch's own click follows the tap into the field just opened and
    // would put the cursor where the finger was: for a moment, put it back
    // at the end. (A deliberate tap in the box later still moves it.)
    const keepEnd = () => field.setSelectionRange(end, end)
    field.addEventListener('click', keepEnd, { once: true })
    window.setTimeout(() => field.removeEventListener('click', keepEnd), 400)
    setTextEdit(edit)
  }
  function startTextBox(p: [number, number]) {
    const style = toolStyle.text
    const size = sizeValue('text', style.size)
    // The first line's middle sits on the tap: its baseline 3/8 of a line
    // below it (the line is 1.25 sizes, its baseline 1 size down).
    const em = (size / 100) * pageAspect
    if (hiddenLayers.includes(style.color)) {
      setHiddenLayers(hiddenLayers.filter((l) => l !== style.color))
      flash(`${LAYER_COLORS[style.color].name} unhidden`)
    }
    openTextBox({
      key: pageKey,
      x: Math.min(p[0], 0.9),
      // Its baseline stays on the page, however low the tap.
      y: Math.min(1, p[1] + em * (1 - TEXT_LINE_HEIGHT / 2)),
      layer: style.color,
      size,
      text: '',
      original: null,
    })
  }
  function editText(m: TextMark) {
    finishText()
    openTextBox({ ...m, key: pageKey, original: m })
  }
  // Put a finished box's change in place of the mark it edits (same id, same
  // depth), or add it.
  function placeText(key: string, original: TextMark | null, mark: TextMark | null) {
    const list = marksFor(key)
    const index = original ? list.findIndex((m) => m.id === original.id) : -1
    const removed = original && index >= 0 ? [{ mark: original, index }] : []
    setMarksByPage((prev) => {
      const next = [...(prev[key] ?? list)]
      if (index >= 0) {
        if (mark) next[index] = mark
        else next.splice(index, 1)
      } else if (mark) next.push(mark)
      return { ...prev, [key]: next }
    })
    if (removed.length || mark) record({ key, added: mark ? [mark] : [], removed })
  }
  function finishText() {
    const edit = textEdit
    if (!edit) return
    closeTextBox()
    const text = edit.text.replace(/\s+$/, '')
    const { key, original } = edit
    if (!text.trim()) {
      if (original) placeText(key, original, null)
      return
    }
    if (
      original &&
      text === original.text &&
      edit.layer === original.layer &&
      edit.size === original.size
    )
      return
    if (hiddenLayers.includes(edit.layer)) {
      setHiddenLayers(hiddenLayers.filter((l) => l !== edit.layer))
      flash(`${LAYER_COLORS[edit.layer].name} unhidden`)
    }
    if (!original) markCount.current += 1
    placeText(key, original, {
      id: original?.id ?? `t${markCount.current}`,
      kind: 'text',
      layer: edit.layer,
      x: edit.x,
      y: edit.y,
      size: edit.size,
      text,
      italic: original?.italic,
    })
  }
  // Closes the box without keeping what's in it (Undo while typing).
  function closeTextBox() {
    textFieldRef.current?.blur()
    setTextEdit(null)
    setLift(0)
  }
  // A text mark dragged with the Text tool: dx, dy as shares of the page.
  function moveText(m: TextMark, dx: number, dy: number) {
    const em = (m.size / 100) * pageAspect
    placeText(pageKey, m, {
      ...m,
      x: Math.max(0, Math.min(0.95, m.x + dx)),
      y: Math.max(em, Math.min(1, m.y + dy)),
    })
  }
  // Every drawn text mark's box on this page, as shares of the page.
  function drawnTextBoxes() {
    const boxes = new Map<string, PageBox>()
    const page = pageBoxRef.current
    const box = page?.getBoundingClientRect()
    if (!page || !box?.width) return boxes
    page.querySelectorAll<HTMLElement>('[data-text-mark]').forEach((el) => {
      const r = el.getBoundingClientRect()
      const rotation = rotationOf(markPage)
      if (rotation) {
        // On a rotated page: its middle there, and its own size.
        const [x, y] = pointOnRotated(box, rotation, r.left + r.width / 2, r.top + r.height / 2)
        const w = el.offsetWidth / box.width / 2
        const h = el.offsetHeight / box.height / 2
        boxes.set(el.dataset.textMark ?? '', {
          left: x - w,
          right: x + w,
          top: y - h,
          bottom: y + h,
        })
        return
      }
      boxes.set(el.dataset.textMark ?? '', {
        left: (r.left - box.left) / box.width,
        right: (r.right - box.left) / box.width,
        top: (r.top - box.top) / box.height,
        bottom: (r.bottom - box.top) / box.height,
      })
    })
    return boxes
  }
  // While a box is open, the page lifts just enough to keep it above the
  // keyboard (the visual viewport's bottom), never past its own top, and
  // settles back when it closes.
  useEffect(() => {
    if (!textEdit) return
    function measure() {
      const wrap = textWrapRef.current
      const page = pageBoxRef.current
      const stage = page?.parentElement
      if (!wrap || !page || !stage) return
      const applied = new DOMMatrixReadOnly(getComputedStyle(page).transform).m42
      const r = wrap.getBoundingClientRect()
      const top = r.top - applied
      const bottom = r.bottom - applied
      const vv = window.visualViewport
      const visibleBottom = fakeKeyboard
        ? window.innerHeight * 0.6
        : vv
          ? vv.offsetTop + vv.height
          : window.innerHeight
      const room = Math.max(0, top - stage.getBoundingClientRect().top - LIFT_GAP)
      setLift(Math.min(room, Math.max(0, bottom + LIFT_GAP - visibleBottom)))
    }
    const raf = requestAnimationFrame(measure)
    const vv = window.visualViewport
    vv?.addEventListener('resize', measure)
    vv?.addEventListener('scroll', measure)
    return () => {
      cancelAnimationFrame(raf)
      vv?.removeEventListener('resize', measure)
      vv?.removeEventListener('scroll', measure)
    }
  }, [textEdit, fakeKeyboard])
  // Undo and Redo (plan: marking, erasing and text edits, never hide/show;
  // the whole session's history). A change on another page — or another
  // piece in the queue — turns there first, then visibly applies.
  function record(change: MarkChange) {
    setHistory((h) => ({ done: [...h.done, change], undone: [] }))
  }
  const undoPending = useRef(false)
  function stepHistory(direction: 'undo' | 'redo') {
    // While typing, Undo drops what's in the box (an edited mark stays as
    // it was); Redo does nothing until the box closes.
    if (textEdit) {
      if (direction === 'undo') {
        closeTextBox()
        flash('Undo: typing')
      }
      return
    }
    if (mode !== 'annotate' || undoPending.current || marking.current) return
    const change = (direction === 'undo' ? history.done : history.undone).at(-1)
    if (!change) return
    clearSelection()
    // A pill names what's undone or redone, so a press always shows; one
    // elsewhere says where, since the view turns there first.
    const [changePiece, changePage] = change.key.split(':').map(Number)
    const onScreen = !custom && changePiece === activeId && shown.includes(changePage)
    const where = onScreen
      ? ''
      : changePiece === activeId && !custom
        ? `, page ${changePage}`
        : `, ${byId.get(changePiece)?.title ?? 'another piece'}`
    flash(`${direction === 'undo' ? 'Undo' : 'Redo'}: ${describeChange(change)}${where}`)
    const apply = () => {
      setMarksByPage((prev) => ({
        ...prev,
        [change.key]: applyChange(prev[change.key] ?? marksFor(change.key), change, direction),
      }))
      setHistory((h) =>
        direction === 'undo'
          ? { done: h.done.slice(0, -1), undone: [...h.undone, change] }
          : { done: [...h.done, change], undone: h.undone.slice(0, -1) },
      )
    }
    if (onScreen) {
      setFocusPage(changePage)
      apply()
      return
    }
    const [pid, pg] = change.key.split(':').map(Number)
    if (pid !== activeId || custom) goToPiece(pid, pg)
    else setPage(pg)
    // A page far away (or in another piece) may not be loaded yet: the
    // change waits for it to show (pageShown), then UNDO_TURN_MS, so it's
    // never applied to a page still loading. If it never shows, it applies
    // anyway after UNDO_WAIT_MS.
    undoPending.current = true
    awaitingPage.current = { key: change.key, apply }
    window.clearTimeout(undoTimer.current)
    undoTimer.current = window.setTimeout(() => finishPendingStep(), UNDO_WAIT_MS)
  }
  const awaitingPage = useRef<{ key: string; apply: () => void } | null>(null)
  function finishPendingStep() {
    const pending = awaitingPage.current
    awaitingPage.current = null
    undoPending.current = false
    pending?.apply()
  }
  // The page image for `key` has loaded.
  function pageShown(key: string) {
    if (awaitingPage.current?.key !== key) return
    window.clearTimeout(undoTimer.current)
    undoTimer.current = window.setTimeout(() => finishPendingStep(), UNDO_TURN_MS)
  }

  // Exit: the back arrow (picked from a side-by-side,
  // https://claude.ai/artifact/Q9qdB9FgMXvie3ceDJbuFZ) — the app's "go
  // back", which is where exiting takes you; ✕ elsewhere closes a window or
  // removes something (the queue's ✕ removes a piece). Two taps.
  // A fixed width (picked from a side-by-side,
  // https://claude.ai/artifact/AGotxhczR6JhLquY1YMJBB): the arrow and the
  // armed "Exit?" share one grid cell, so the face is always as wide as
  // "Exit?" and the toolbar never shifts when it's tapped.
  const closeButton = (
    <HitButton
      label={closeArmed ? 'Tap again to exit' : 'Exit'}
      onClick={pressClose}
      inset
      faceClassName={`px-3 font-medium ${closeArmed ? 'bg-danger-fill text-white' : FACE_HOVER}`}
    >
      <span className="grid place-items-center [&>*]:col-start-1 [&>*]:row-start-1">
        <span className={closeArmed ? 'invisible' : ''}>
          <IconArrowLeft size={22} />
        </span>
        <span className={closeArmed ? '' : 'invisible'}>Exit?</span>
      </span>
    </HitButton>
  )

  const ClockIcon = clockMode === 'stopwatch' ? IconStopwatch : IconClock
  const clockButton = (
    <div ref={clockRef} className="relative">
      <HitButton label="Clock" onClick={() => setMenu(menu === 'clock' ? null : 'clock')} inset>
        <span className={`flex items-center gap-1.5 ${clockOn ? 'px-2.5' : ''}`}>
          <ClockIcon size={20} />
          {clockOn && (
            <span className="font-medium">
              <ClockText text={readout} />
            </span>
          )}
        </span>
      </HitButton>
    </div>
  )

  // Centered under the clock and kept on screen at the edges. Portaled to
  // <body>, so it sits over the backdrop that closes it.
  const clockMenuStyle = useAnchoredPanel(clockAnchorRef, menu === 'clock', 'below-center', {
    gap: 6,
    panelWidth: 288,
  })
  // pb-2, not 3: the last row's 48pt hit area has 4px of invisible space
  // under its 40px face, so 8px of padding puts the face 12px from the
  // bottom — the same as the switcher track's 12px from the top.
  const clockMenu =
    menu === 'clock' &&
    clockMenuStyle &&
    createPortal(
      <div
        style={clockMenuStyle}
        className="z-50 w-72 rounded-xl border border-border bg-paper px-3 pt-3 pb-2 shadow-xl [--sv-hover:var(--color-paper-hover)]"
      >
        <div className="flex rounded-[13px] bg-paper-sunken px-1">
          {(['clock', 'stopwatch'] as const).map((m) => (
            <button
              key={m}
              type="button"
              data-hit
              onClick={() => setClockMode(m)}
              className={`${HIT} flex-1 group/b`}
            >
              <span
                className={`${FACE} w-full gap-2 ${
                  clockMode === m ? 'bg-paper-raised font-medium shadow-sm' : 'text-ink-soft'
                }`}
              >
                {m === 'clock' ? <IconClock size={18} /> : <IconStopwatch size={18} />}
                {m === 'clock' ? 'Clock' : 'Stopwatch'}
              </span>
            </button>
          ))}
        </div>
        <div className="py-3 text-center text-[34px] leading-tight font-medium">
          <ClockText text={readout} />
        </div>
        {clockMode === 'stopwatch' && (
          <div className="flex">
            <button
              type="button"
              data-hit
              className={`${HIT} flex-1 group/b`}
              onClick={() => {
                if (swStart !== null) {
                  setSwAcc(swAcc + Date.now() - swStart)
                  setSwStart(null)
                } else setSwStart(Date.now())
              }}
            >
              <span className={`${FACE} ${FACE_HOVER} w-full justify-start px-3 gap-2.5`}>
                {swStart !== null ? <IconPlayerPause size={20} /> : <IconPlayerPlay size={20} />}
                {swStart !== null ? 'Pause' : swAcc ? 'Resume' : 'Start'}
              </span>
            </button>
            <button
              type="button"
              data-hit
              className={`${HIT} flex-1 group/b`}
              onClick={() => {
                setSwAcc(0)
                setSwStart(swStart !== null ? Date.now() : null)
              }}
            >
              <span className={`${FACE} ${FACE_HOVER} w-full justify-start px-3 gap-2.5`}>
                <IconRefresh size={20} />
                Reset
              </span>
            </button>
          </div>
        )}
        {/* Clock mode only: the stopwatch always shows seconds. */}
        {clockMode === 'clock' && (
          <>
            {/* The Sheet Viewer's switch row (design D): label first,
                lined up with the icon rows' text (12px padding + 20px icon
                + 10px gap), the 44×26 switch at the right edge; the whole
                48pt row flips it. */}
            <div
              data-hit
              className={`${HIT} w-full`}
              onClick={(event) => {
                if (event.target === event.currentTarget) setShowSeconds(!showSeconds)
              }}
            >
              <Toggle
                row
                checked={showSeconds}
                onChange={setShowSeconds}
                label="Show seconds"
                className="h-10 w-full rounded-[10px] pr-3 pl-[42px] hover:bg-(--sv-hover)"
              />
            </div>
          </>
        )}
        <button
          type="button"
          data-hit
          className={`${HIT} w-full group/b`}
          onClick={() => setClockOn(!clockOn)}
        >
          <span className={`${FACE} ${FACE_HOVER} w-full justify-start px-3 gap-2.5`}>
            {clockMode === 'stopwatch' ? <IconStopwatch size={20} /> : <IconClock size={20} />}
            {clockOn ? 'Hide' : 'Show'} {clockMode === 'stopwatch' ? 'stopwatch' : 'clock'}
          </span>
        </button>
      </div>,
      document.body,
    )

  // The toolbar's right-hand group, in one order at every width: Clock,
  // Practice Notes, Metronome, Theory reference, Display, then ⋯ (only when
  // something is in it) and Annotate. (Info opens from the title.) As the
  // window narrows, Annotate drops its label first; then the tools move into
  // ⋯ from the right end (Display first, Practice Notes last), keeping their
  // order there.
  // The clock stays. Sized from the clock's measured width, so its seconds
  // or a stopwatch never push the group into the centered page cyclers;
  // when even the clock, ⋯ and Annotate can't fit, the toolbar takes the
  // phones' two rows (tier). On phones Practice Notes stays in the first row
  // and the rest are in ⋯.
  const half = (width - 8 - CYCLERS_WIDTH) / 2
  // Beat or Tempo widens the metronome button (it's the
  // second tool).
  const metroExtra =
    metroText === null ? 0 : metroShow === 'beat' ? METRONOME_BEAT_EXTRA : METRONOME_TEMPO_EXTRA
  const fits = (tools: number, label: boolean) =>
    clockWidth +
      SEPARATOR_WIDTH +
      48 * tools +
      (tools >= 2 ? metroExtra : 0) +
      (tools < TOOL_COUNT ? 48 : 0) +
      (label ? ANNOTATE_LABELED_WIDTH : 48) <=
    half
  const annotateLabel = tier !== 'phone' && fits(TOOL_COUNT, true)
  const inlineTools = tier === 'phone' ? 0 : ([4, 3, 2, 1].find((n) => fits(n, false)) ?? 0)
  const notesInline = tier === 'phone' || inlineTools >= 1
  const metronomeInline = inlineTools >= 2
  const theoryInline = inlineTools >= 3
  const photoInline = inlineTools >= 4
  const moreNeeded = !(notesInline && metronomeInline && theoryInline && photoInline)
  const metronomeButton = (
    <div ref={metronomeAnchorRef} className="relative">
      <HitButton
        label={metroPlaying ? `Metronome, playing at ${metro.bpm} BPM` : 'Metronome'}
        onClick={() => showMetronomePanel(menu !== 'metronome')}
        inset={metroText !== null}
        faceClassName={`${menu === 'metronome' ? 'bg-accent-soft text-accent' : FACE_HOVER} ${metroText !== null ? 'px-2' : ''}`}
      >
        {/* While it plays, the arm swings side to side on each beat; the
            body never moves (MetronomeIcon). Not with Reduce Motion. */}
        <MetronomeIcon size={22} swung={metroPlaying && swing && !reducedMotion} />
        {/* "Beat" counts the beats beside the icon, "Tempo" shows the BPM
            (designs D and B of the artifact), each in a slot of fixed width
            so the button keeps one width as it plays. */}
        {metroText !== null && (
          <span
            className={`time-figures text-[15px] font-medium ${metroShow === 'beat' ? 'w-[2ch] text-left' : 'w-[3ch] text-left'}`}
          >
            {metroText}
          </span>
        )}
      </HitButton>
    </div>
  )
  const theoryButton = (
    <SoonButton label="Theory reference" message="Theory reference: coming soon">
      <IconClef size={22} />
    </SoonButton>
  )
  const photoButton = (
    <div ref={photoAnchorRef} className="relative">
      <HitButton
        label="Display"
        onClick={() => openDisplay(menu !== 'photo')}
        faceClassName={menu === 'photo' || photoChanged ? 'bg-accent-soft text-accent' : ''}
      >
        <IconAdjustmentsHorizontal size={22} />
      </HitButton>
    </div>
  )

  // The Sheet Viewer's switch row (design D) for a panel whose other rows
  // have icons: the label lined up with their text.
  function switchRow(
    label: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    disabled?: boolean,
    // Lined up with the text of icon rows, or flush with the panel's own
    // text where no row above has an icon.
    indent = true,
  ) {
    return (
      <div
        data-hit
        className={`${HIT} w-full`}
        onClick={(event) => {
          if (!disabled && event.target === event.currentTarget) onChange(!checked)
        }}
      >
        <Toggle
          row
          checked={checked}
          onChange={onChange}
          label={label}
          disabled={disabled}
          className={`h-10 w-full rounded-[10px] pr-3 hover:bg-(--sv-hover) ${indent ? 'pl-[42px]' : 'pl-3'}`}
        />
      </div>
    )
  }
  // A Piece Preparation step: its number in a circle (a tick once done) on
  // the line joining the steps, its name, and its status. Without onClick
  // it isn't built yet, and greys.
  function prepStep(
    n: number,
    label: string,
    done: boolean,
    {
      hint,
      trailing,
      onClick,
      start,
      last,
    }: { hint: string; trailing: string; onClick?: () => void; start?: boolean; last?: boolean },
  ) {
    return (
      <button
        type="button"
        data-hit
        onClick={onClick}
        aria-disabled={!onClick || undefined}
        className={`group/b relative block w-full py-1 text-left ${onClick ? 'cursor-pointer' : 'cursor-default'}`}
      >
        {/* The line joining this step's circle to the next one's. */}
        {!last && (
          <span
            aria-hidden="true"
            className="absolute top-[34px] -bottom-3 left-[22.25px] w-[1.5px] bg-border"
          />
        )}
        <span
          className={`flex w-full items-start gap-3 rounded-[10px] py-2 pr-2 pl-3 ${onClick ? FACE_HOVER : 'text-ink-fainter'}`}
        >
          <span
            className={`relative flex size-[22px] shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
              done
                ? 'bg-accent-fill text-white'
                : `border-[1.5px] bg-paper ${onClick ? 'border-ink-faint text-ink-soft' : 'border-ink-fainter'}`
            }`}
          >
            {done ? <IconCheck size={14} stroke={2.5} /> : n}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-baseline gap-1.5">
              <span className="whitespace-nowrap">{label}</span>
              <span
                className={`ml-auto min-w-0 truncate text-xs ${start ? 'font-medium text-accent' : onClick ? 'text-ink-faint' : ''}`}
              >
                {trailing}
              </span>
            </span>
            <span className={`text-xs leading-snug ${onClick ? 'text-ink-muted' : ''}`}>
              {hint}
            </span>
          </span>
        </span>
      </button>
    )
  }
  function stepperRow(
    label: string,
    Icon: typeof IconSun,
    value: number,
    onChange: (v: number) => void,
  ) {
    return (
      <div className="flex h-12 items-center">
        <span className="flex min-w-0 flex-1 items-center gap-2.5 pl-3">
          <Icon size={20} className="shrink-0" />
          <span className="truncate">{label}</span>
        </span>
        <HitButton
          label={`Less ${label.toLowerCase()}`}
          onClick={() => onChange(value - PHOTO_STEP)}
          disabled={value <= PHOTO_MIN}
        >
          <IconMinus size={20} />
        </HitButton>
        <span className="time-figures w-12 text-center font-medium">{value}%</span>
        <HitButton
          label={`More ${label.toLowerCase()}`}
          onClick={() => onChange(value + PHOTO_STEP)}
          disabled={value >= PHOTO_MAX}
        >
          <IconPlus size={20} />
        </HitButton>
      </div>
    )
  }
  // Under the photo button; under ⋯ on a tablet; on a phone, centered under
  // the whole two-row toolbar so it never covers the page cyclers.
  // Links and Page 1 alone apply to the shown pages: page 1 is the first
  // shown one, and a link on a skipped page does nothing.
  const firstLinked = photo.links.includes(pageRange.first)
  const shownLinks = photo.links.filter((l) => l >= pageRange.first && l < pageRange.last)
  const linkSummary =
    [
      photo.firstAlone && !firstLinked ? 'page 1 alone' : '',
      shownLinks.length ? counted(shownLinks.length, 'link') : '',
    ]
      .filter(Boolean)
      .join(', ') || 'None'
  // Display's page layout (design A of
  // https://claude.ai/artifact/J9T8zCieMcc82cRqRJXKFD), over the filters.
  // Turn and Keep pages together grey out, with the reason, while nothing
  // would turn.
  const displayLayout = (
    <>
      <LayoutPictures
        value={photo.pages === 'one' ? 'one' : photo.turn}
        onChange={(kind) =>
          kind === 'one' ? setPhoto({ pages: 'one' }) : setPhoto({ pages: 'auto', turn: kind })
        }
        screenIdle={!!screenIdle}
      />
      <div
        className={layoutIdle ? 'pointer-events-none opacity-45' : ''}
        aria-disabled={!!layoutIdle}
      >
        <MenuRow
          icon={<IconLink size={20} />}
          label="Keep pages together"
          trailing={linkSummary}
          onClick={() => setDisplaySub(true)}
        />
      </div>
      {layoutIdle && <p className="px-3 pb-1 text-xs text-ink-muted italic">{layoutIdle}</p>}
      <div className="-mx-3 my-1 border-t border-border" />
      {/* Piece Preparation (S2): the chain as numbered steps, a done step
          ticked; tapping one (re)does it. The steps are edit only in the
          real viewer; Show original pages is everyone's own. */}
      {!custom && (
        <>
          <div className="flex items-center pl-3">
            <h3 className="flex-1 text-xs font-semibold tracking-[0.08em] text-ink-faint uppercase">
              Piece Preparation
            </h3>
            <button
              type="button"
              data-hit
              disabled={!prepared}
              onClick={pressReset}
              className={`${HIT} group/b disabled:opacity-45`}
            >
              <span
                className={`${FACE} ${FACE_HOVER} px-3 text-sm font-medium ${resetArmed ? 'text-danger' : 'text-ink-soft'}`}
              >
                {resetArmed ? 'Reset?' : 'Reset'}
              </span>
            </button>
          </div>
          <div>
            {prepStep(1, 'Manage pages', skippedCount > 0, {
              hint: 'Skip covers, title pages and catalogues.',
              trailing: `Optional • ${skippedCount ? `${skippedCount} skipped` : 'none skipped'}`,
              onClick: () => {
                openDisplay(false)
                setManagePagesOpen(true)
              },
            })}
            {prepStep(2, 'Trim margins', prepared, {
              hint: 'Crop the blank margins around the music.',
              trailing: prepared ? `${trimmedCount} of ${shownCount} pages` : 'Start',
              start: !prepared,
              onClick: enterTrim,
            })}
            {prepStep(3, 'Even out pages', prepared && evenDone, {
              hint: 'Straighten pages and match their note sizes.',
              trailing: !prepared
                ? 'After trimming'
                : evenDone
                  ? evenOutStatus(evenCounts)
                  : 'Start',
              start: prepared && !evenDone,
              onClick: prepared ? enterEvenOut : undefined,
            })}
            {prepStep(4, 'Slice & reflow', false, {
              hint: 'Cut systems apart to fill the screen.',
              trailing: 'Coming soon',
              last: true,
            })}
          </div>
          {skippedCount > 0 &&
            switchRow('Show skipped pages', showSkipped, (on) =>
              setShowSkippedFor(on ? activeId : null),
            )}
          {switchRow(
            'Show original pages',
            !prepared || showOriginal,
            (on) => activeId !== null && setOriginalByPiece({ ...originalByPiece, [activeId]: on }),
            !prepared,
          )}
          <div className="-mx-3 my-1 border-t border-border" />
        </>
      )}
    </>
  )
  // Keep pages together (editor A1 of the same artifact): every page in
  // rows of three, each followed by its link to the next; tapping a link
  // keeps that pair in one spread. Applies when turning by spread.
  const pairsPerScreen = Math.max(2, perScreen)
  const preview = groupSpreads(
    pageRange.last,
    pairsPerScreen,
    photo.firstAlone,
    new Set(photo.links),
    pageRange.first,
  )
  const keepTogether = activeId !== null && (
    <>
      {switchRow(
        'Page 1 alone',
        photo.firstAlone && !firstLinked,
        (firstAlone) => setPhoto({ firstAlone }),
        firstLinked,
        false,
      )}
      {firstLinked && (
        <p className="-mt-1 px-3 pb-1 text-xs text-ink-muted">
          Pages 1 and 2 are linked, so they always show together.
        </p>
      )}
      {/* Padded one link's width on the left too, which centers the pages
          themselves. */}
      <div className="grid grid-cols-[repeat(3,auto)] justify-center gap-y-2.5 py-2 pl-[34px]">
        {Array.from({ length: shownCount }, (_, i) => pageRange.first + i).map((n) => {
          const linked = photo.links.includes(n)
          return (
            <span key={n} className="flex items-center">
              <span className="relative block h-[61px] w-[46px] overflow-hidden rounded-[3px] bg-white ring-1 ring-border">
                <img
                  src={getPieceThumbnailUrl(activeId, n)}
                  alt=""
                  draggable={false}
                  className="score-page block h-full w-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-white/85 text-center text-[11px] font-medium text-scrim time-figures">
                  {viewerNumber(n)}
                </span>
              </span>
              {n < pageRange.last ? (
                <button
                  type="button"
                  aria-pressed={linked}
                  aria-label={`Keep pages ${viewerNumber(n)} and ${viewerNumber(n) + 1} together`}
                  onClick={() =>
                    setPhoto({
                      links: linked
                        ? photo.links.filter((l) => l !== n)
                        : [...photo.links, n].sort((a, b) => a - b),
                    })
                  }
                  className="group/b relative flex h-12 w-[34px] cursor-pointer items-center justify-center"
                >
                  {/* Its tap area reaches over the pages beside it, which
                      aren't controls. */}
                  <span
                    data-hit
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 size-12 -translate-x-1/2"
                  />
                  <span
                    className={`flex size-7 items-center justify-center rounded-full ${
                      linked
                        ? 'bg-accent-fill text-white'
                        : 'border-[1.5px] border-dashed border-ink-fainter text-ink-fainter group-hover/b:border-accent group-hover/b:text-accent'
                    }`}
                  >
                    <IconLink size={16} />
                  </span>
                </button>
              ) : (
                <span className="w-[34px]" />
              )}
            </span>
          )
        })}
      </div>
      <p className="px-3 pt-1.5 pb-2 text-sm text-ink-soft">
        Spreads:{' '}
        {preview.map((g, i) => (
          <Fragment key={g[0]}>
            {i > 0 && ' \u2022 '}
            <span className="font-medium text-ink time-figures">
              {g.length > 1
                ? `${viewerNumber(g[0])}\u2013${viewerNumber(g.at(-1)!)}`
                : viewerNumber(g[0])}
            </span>
          </Fragment>
        ))}
      </p>
      {sliding && (
        <p className="px-3 pb-2 text-xs text-ink-muted italic">
          Sliding ignores these; they apply when turning by spread.
        </p>
      )}
    </>
  )
  const photoStyle = useAnchoredPanel(
    photoInline ? photoAnchorRef : tier === 'phone' ? phoneRow2Ref : moreAnchorRef,
    menu === 'photo',
    'below-center',
    { gap: 6, panelWidth: PHOTO_WIDTH },
  )
  const photoPanel =
    menu === 'photo' &&
    photoStyle &&
    createPortal(
      <div
        style={{ ...photoStyle, width: PHOTO_WIDTH }}
        className="z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-paper shadow-xl [--sv-hover:var(--color-paper-hover)]"
      >
        {/* Named, with a close button, like the other panels; on its Keep
            pages together page, a back arrow before that page's name. */}
        <div className="flex shrink-0 items-center border-b border-border pr-4">
          {displaySub ? (
            <>
              <span className="pl-2">
                <HitButton label="Back to Display" onClick={() => setDisplaySub(false)}>
                  <IconArrowLeft size={20} />
                </HitButton>
              </span>
              <h2 className="flex-1 font-display text-base font-medium">Keep pages together</h2>
            </>
          ) : (
            <h2 className="flex-1 pl-5 font-display text-base font-medium">Display</h2>
          )}
          <HitButton label="Close Display" onClick={() => openDisplay(false)}>
            <IconX size={20} />
          </HitButton>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pt-2 pb-2">
          {displaySub ? keepTogether : displayLayout}
          {!displaySub && (
            <>
              {/* Photo Filters, headed like Piece Preparation, its Reset
                  beside the heading. */}
              <div className="flex min-h-12 items-center pl-3">
                <h3 className="flex-1 text-xs font-semibold tracking-[0.08em] text-ink-faint uppercase">
                  Photo Filters
                </h3>
                <button
                  type="button"
                  data-hit
                  disabled={!photoChanged}
                  onClick={() =>
                    setPhoto({ brightness: 100, contrast: 100, grayscale: false, invert: false })
                  }
                  className={`${HIT} group/b disabled:opacity-45`}
                >
                  <span className={`${FACE} ${FACE_HOVER} px-3 text-sm font-medium text-ink-soft`}>
                    Reset
                  </span>
                </button>
              </div>
              {stepperRow('Brightness', IconSun, photo.brightness, (v) =>
                setPhoto({ brightness: v }),
              )}
              {stepperRow('Contrast', IconContrast, photo.contrast, (v) =>
                setPhoto({ contrast: v }),
              )}
              {switchRow('Grayscale', photo.grayscale, (v) => setPhoto({ grayscale: v }))}
              {switchRow(
                'Invert',
                invertHidden ? true : photo.invert,
                (v) => setPhoto({ invert: v }),
                invertHidden,
              )}
              {invertHidden && (
                <p className="-mt-1 pr-3 pb-1 pl-[42px] text-xs text-ink-muted">
                  Dark Mode Scores already inverts the pages.
                </p>
              )}
              {/* Phase 5 (option A): the edge margin lives here, not on its own
            toolbar button. */}
              {switchRow('Edge margin', margin, (v) => setPhoto({ margin: v }), trimView)}
              {trimView && (
                <p className="-mt-1 pr-3 pb-1 pl-[42px] text-xs text-ink-muted">
                  On while the pages are trimmed.
                </p>
              )}
            </>
          )}
        </div>
      </div>,
      document.body,
    )

  const sc = piece
  const credit = sc
    ? [
        ...sc.composer.values.map((p) => p.name),
        ...sc.arranger.values.map((p) => `arr. ${p.name}`),
      ].join(', ')
    : ''

  // A dot on Practice Notes whenever the piece has notes and the panel is
  // closed (Phase 3's dot, moved here from Info with the notes).
  const notesDot = (
    <span
      className={`pointer-events-none absolute top-[11px] right-[11px] size-[9px] rounded-full bg-accent-fill ring-2 ${mode === 'annotate' ? 'ring-accent-soft' : 'ring-paper'}`}
    />
  )
  // Info opens from the title (the piece's name and credit), which hugs its
  // text with a hover fill like a toolbar button's and cuts off with an
  // ellipsis when room runs short. A custom entry has no Info, so its name
  // is plain text.
  const infoOpenFace = infoOpen ? 'bg-accent-soft text-accent' : ''
  const titleText = (
    <>
      <span className={`truncate font-display font-medium ${custom ? 'italic' : ''}`}>
        {custom ? custom.name : (sc?.title ?? 'Loading…')}
      </span>
      {(custom ? custom.role : credit) && (
        <span className={`truncate text-xs ${infoOpen ? 'text-accent' : 'text-ink-soft'}`}>
          {custom ? custom.role : credit}
        </span>
      )}
    </>
  )
  const titleBlock = (
    <div className="flex min-w-0 flex-1 items-center">
      {custom || !sc ? (
        <div className="flex min-w-0 flex-col px-2">{titleText}</div>
      ) : (
        <div ref={infoAnchorRef} className="relative flex min-w-0">
          <button
            type="button"
            data-hit
            aria-label={`Info: ${sc.title}`}
            aria-expanded={infoOpen}
            onClick={() => openInfo(!infoOpen)}
            className="group/b flex h-12 min-w-0 cursor-pointer items-center text-left"
          >
            <span
              className={`flex min-w-0 flex-col rounded-[10px] px-2 py-0.5 ${infoOpenFace || FACE_HOVER}`}
            >
              {titleText}
            </span>
          </button>
        </div>
      )}
    </div>
  )
  // Practice Notes: your practice status and notes, split off from Info
  // (which keeps the piece's own details) — a panel of its own under the
  // note icon, opened and shown the same way as Info.
  const notesButton = (
    <div ref={notesAnchorRef} className="relative">
      <HitButton
        label="Practice Notes"
        onClick={() => openNotes(!notesOpen)}
        faceClassName={
          notesOpen
            ? mode === 'annotate'
              ? 'bg-accent-fill text-white'
              : 'bg-accent-soft text-accent'
            : ''
        }
      >
        <IconNote size={22} />
      </HitButton>
      {notes && !notesOpen && notesDot}
    </div>
  )

  function openInfo(open: boolean) {
    setMenu(open ? 'info' : null)
    setSheetFull(false)
  }
  function openNotes(open: boolean) {
    setMenu(open ? 'notes' : null)
    setSheetFull(false)
  }
  function startEdit() {
    setDraft(notes)
    setEditing(true)
  }
  function saveEdit() {
    if (activeId === null) return
    setNotesOverride({ ...notesOverride, [activeId]: draft.trim() })
    setEditing(false)
    flash('Notes saved (mockup: nothing is written)')
  }
  function setBar(visible: boolean) {
    if (activeId === null) return
    setBarShown({ ...barShown, [activeId]: visible })
  }
  const sectionLabel = 'text-xs font-semibold tracking-wider text-ink-muted uppercase'
  const details: [string, string][] = piece
    ? (
        [
          ['Opus', piece.workOpusNumber.value],
          [
            'Book',
            piece.sourceBookTitle
              ? `${piece.sourceBookTitle}${piece.sourcePageStart ? (piece.sourcePageEnd && piece.sourcePageEnd !== piece.sourcePageStart ? ` (pp. ${piece.sourcePageStart}–${piece.sourcePageEnd})` : ` (p. ${piece.sourcePageStart})`) : ''}`
              : '',
          ],
          ['Duration', piece.duration ? formatDuration(piece.duration) : ''],
        ] as [string, string][]
      ).filter(([, v]) => v)
    : []

  // Info: the piece's own details (option F of
  // https://claude.ai/artifact/1my7Fq6HxJsynRmTp7w68n). Your status and notes
  // are in Practice Notes.
  const infoBody = (
    <div className="flex flex-col gap-5 px-5 pt-4 pb-5">
      {piece && (
        <section className="flex flex-col gap-2">
          {/* The favorite heart beside the title, as on Piece Details: an
              outline when off, filled green when on. Its 48pt tap area
              hangs past the title's first line, like the notes' pencil;
              the real viewer leaves it out without the edit permission. */}
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg leading-snug font-medium">{piece.title}</p>
              {credit && <p className="text-sm text-ink-soft">{credit}</p>}
            </div>
            {activeId !== null && (
              <div className="-my-2 -mr-1 shrink-0">
                <HitButton
                  label={favorite ? 'Remove from Favorites' : 'Add to Favorites'}
                  onClick={() => {
                    setFavoriteOverride({ ...favoriteOverride, [activeId]: !favorite })
                    flash(
                      favorite
                        ? 'Removed from Favorites (mockup: nothing is written)'
                        : 'Added to Favorites (mockup: nothing is written)',
                    )
                  }}
                >
                  {favorite ? (
                    <IconHeartFilled size={20} className="text-accent" />
                  ) : (
                    <IconHeart size={20} />
                  )}
                </HitButton>
              </div>
            )}
          </div>
          {details.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              {details.map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-ink-muted">{label}</dt>
                  <dd>{value}</dd>
                </Fragment>
              ))}
            </dl>
          )}
          {/* The piece's description (book-inheritable), after its details,
              at most three lines until More (option F of
              https://claude.ai/artifact/1my7Fq6HxJsynRmTp7w68n, A's style in
              E's place). Markdown and :shortcodes:, as everywhere. */}
          {piece.description.value && (
            <div className="flex flex-col">
              {piece.description.inherited && (
                <span className="text-xs text-ink-muted">From the book</span>
              )}
              <div
                ref={setDescEl}
                className={`text-sm leading-relaxed select-text ${descOpen ? '' : 'line-clamp-3'}`}
              >
                <MarkdownText>{piece.description.value}</MarkdownText>
              </div>
              {(descClipped || descOpen) && (
                <button
                  type="button"
                  data-hit
                  onClick={() => setDescOpen(!descOpen)}
                  className={`${HIT} -mt-2 justify-start! self-start text-sm font-medium text-accent hover:underline`}
                >
                  {descOpen ? 'Less' : 'More'}
                </button>
              )}
            </div>
          )}
          {/* Leaves the viewer for the piece's own page, with everything
              the details above leave out (option C of
              https://claude.ai/artifact/3bwSWq4TLtSrpPAWksqmmS). The real
              viewer saves anything waiting first; here it just goes. */}
          <button
            type="button"
            data-hit
            onClick={() => navigate(`/pieces/${piece.id}`)}
            className={`${HIT} group/b -my-2 gap-1 self-start text-sm font-medium text-accent`}
          >
            <span className="underline-offset-[3px] group-hover/b:underline">
              Exit to details page
            </span>
            <IconArrowRight size={16} />
          </button>
        </section>
      )}
    </div>
  )
  // Practice Notes: your practice status first, then your notes.
  const notesBody = (
    <div className="flex flex-col gap-5 px-5 pt-3 pb-5">
      {/* Phase 7: the real PracticeStatusStrip's design at 48pt — your own
          statuses in practice order (a status with no icon shows its
          initial), raised tiles whose border turns green on hover, the
          current one filled; the label line names the hovered or focused
          status, else the current one. Tap a status to set it, the current
          one again to clear it. */}
      <section className="flex flex-col gap-1" onMouseLeave={() => setHoveredStatus(null)}>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className={sectionLabel}>Practice status</h3>
          <span className="truncate text-sm font-medium">{hoveredStatus ?? status ?? 'None'}</span>
        </div>
        <div className="-mb-1 -ml-1 flex flex-wrap" role="radiogroup" aria-label="Practice status">
          {sortPracticeStatuses(practiceStatuses).map((item) => {
            const isCurrent = status === item.name
            return (
              <button
                key={item.id}
                type="button"
                data-hit
                role="radio"
                aria-checked={isCurrent}
                aria-label={isCurrent ? `${item.name} (tap to clear)` : item.name}
                onMouseEnter={() => setHoveredStatus(item.name)}
                onFocus={() => setHoveredStatus(item.name)}
                onBlur={() => setHoveredStatus(null)}
                onClick={() => {
                  if (activeId === null) return
                  setStatusOverride({ ...statusOverride, [activeId]: isCurrent ? null : item.name })
                }}
                className={`${HIT} group/b`}
              >
                <span
                  className={`${FACE} border text-sm font-medium ${
                    isCurrent
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-paper-raised text-ink-soft group-hover/b:border-accent group-hover/b:text-ink'
                  }`}
                >
                  {item.iconKey ? (
                    <PracticeStatusKeyIcon iconKey={item.iconKey} size={20} />
                  ) : (
                    item.name.slice(0, 1).toUpperCase()
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </section>
      <section className="flex flex-col gap-2">
        {/* Only as tall as the pencil's face (32px): its 48pt tap area
            hangs 8px over above and below, and 4px past the right edge, so
            the label sits as close to the notes as the other sections'
            labels do and the pencil's face lines up with the content edge.
            The icon stays centered in its tap area. */}
        <div className="flex min-h-8 items-center">
          <h3 className={sectionLabel}>Your notes</h3>
          <span className="flex-1" />
          {notes && !editing && activeId !== null && (
            <div className="-my-2 -mr-1">
              <HitButton label="Edit your notes" onClick={startEdit}>
                <IconPencil size={20} />
              </HitButton>
            </div>
          )}
        </div>
        {editing ? (
          <>
            {/* The Markdown hint sits in the box's bottom corner, in its own
                strip under the text (MarkdownHint), so text never runs
                beneath it. The box keeps its accent edge and no focus ring. */}
            <MarkdownHint
              boxClassName="rounded-xl border border-accent bg-paper-raised focus-within:outline-none"
              hintClassName="px-4 pb-2.5"
            >
              <textarea
                autoFocus
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                aria-label="Your notes"
                className="block min-h-40 w-full resize-y bg-transparent px-4 pt-3 pb-1 text-base leading-relaxed text-ink outline-none select-text focus-visible:outline-none"
              />
            </MarkdownHint>
            {/* The buttons sit 4px inside their tap areas, so their faces keep
                8px apart; the row reaches 4px past the box so Done still
                lines up with its edge. */}
            <div className="-mr-1 flex items-center justify-end">
              <HitButton
                label="Cancel"
                inset
                onClick={() => setEditing(false)}
                faceClassName="border border-border bg-paper-raised px-3 font-medium hover:border-accent"
              >
                Cancel
              </HitButton>
              <HitButton
                label="Done"
                inset
                onClick={saveEdit}
                faceClassName="bg-accent-fill px-3 font-medium text-white group-hover/b:bg-accent-fill/90"
              >
                <IconCheck size={18} />
                Done
              </HitButton>
            </div>
          </>
        ) : notes ? (
          <>
            {/* Tap the notes to edit them, as well as the pencil. A tap on
                a link in them follows the link, and selecting text doesn't
                start editing. */}
            <div
              role="button"
              tabIndex={0}
              aria-label="Edit your notes"
              onClick={(event) => {
                if ((event.target as Element).closest('a')) return
                if (window.getSelection()?.toString()) return
                startEdit()
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  startEdit()
                }
              }}
              className="cursor-text rounded-xl border border-accent/40 bg-paper-raised px-4 py-3 text-base leading-relaxed select-text hover:border-accent"
            >
              <MarkdownText>{notes}</MarkdownText>
            </div>
            {notesAreExample && (
              <p className="text-xs text-ink-faint italic">
                Example notes: this piece has none of its own.
              </p>
            )}
            {/* On its own row under the notes (Phase 4 review), in the
                switch-row style: the label lined up with the notes' text
                (the card's 1px border + 16px padding), the switch at the
                card's right edge. */}
            {activeId !== null && (
              <div
                data-hit
                className={`${HIT} -mx-2 -mt-1 -mb-2`}
                onClick={(event) => {
                  if (event.target === event.currentTarget) setBar(!barOn)
                }}
              >
                <Toggle
                  row
                  checked={barOn}
                  onChange={setBar}
                  label="Show practice notes as banner"
                  className="h-10 w-full rounded-[10px] pr-2 pl-[25px] hover:bg-(--sv-hover)"
                />
              </div>
            )}
          </>
        ) : (
          <>
            <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-ink-muted italic">
              {EMPTY_NOTES}
            </p>
            <div className="-ml-1">
              <HitButton
                label="Add notes"
                onClick={startEdit}
                faceClassName="border border-border bg-paper-raised px-3 font-medium hover:border-accent"
              >
                <IconPlus size={18} />
                Add notes
              </HitButton>
            </div>
          </>
        )}
      </section>
    </div>
  )

  // Phase 3: a card hanging from the title on tablets and desktop, a bottom sheet
  // on phones. Portaled, over the backdrop — so a tap on the score closes
  // Info first rather than turning the page.
  const infoStyle = useAnchoredPanel(infoAnchorRef, infoOpen && tier !== 'phone', 'below', {
    gap: 6,
    panelWidth: INFO_WIDTH,
  })
  const notesStyle = useAnchoredPanel(
    notesInline ? notesAnchorRef : moreAnchorRef,
    notesOpen && tier !== 'phone',
    'below-center',
    {
      gap: 6,
      panelWidth: INFO_WIDTH,
    },
  )
  type PanelKind = 'info' | 'notes' | 'metronome'
  const PANEL_NAMES: Record<PanelKind, string> = {
    info: 'Info',
    notes: 'Practice Notes',
    metronome: 'Metronome',
  }
  const panelHeader = (title: ReactNode, which: PanelKind) => (
    <div className="flex shrink-0 items-center border-b border-border pr-4">
      {title}
      {/* Download PDF + Annotations, beside Close (placement C, picked
          from a side-by-side: https://claude.ai/artifact/1uuuJRV2mMS1eLBcng1fb7):
          the piece's PDF with your marks as real annotations, hidden colors
          left out; the real viewer saves any waiting marks first. Faded,
          its reason in a pill on a tap, when there's nothing to export.
          Hidden without the download permission. Inert here. */}
      {which === 'info' && piece && (
        <HitButton
          label={
            exportShown > 0
              ? 'Download PDF + annotations'
              : 'Download PDF + annotations (nothing to export)'
          }
          onClick={() =>
            flash(
              exportShown === 0
                ? exportHidden > 0
                  ? 'Your marks here are all in hidden colors'
                  : 'No annotations on this piece yet'
                : exportHidden > 0
                  ? 'Downloading, hidden colors left out'
                  : 'Downloading with your annotations',
            )
          }
          faceClassName={exportShown > 0 ? '' : 'opacity-50'}
        >
          <IconDownload size={20} />
        </HitButton>
      )}
      <HitButton label={`Close ${PANEL_NAMES[which]}`} onClick={() => setMenu(null)}>
        <IconX size={20} />
      </HitButton>
    </div>
  )
  // Info and Practice Notes share one panel: a card under its button on
  // tablets and desktop, a bottom sheet on phones.
  const renderPanel = (
    which: PanelKind,
    title: string,
    style: CSSProperties | null,
    body: ReactNode,
    width = INFO_WIDTH,
  ) =>
    tier === 'phone'
      ? createPortal(
          <div
            className={`fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl border-t border-border bg-paper pb-[env(safe-area-inset-bottom)] shadow-2xl [--sv-hover:var(--color-paper-hover)] ${
              sheetFull ? 'top-[calc(env(safe-area-inset-top)+0.75rem)]' : 'h-[58dvh]'
            }`}
          >
            <span className="pointer-events-none absolute top-1.5 left-1/2 h-[5px] w-10 -translate-x-1/2 rounded-full bg-ink-fainter" />
            {/* The title row is the handle: tap it to take the full height. */}
            {panelHeader(
              <button
                type="button"
                data-hit
                onClick={() => setSheetFull(!sheetFull)}
                aria-label={sheetFull ? `Shrink ${title}` : `Expand ${title}`}
                className={`${HIT} mt-2 flex-1 justify-start pl-5`}
              >
                <span className="font-display text-base font-medium">{title}</span>
              </button>,
              which,
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{body}</div>
          </div>,
          document.body,
        )
      : style &&
        createPortal(
          <div
            style={{ ...style, width }}
            className="z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-paper shadow-xl [--sv-hover:var(--color-paper-hover)]"
          >
            {panelHeader(
              <h2 className="flex-1 pl-5 font-display text-base font-medium">{title}</h2>,
              which,
            )}
            <div className="min-h-0 overflow-y-auto overscroll-contain">{body}</div>
          </div>,
          document.body,
        )
  const infoPanel = infoOpen && renderPanel('info', 'Info', infoStyle, infoBody)
  const notesPanel = notesOpen && renderPanel('notes', 'Practice Notes', notesStyle, notesBody)
  // The metronome: a card under its button (or ⋯), a bottom sheet on phones.
  const metronomeStyle = useAnchoredPanel(
    metronomeInline ? metronomeAnchorRef : moreAnchorRef,
    menu === 'metronome' && tier !== 'phone',
    'below-center',
    { gap: 6, panelWidth: METRONOME_WIDTH },
  )
  const metronomePanel =
    menu === 'metronome' &&
    !customKey &&
    renderPanel(
      'metronome',
      'Metronome',
      metronomeStyle,
      <MetronomeBody
        settings={metro}
        onChange={changeMetro}
        playing={metroPlaying}
        beat={metroBeat}
        click={metroClick}
        onToggle={toggleMetronome}
        hint={metroHint}
        show={metroShow}
        onShowChange={setMetroShow}
      />,
      METRONOME_WIDTH,
    )

  // The queue (Phase 6): a card under its button (a bottom sheet on phones),
  // like Info. The Practice List can be reordered and trimmed here; a
  // setlist's queue is jump-only (its order is the real program).
  const editableQueue = sessionKind === 'list'
  const queueStyle = useAnchoredPanel(
    queueAnchorRef,
    menu === 'queue' && tier !== 'phone',
    'below-center',
    { gap: 6, panelWidth: QUEUE_WIDTH },
  )
  const queueList = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (dragIndex === null) return
    document.body.style.cursor = 'grabbing'
    return () => {
      document.body.style.cursor = ''
    }
  }, [dragIndex])
  function endDrag() {
    setDragIndex(null)
    setDragGhost(null)
  }
  function moveDrag(event: React.PointerEvent<HTMLUListElement>) {
    if (dragIndex === null || !queueList.current) return
    if (dragGhost) setDragGhost({ ...dragGhost, x: event.clientX, y: event.clientY })
    const rows = [...queueList.current.querySelectorAll<HTMLElement>('[data-row]')]
    let target = rows.length - 1
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect()
      if (event.clientY < r.top + r.height / 2) {
        target = i
        break
      }
    }
    if (target === dragIndex) return
    const next = [...practiceList]
    const [moved] = next.splice(dragIndex, 1)
    next.splice(target, 0, moved)
    setListOverride(next)
    setDragIndex(target)
  }
  const queuePieces = queueIds.filter((k): k is number => typeof k === 'number')
  // Practiced marks show in the Practice List only: a setlist session
  // still records practice, invisibly, and none of it shows (or is
  // recorded) with tracking off in User Settings.
  const showMarks = trackingOn && sessionKind === 'list'
  const practicedCount = queuePieces.filter((id) => practiced[id] === true).length
  const queueTitle = sessionKind === 'setlist' ? SETLIST_NAME : 'Practice List'
  const queueSub =
    sessionKind === 'setlist'
      ? 'Setlist, in its order for this session'
      : showMarks
        ? `${practicedCount} of ${queueIds.length} practiced today`
        : `${queueIds.length} pieces`
  const queueBody =
    queueIds.length === 0 ? (
      <p className="px-5 pt-3 pb-5 text-sm text-ink-muted italic">
        Your Practice List is empty. Add pieces from a piece’s Play button: Add to Practice List.
      </p>
    ) : (
      <ul
        ref={queueList}
        className="flex flex-col px-3 pt-2 pb-3 select-none"
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        {queueIds.map((id, i) => {
          if (typeof id === 'string') {
            const entry = CUSTOM_ENTRIES[id]
            const current = id === customKey
            return (
              <li
                key={id}
                data-row
                className={`flex items-center rounded-[10px] ${current ? 'bg-accent-soft [--sv-hover:var(--color-accent-soft-hover)]' : ''}`}
              >
                <button
                  type="button"
                  data-hit
                  onClick={() => {
                    goToPiece(id)
                    setMenu(null)
                  }}
                  className={`${HIT} min-w-0 flex-1 justify-start group/b`}
                >
                  <span
                    className={`${FACE} ${FACE_HOVER} h-11 w-full justify-start px-2 ${menu === 'queue' && queueCursor === i ? 'bg-(--sv-hover)' : ''}`}
                  >
                    <span className="flex min-w-0 -translate-y-[0.5px] flex-col text-left">
                      <span className="truncate font-display font-medium italic">{entry.name}</span>
                      <span className="truncate text-xs text-ink-soft">
                        {current ? 'Now open' : entry.role}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            )
          }
          const p = byId.get(id)
          const current = id === activeId && !customKey
          const done = practiced[id] === true
          // Unmarked today: the automatic rule leaves it alone until tomorrow.
          const unmarked = practiced[id] === false
          const who = p
            ? [
                ...p.composer.values.map((x) => x.name),
                ...p.arranger.values.map((x) => `arr. ${x.name}`),
              ].join(', ')
            : ''
          return (
            <li
              key={id}
              data-row
              className={`flex items-center rounded-[10px] ${current ? 'bg-accent-soft [--sv-hover:var(--color-accent-soft-hover)]' : ''} ${dragIndex === i ? 'opacity-40' : ''}`}
            >
              {editableQueue && (
                <span
                  data-hit
                  aria-label={`Drag to reorder ${p?.title ?? ''}`}
                  className={`${HIT} touch-none text-ink-faint ${dragIndex === i ? 'cursor-grabbing!' : 'cursor-grab! active:cursor-grabbing!'}`}
                  onPointerDown={(event) => {
                    // No text selection mid-drag (the card is portaled
                    // outside the viewer's select-none).
                    event.preventDefault()
                    queueList.current?.setPointerCapture(event.pointerId)
                    setDragIndex(i)
                    const row = (event.currentTarget as HTMLElement).closest('[data-row]')
                    const r = row?.getBoundingClientRect()
                    if (r)
                      setDragGhost({
                        x: event.clientX,
                        y: event.clientY,
                        dx: event.clientX - r.left,
                        dy: event.clientY - r.top,
                        width: r.width,
                      })
                  }}
                >
                  <IconGripVertical size={20} />
                </span>
              )}
              <button
                type="button"
                data-hit
                onClick={() => {
                  goToPiece(id)
                  setMenu(null)
                }}
                className={`${HIT} min-w-0 flex-1 justify-start group/b`}
              >
                {/* The same hover fill as the row's other buttons, so the
                    title reads as tappable — 44px in the 48pt row, so the
                    two lines have room and neighbors stay close. The text
                    sits half a pixel high: measured by its ink, the title's
                    leading otherwise leaves the top ~1px roomier. */}
                <span
                  className={`${FACE} ${FACE_HOVER} h-11 w-full justify-start px-2 ${menu === 'queue' && queueCursor === i ? 'bg-(--sv-hover)' : ''}`}
                >
                  <span className="flex min-w-0 -translate-y-[0.5px] flex-col text-left">
                    <span
                      className={`truncate font-display font-medium ${done ? 'text-ink-faint' : ''}`}
                    >
                      {p?.title ?? '…'}
                    </span>
                    <span
                      className={`truncate text-xs ${done ? 'text-ink-faint' : 'text-ink-soft'}`}
                    >
                      {current
                        ? 'Now open'
                        : [setlistRole(id), who || `${p?.pageCount ?? ''} pp.`]
                            .filter(Boolean)
                            .join(' \u2022 ')}
                    </span>
                  </span>
                </span>
              </button>
              {showMarks && (
                <HitButton
                  label={
                    done
                      ? 'Practiced today: tap to unmark'
                      : unmarked
                        ? 'Unmarked for today: tap to mark as practiced'
                        : 'Mark as practiced today'
                  }
                  onClick={() => setPracticed({ ...practiced, [id]: !done })}
                  faceClassName={`${FACE_HOVER} ${done ? 'text-accent' : unmarked ? 'text-ink-faint' : 'text-ink-fainter'}`}
                >
                  {done ? (
                    <IconCircleCheckFilled size={22} />
                  ) : unmarked ? (
                    <IconCircleOff size={22} />
                  ) : (
                    <IconCircle size={22} />
                  )}
                </HitButton>
              )}
              {editableQueue && (
                <HitButton
                  label={`Remove ${p?.title ?? ''} from the Practice List`}
                  onClick={() => {
                    // The open piece: open the one before it (the next, if
                    // it was first), as the real viewer does.
                    if (id === currentKey) {
                      const neighbor = practiceList[i - 1] ?? practiceList[i + 1]
                      if (neighbor !== undefined) goToPiece(neighbor)
                    }
                    setListOverride(practiceList.filter((x) => x !== id))
                  }}
                >
                  <IconX size={18} />
                </HitButton>
              )}
            </li>
          )
        })}
      </ul>
    )
  const queueHeader = (titleEl: ReactNode) => (
    <div className="flex shrink-0 items-center border-b border-border pr-4">
      {titleEl}
      <HitButton label="Close the queue" onClick={() => setMenu(null)}>
        <IconX size={20} />
      </HitButton>
    </div>
  )
  const queueTitleBlock = (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-display text-base font-medium">{queueTitle}</span>
      {queueIds.length > 0 && <span className="truncate text-xs text-ink-soft">{queueSub}</span>}
    </span>
  )
  const draggedId = dragIndex !== null ? practiceList[dragIndex] : undefined
  const dragged = draggedId !== undefined ? byId.get(draggedId) : undefined
  const ghostCard =
    dragGhost &&
    dragged &&
    createPortal(
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: dragGhost.x - dragGhost.dx,
          top: dragGhost.y - dragGhost.dy,
          width: dragGhost.width,
          pointerEvents: 'none',
          zIndex: 9999,
        }}
        className="flex h-12 items-center rounded-[10px] border border-accent bg-paper-raised font-sans text-ink shadow-xl select-none"
      >
        <span className="flex w-12 shrink-0 justify-center text-ink-faint">
          <IconGripVertical size={20} />
        </span>
        <span className="flex min-w-0 flex-col px-2">
          <span className="truncate font-display font-medium">{dragged.title}</span>
          <span className="truncate text-xs text-ink-soft">
            {[
              ...dragged.composer.values.map((x) => x.name),
              ...dragged.arranger.values.map((x) => `arr. ${x.name}`),
            ].join(', ')}
          </span>
        </span>
      </div>,
      document.body,
    )
  const queuePanel =
    menu === 'queue' &&
    (tier === 'phone'
      ? createPortal(
          <div
            className={`fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl border-t border-border bg-paper pb-[env(safe-area-inset-bottom)] shadow-2xl [--sv-hover:var(--color-paper-hover)] ${
              sheetFull ? 'top-[calc(env(safe-area-inset-top)+0.75rem)]' : 'h-[58dvh]'
            }`}
          >
            <span className="pointer-events-none absolute top-1.5 left-1/2 h-[5px] w-10 -translate-x-1/2 rounded-full bg-ink-fainter" />
            {queueHeader(
              <button
                type="button"
                data-hit
                onClick={() => setSheetFull(!sheetFull)}
                aria-label={sheetFull ? 'Shrink the queue' : 'Expand the queue'}
                className={`${HIT} mt-2 min-w-0 flex-1 justify-start pl-5`}
              >
                {queueTitleBlock}
              </button>,
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{queueBody}</div>
          </div>,
          document.body,
        )
      : queueStyle &&
        createPortal(
          <div
            style={{ ...queueStyle, width: QUEUE_WIDTH }}
            className="z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-paper shadow-xl [--sv-hover:var(--color-paper-hover)]"
          >
            {queueHeader(
              <div className="flex min-h-12 min-w-0 flex-1 items-center pl-5">
                {queueTitleBlock}
              </div>,
            )}
            <div className="min-h-0 overflow-y-auto overscroll-contain">{queueBody}</div>
          </div>,
          document.body,
        ))
  const queueButton = sessionKind !== 'piece' && mode !== 'annotate' && (
    <div ref={queueAnchorRef} className="relative">
      <HitButton
        label={sessionKind === 'setlist' ? 'Setlist queue' : 'Practice List'}
        onClick={toggleQueue}
        faceClassName={menu === 'queue' ? 'bg-accent-soft text-accent' : ''}
      >
        {sessionKind === 'setlist' ? <IconListNumbers size={22} /> : <IconPlaylist size={22} />}
      </HitButton>
    </div>
  )

  // A piece of one page, with no neighbor in a queue to move to (or in the
  // Trim mode, which stays on its piece), has nothing for the page cyclers
  // to do: they're left out, an empty placeholder keeping each layout's
  // columns, and in Play the title takes their room. Only once the piece
  // has loaded (its page count falls back to 1 until then).
  const lonePage =
    (!!custom || !!piece) &&
    shownCount <= 1 &&
    (preparing || !(queueIndex > 0 || (queueIndex >= 0 && queueIndex < queueIds.length - 1)))
  const cyclers = lonePage ? (
    <span aria-hidden="true" />
  ) : (
    <div data-cyclers className="flex items-center">
      <HitButton
        label="Previous page"
        onClick={() => turn(-1)}
        disabled={shown[0] <= pageRange.first && !(queueIndex > 0 && !preparing)}
      >
        <IconChevronLeft size={22} />
      </HitButton>
      <span
        data-count
        className="w-[5.5em] shrink-0 whitespace-nowrap text-center text-sm text-ink-soft tabular-nums"
      >
        {shown.length > 1
          ? `${viewerNumber(shown[0])}\u2013${viewerNumber(shown.at(-1)!)}`
          : viewerNumber(shown[0])}{' '}
        / {shownCount}
      </span>
      <HitButton
        label="Next page"
        onClick={() => turn(1)}
        disabled={
          shown.at(-1)! >= pageRange.last &&
          !(queueIndex >= 0 && queueIndex < queueIds.length - 1 && !preparing)
        }
      >
        <IconChevronRight size={22} />
      </HitButton>
    </div>
  )

  // From 900px the Annotate tools share the one toolbar row: Layers, Undo
  // and Redo left of the page cyclers, the tools beside Done on the right
  // (until toolsAllRight). Narrower (an iPad in portrait, since Select made
  // five tools; phones), they take a second row. With a drawing tool's
  // circle, the tools' side keeps 10px from the cyclers from 888px.
  const toolsInline = width >= TOOLS_INLINE_MIN_WIDTH
  // Wider still, Layers, Undo and Redo join the tools on the right, in the
  // narrow tools row's order: the tools, a divider, Layers, Undo, Redo, then
  // a divider before Done. The whole group (with a tool's circle, and
  // Done's label, shown from about 1200px) keeps 10px from the page
  // cyclers from 1292px.
  const toolsAllRight = width >= TOOLS_ALL_RIGHT_MIN_WIDTH
  // Undo and Redo fade (disabled) when there's nothing to undo or redo.
  const canUndo = history.done.length > 0
  const canRedo = history.undone.length > 0
  const undoRedo = (
    <>
      <HitButton label="Undo" onClick={() => stepHistory('undo')} disabled={!canUndo}>
        <IconArrowBackUp size={22} />
      </HitButton>
      <HitButton label="Redo" onClick={() => stepHistory('redo')} disabled={!canRedo}>
        <IconArrowForwardUp size={22} />
      </HitButton>
    </>
  )
  // The page's look, for the layer colors: inverted (Dark Mode Scores or
  // the photo panel's Invert), the dark theme's dimmed page, or white.
  const pageLook: PageLook =
    invertHidden || photo.invert ? 'dark' : theme === 'dark' ? 'dim' : 'light'
  // The marks on this page. A custom setlist entry has none.
  const pageMarks = custom || activeId === null ? [] : marksFor(pageKey)
  // Select's look (2): a soft accent glow on the selected marks and a dashed
  // box around them, both following a drag; its action bar (A) floats over
  // the box (under it near the page's top) and hides while dragging.
  const selectBounds = selection
    ? marksBounds(
        pageMarks.filter((m) => selectedIds.includes(m.id)),
        pageAspect,
        selection.boxes,
      )
    : null
  const selectBox = selectBounds && shiftBox(selectBounds, ...(selectDrag ?? [0, 0]))
  const selectLayers = [
    ...new Set(pageMarks.filter((m) => selectedIds.includes(m.id)).map((m) => m.layer)),
  ]
  const selectBar = (box: PageBox, pageHeight: number) => {
    const below = box.top * pageHeight < SELECT_BAR_ROOM_PX
    const dot =
      selectLayers.length === 1
        ? layerColor(selectLayers[0], pageLook)
        : `conic-gradient(${LAYER_COLORS.map((c, i) => `${c[pageLook]} ${i * 60}deg ${(i + 1) * 60}deg`).join(', ')})`
    return (
      <div
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        className="pointer-events-auto absolute z-10 flex items-center rounded-xl border border-border bg-paper-raised p-[3px] font-sans text-ink shadow-lg [--sv-hover:var(--color-paper-hover)]"
        style={{
          left: `clamp(76px, ${((box.left + box.right) / 2) * 100}%, calc(100% - 76px))`,
          top: below
            ? `calc(${box.bottom * 100}% + ${SELECT_PAD_PX + 8}px)`
            : `calc(${box.top * 100}% - ${SELECT_PAD_PX + 8}px)`,
          transform: below ? 'translateX(-50%)' : 'translate(-50%, -100%)',
          // Level, on a page Even Out Pages rotated.
          rotate: `${-(rotationOf(markPage)?.deg ?? 0)}deg`,
        }}
      >
        <HitButton
          label="Change color"
          onClick={() => setSelectColors(!selectColors)}
          faceClassName={selectColors ? 'bg-(--sv-hover)' : ''}
        >
          <span
            className="size-[22px] rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)]"
            style={{ background: dot }}
          />
        </HitButton>
        <HitButton label="Duplicate" onClick={duplicateSelection}>
          <IconCopy size={22} />
        </HitButton>
        <HitButton label="Delete" onClick={deleteSelection}>
          <IconTrash size={22} />
        </HitButton>
        {selectColors && (
          <div
            className={`absolute left-1/2 flex -translate-x-1/2 rounded-xl border border-border bg-paper-raised p-1 shadow-lg ${below ? 'top-full mt-2' : 'bottom-full mb-2'}`}
          >
            {LAYER_COLORS.map((c, i) => (
              <button
                key={c.name}
                type="button"
                data-hit
                aria-label={c.name}
                onClick={() => recolorSelection(i)}
                className={`${HIT} group/b`}
              >
                <span
                  className={`size-8 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.2)] ${
                    selectLayers.length === 1 && selectLayers[0] === i
                      ? 'outline-2 outline-offset-2 outline-accent'
                      : ''
                  }`}
                  style={{ background: c[pageLook] }}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  // With Reduce Motion a slide is instant, so the pages fade in quickly
  // instead, still showing the turn without moving. Only on a turn.
  const firstShown = shown[0]
  const lastFirstShown = useRef(firstShown)
  useLayoutEffect(() => {
    if (lastFirstShown.current === firstShown) return
    lastFirstShown.current = firstShown
    if (!sliding || !reducedMotion) return
    document
      .querySelectorAll<HTMLElement>('[data-slide-strip]')
      .forEach((strip) =>
        strip.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }),
      )
  }, [firstShown, sliding, reducedMotion])
  // Where each page on screen goes, in the score area's own pixels.
  const layout = (() => {
    const W = stageSize.width
    const H = stageSize.height
    const across = fit.axis === 'row'
    const pageW = Math.round(perScreen > 1 ? fit.width : fit.alone)
    const pageH = Math.round(pageW / slotAspect)
    const step = (across ? pageW : pageH) + pageGap
    const span = perScreen * (across ? pageW : pageH) + (perScreen - 1) * pageGap
    const lead = Math.round(((across ? W : H) - span) / 2)
    const cross = Math.round(((across ? H : W) - (across ? pageH : pageW)) / 2)
    const at = (slot: number): CSSProperties => ({
      width: pageW,
      height: pageH,
      left: across ? lead + slot * step : cross,
      top: across ? cross : lead + slot * step,
    })
    if (sliding) {
      const near: number[] = []
      for (
        let n = Math.max(pageRange.first, shown[0] - 2);
        n <= Math.min(pageRange.last, shown.at(-1)! + 2);
        n++
      )
        near.push(n)
      const by = -(shown[0] - 1) * step
      return {
        pages: near.map((n) => [n, at(n - 1)] as const),
        shift: across ? `translateX(${by}px)` : `translateY(${by}px)`,
      }
    }
    // A short spread sits like a book: first in the piece on the right,
    // anywhere else on the left.
    const offset =
      shown.length < perScreen && shown[0] === spreads[0]?.[0] ? perScreen - shown.length : 0
    return { pages: shown.map((n, i) => [n, at(i + offset)] as const), shift: undefined }
  })()
  // How far above the screen's foot the Trim mode's frame ends (the stage
  // keeps the 24px edge margin there).
  const trimPlace = trimming ? layout.pages.find(([n]) => n === trimPage)?.[1] : undefined
  const trimEdge = trimPlace
    ? 24 + stageSize.height - (Number(trimPlace.top) + Number(trimPlace.height) * trimBox.bottom)
    : null

  // One page on screen at `place`, with its marks over it in the same box;
  // the marked page (see markPage) also takes the live stroke, the text box
  // and the keyboard's lift.
  function renderPage(n: number, place: CSSProperties) {
    if (activeId === null) return null
    const key = `${activeId}:${n}`
    const focused = n === markPage
    const marks = focused ? pageMarks : marksFor(key)
    // Its strokes in their layers (strokeLayers), and the live one's.
    const layers = strokeLayers(marks, pageAspect, {
      hidden: hiddenLayers,
      ghosts: ghostsOn,
      selected: focused ? selectedIds : [],
      shift: focused ? selectDrag : null,
    })
    const liveAt = focused && live ? strokeLayer(layers, live, pageAspect, hiddenLayers) : -1
    const topLayer = Math.max(layers.length - 1, liveAt + (liveAt % 2 === 1 ? 1 : 0))
    // Trimmed, the slot holds the frame, centered, at the piece's one
    // scale; the whole page (and its marks) sits behind it in register, so
    // the clip hides what's trimmed away. Marks still measure the page.
    const fitted = trimView
      ? placeTrimmed(
          { width: Number(place.width), height: Number(place.height) },
          rotatedFrame(n),
          extent,
          pageScale(n),
        )
      : null
    const rotation = rotationOf(n)
    const easeRotation = evening && n === evenPage
    const frame = trims[n] ?? FULL_PAGE
    // The page image and the text on it rotate as boxes; the strokes, within
    // their drawing (PageMarks). Eased while it's being adjusted.
    const rotating: CSSProperties = rotation
      ? {
          rotate: `${rotation.deg}deg`,
          transformOrigin: `${rotation.x * 100}% ${rotation.y * 100}%`,
        }
      : {}
    const rotatingClass = easeRotation
      ? 'transition-[rotate] duration-200 ease-out motion-reduce:transition-none'
      : ''
    const pageBox = (children: ReactNode) =>
      fitted ? (
        <div
          key={n}
          className="absolute transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{ ...place, transform: focused && lift ? `translateY(${-lift}px)` : undefined }}
        >
          <div className="absolute overflow-hidden" style={fitted.clip}>
            <div
              ref={(el) => {
                if (el) pageBoxes.current.set(n, el)
                else pageBoxes.current.delete(n)
                if (focused) pageBoxRef.current = el
              }}
              className="absolute"
              style={fitted.page}
            >
              {children}
            </div>
          </div>
        </div>
      ) : (
        <div
          key={n}
          ref={(el) => {
            if (el) pageBoxes.current.set(n, el)
            else pageBoxes.current.delete(n)
            if (focused) pageBoxRef.current = el
          }}
          className="absolute transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={{
            ...place,
            transform: focused && lift ? `translateY(${-lift}px)` : undefined,
          }}
        >
          {children}
          {trimming && n === trimPage && (
            <TrimFrame box={trimBox} onChange={setTrimBox} onDrop={() => setTrimOffer(trimPage)} />
          )}
          {evening && n === evenPage && (
            <>
              <LevelLines show={leveling} />
              <StaffRulerOverlay
                ruler={shownRuler}
                onChange={changeRuler}
                src={getPieceThumbnailUrl(activeId, n)}
                filter={scoreFilter}
                onDark={pageLook === 'dark'}
                rotation={rotation?.deg}
              />
            </>
          )}
        </div>
      )
    return pageBox(
      <>
        <img
          key={`${activeId}-${n}`}
          src={getPieceThumbnailUrl(activeId, n)}
          alt={`Page ${n}`}
          draggable={false}
          onLoad={(event) => {
            const img = event.currentTarget
            if (img.naturalWidth) {
              setPageAspect(img.naturalWidth / img.naturalHeight)
              setPageMm((img.naturalHeight / 100) * 25.4)
            }
            pageShown(key)
          }}
          onError={() => pageShown(key)}
          style={{
            filter: scoreFilter,
            ...rotating,
            // Trimmed, only the frame's part of a rotated page shows.
            clipPath:
              fitted && rotation
                ? `inset(${frame.top * 100}% ${(1 - frame.right) * 100}% ${(1 - frame.bottom) * 100}% ${frame.left * 100}%)`
                : undefined,
          }}
          className={`block h-full w-full ${rotatingClass}`}
        />
        {Array.from({ length: topLayer + 1 }, (_, i) => {
          const items = layers[i] ?? []
          const top = i === topLayer
          return items.length || top || i === liveAt ? (
            <PageMarks
              key={top ? 'top' : i}
              items={items}
              blend={i % 2 === 1}
              live={i === liveAt ? live : null}
              eraserAt={focused && top ? eraserAt : null}
              eraserRadius={eraserRadius}
              selected={focused ? selectedIds : []}
              shift={focused ? selectDrag : null}
              lasso={focused && top ? lasso : null}
              hidden={hiddenLayers}
              aspect={pageAspect}
              look={pageLook}
              rotation={rotation}
              easeRotation={easeRotation}
            />
          ) : null
        })}
        <div className={`pointer-events-none absolute inset-0 ${rotatingClass}`} style={rotating}>
          <TextMarks
            marks={marks.filter(
              (m): m is TextMark => m.kind === 'text' && m.id !== textEdit?.original?.id,
            )}
            hidden={hiddenLayers}
            ghosts={ghostsOn}
            look={pageLook}
            drag={textDrag}
            selected={focused ? selectedIds : []}
            shift={focused ? selectDrag : null}
            onDrag={
              focused && annotating && tool === 'text'
                ? {
                    start: () => finishText(),
                    move: (id, dx, dy) => setTextDrag({ id, dx, dy }),
                    end: (m, dx, dy, moved) => {
                      setTextDrag(null)
                      if (moved) moveText(m, dx, dy)
                      else editText(m)
                    },
                    cancel: () => setTextDrag(null),
                  }
                : undefined
            }
            rotation={rotation}
          >
            {/* The text box: mounted while the Text tool is picked (see
            openTextBox), shown while one is open. It sizes itself
            to what's typed (the grid's ::after copy), up to the
            page's right edge, where it wraps. */}
            {focused && annotating && tool === 'text' && (
              <div
                ref={textWrapRef}
                data-value={textEdit?.text ?? ''}
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                className="pointer-events-auto absolute inline-grid w-max font-hand after:invisible after:whitespace-pre-wrap after:content-[attr(data-value)_'_'] after:[grid-area:1/1] after:[overflow-wrap:anywhere]"
                style={{
                  ...(textEdit ? textBoxStyle(textEdit) : { left: 0, top: 0 }),
                  visibility: textEdit ? 'visible' : 'hidden',
                  lineHeight: TEXT_LINE_HEIGHT,
                  outline: `1.5px dashed ${textEdit ? layerColor(textEdit.layer, pageLook) : 'transparent'}`,
                  outlineOffset: '0.25em',
                  borderRadius: '0.15em',
                }}
              >
                <textarea
                  ref={textFieldRef}
                  rows={1}
                  value={textEdit?.text ?? ''}
                  onChange={(event) =>
                    textEdit && setTextEdit({ ...textEdit, text: event.target.value })
                  }
                  onKeyDown={(event) => {
                    // Esc or Shift+Enter (as in the app's edit windows)
                    // finishes the box, keeping it, like a tap
                    // elsewhere; plain Enter starts a new line.
                    if (event.key === 'Escape' || (event.key === 'Enter' && event.shiftKey)) {
                      event.preventDefault()
                      finishText()
                    }
                  }}
                  aria-label="Text mark"
                  spellCheck={false}
                  autoCapitalize="off"
                  className="min-w-[0.6em] resize-none overflow-hidden border-0 bg-transparent p-0 whitespace-pre-wrap outline-none [font:inherit] [grid-area:1/1] [overflow-wrap:anywhere]"
                  style={{
                    color: textEdit ? layerColor(textEdit.layer, pageLook) : undefined,
                    fontStyle: textEdit?.italic ? 'italic' : undefined,
                  }}
                />
              </div>
            )}
          </TextMarks>
          {focused && selectBox && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute rounded-lg border-2 border-dashed border-accent bg-accent/5"
                style={{
                  left: `calc(${selectBox.left * 100}% - ${SELECT_PAD_PX}px)`,
                  top: `calc(${selectBox.top * 100}% - ${SELECT_PAD_PX}px)`,
                  width: `calc(${(selectBox.right - selectBox.left) * 100}% + ${2 * SELECT_PAD_PX}px)`,
                  height: `calc(${(selectBox.bottom - selectBox.top) * 100}% + ${2 * SELECT_PAD_PX}px)`,
                }}
              />
              {!selectDrag && selectBar(selectBox, Number((fitted ? fitted.page : place).height))}
            </>
          )}
        </div>
      </>,
    )
  }
  function toggleLayer(layer: number) {
    setHiddenLayers(
      hiddenLayers.includes(layer)
        ? hiddenLayers.filter((l) => l !== layer)
        : [...hiddenLayers, layer],
    )
  }
  // A color's dot: filled, or (hidden) the crossed-out circle in its color.
  const colorDot = (layer: number, hidden: boolean, picked = false) =>
    hidden ? (
      <IconCircleOff size={24} stroke={2.2} style={{ color: layerColor(layer, pageLook) }} />
    ) : (
      <span
        className="size-[22px] shrink-0 rounded-full"
        style={{
          background: layerColor(layer, pageLook),
          boxShadow: picked
            ? '0 0 0 2px var(--color-paper), 0 0 0 4px var(--color-ink)'
            : 'inset 0 0 0 1px rgb(0 0 0 / 0.08)',
        }}
      />
    )
  // Every Annotate panel closes from its own × too, in its top-right corner
  // level with its first heading, so the panel keeps its height.
  const panelClose = (label: string) => (
    <span className="absolute -top-1 right-0">
      <HitButton label={label} onClick={() => setMenu(null)}>
        <IconX size={18} />
      </HitButton>
    </span>
  )
  const layersStyle = useAnchoredPanel(layersAnchorRef, menu === 'layers', 'below-center', {
    gap: 6,
    panelWidth: 232,
  })
  // The Layers menu (B2): no color names — each row is the color, its marks
  // on this page and its eye (the name stays as the row's label for screen
  // readers). A hidden color shows as a crossed-out circle in its color.
  const layersPanel =
    menu === 'layers' &&
    layersStyle &&
    createPortal(
      <div
        style={{ ...layersStyle, width: 232 }}
        className="relative z-50 rounded-xl border border-border bg-paper px-3 pt-3 pb-2 font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]"
      >
        {panelClose('Close Layers')}
        <p className="px-1 pb-1 text-xs font-semibold tracking-wider text-ink-muted uppercase">
          Layers
        </p>
        {LAYER_COLORS.map((c, i) => {
          const hidden = hiddenLayers.includes(i)
          const n = pageMarks.filter((m) => m.layer === i).length
          return (
            <div key={c.name} aria-label={c.name} className="flex h-12 items-center pl-2.5">
              <span className="flex size-6 items-center justify-center">{colorDot(i, hidden)}</span>
              <span className="flex-1 pl-3 text-sm text-ink-muted tabular-nums">
                {counted(n, 'mark')}
              </span>
              <HitButton
                label={hidden ? `Show ${c.name}` : `Hide ${c.name}`}
                onClick={() => toggleLayer(i)}
                faceClassName={`${FACE_HOVER} ${hidden ? 'text-ink-faint' : ''}`}
              >
                {hidden ? <IconEyeOff size={22} /> : <IconEye size={22} />}
              </HitButton>
            </div>
          )
        })}
      </div>,
      document.body,
    )
  const layersButton = (
    <div ref={layersAnchorRef} className="relative">
      <HitButton
        label="Layers"
        onClick={() => setMenu(menu === 'layers' ? null : 'layers')}
        faceClassName={menu === 'layers' ? 'bg-accent-fill text-white' : ''}
      >
        <IconStack2 size={22} />
      </HitButton>
    </div>
  )
  // The picked tool's options: its six colors and S / M / L (the eraser:
  // just S / M / L). Picking a hidden color is allowed — it shows again as
  // soon as you mark with it.
  const optionsTool = tool === 'select' ? null : tool
  const optionsStyle = optionsTool
    ? optionsTool === 'eraser'
      ? { color: null, size: eraserSize }
      : toolStyle[optionsTool]
    : null
  function setOptionsSize(size: Size) {
    if (optionsTool === 'eraser') setEraserSize(size)
    else if (optionsTool)
      setToolStyle({ ...toolStyle, [optionsTool]: { ...toolStyle[optionsTool], size } })
    // An open text box takes the new size too.
    if (optionsTool === 'text' && textEdit)
      setTextEdit({ ...textEdit, size: sizeValue('text', size) })
  }
  function setOptionsColor(i: number) {
    if (!optionsTool || optionsTool === 'eraser') return
    setToolStyle({ ...toolStyle, [optionsTool]: { ...toolStyle[optionsTool], color: i } })
    // An open text box takes the new color too.
    if (optionsTool === 'text' && textEdit) setTextEdit({ ...textEdit, layer: i })
  }
  // Picking a color or size keeps the text box's keyboard up.
  const keepTextKeyboard = (event: ReactMouseEvent) => textEdit && event.preventDefault()
  // The picked tool's color and size: one button right beside it (design A
  // of https://claude.ai/artifact/XNcKs6NW2EKi9RU3ZxCABf, made one circle at
  // every width), showing the color with the size letter on it. The
  // eraser's circle is outlined and opens only its sizes. Pinch-zoomed, the
  // same button sits beside the zoomed bar's tool, its panel under that bar.
  const sizeAnchorRef = useRef<HTMLDivElement>(null)
  // Wide enough for the tool's sizes: three 48pt buttons, or four for the
  // pen and eraser.
  const sizePanelWidth = optionsTool && sizesOf(optionsTool).length > 3 ? 248 : 200
  const sizeStyle = useAnchoredPanel(sizeAnchorRef, menu === 'size' && !zoomed, 'below-center', {
    gap: 6,
    panelWidth: sizePanelWidth,
  })
  const optionsLabel = optionsTool ? TOOLS.find((t) => t.key === optionsTool)?.label : ''
  const OPTIONS_PANEL_CLASS =
    'relative rounded-xl border border-border bg-paper px-3 pt-3 pb-3 font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]'
  const panelHeading = (text: string) => (
    <p className="px-1 pb-1 text-xs font-semibold tracking-wider text-ink-muted uppercase">
      {text}
    </p>
  )
  const sizeBody = optionsTool && optionsStyle && (
    <>
      {panelClose(`Close ${optionsLabel} size`)}
      {panelHeading(`${optionsLabel} size`)}
      <div className="flex rounded-[13px] bg-paper-sunken px-1">
        {sizesOf(optionsTool).map((sz) => (
          <button
            key={sz}
            type="button"
            data-hit
            aria-label={SIZE_NAMES[sz]}
            aria-pressed={optionsStyle.size === sz}
            onClick={() => {
              setOptionsSize(sz)
              setMenu(null)
            }}
            className={`${HIT} flex-1 group/b`}
          >
            <span
              className={`${FACE} w-full font-medium ${
                optionsStyle.size === sz
                  ? 'bg-paper-raised shadow-sm'
                  : `text-ink-soft ${FACE_HOVER}`
              }`}
            >
              {sz}
            </span>
          </button>
        ))}
      </div>
    </>
  )
  // One button beside the picked tool, everywhere (the toolbar at every
  // width and the zoomed bar): the color as a dot with the size letter on
  // it, opening one panel with both; it stays open for picking both, until
  // × or a tap outside. The eraser's is the same circle, outlined, opening
  // its sizes.
  const styleAnchorRef = useRef<HTMLDivElement>(null)
  const styleStyle = useAnchoredPanel(styleAnchorRef, menu === 'style' && !zoomed, 'below-center', {
    gap: 6,
    panelWidth: 312,
  })
  const styleBody = optionsTool && optionsTool !== 'eraser' && optionsStyle && (
    <>
      {panelClose(`Close ${optionsLabel} color and size`)}
      {panelHeading(`${optionsLabel} color`)}
      <div className="flex">
        {LAYER_COLORS.map((c, i) => (
          <HitButton
            key={c.name}
            label={`${c.name}${hiddenLayers.includes(i) ? ' (hidden)' : ''}`}
            onClick={() => setOptionsColor(i)}
            faceClassName={FACE_HOVER}
          >
            {colorDot(i, hiddenLayers.includes(i), optionsStyle.color === i)}
          </HitButton>
        ))}
      </div>
      <p className="px-1 pt-2 pb-1 text-xs font-semibold tracking-wider text-ink-muted uppercase">
        Size
      </p>
      <div className="flex rounded-[13px] bg-paper-sunken px-1">
        {sizesOf(optionsTool).map((sz) => (
          <button
            key={sz}
            type="button"
            data-hit
            aria-label={SIZE_NAMES[sz]}
            aria-pressed={optionsStyle.size === sz}
            onClick={() => setOptionsSize(sz)}
            className={`${HIT} flex-1 group/b`}
          >
            <span
              className={`${FACE} w-full font-medium ${
                optionsStyle.size === sz
                  ? 'bg-paper-raised shadow-sm'
                  : `text-ink-soft ${FACE_HOVER}`
              }`}
            >
              {sz}
            </span>
          </button>
        ))}
      </div>
    </>
  )
  // The color as a dot with the size letter on it, the letter dark or white
  // by how light the dot is on this page (labelColorOn).
  const combinedFace = (color: number, size: Size) => (
    <span
      className="flex size-[26px] items-center justify-center rounded-full text-[12px] font-bold"
      style={{
        background: layerColor(color, pageLook),
        color: labelColorOn(layerColor(color, pageLook)),
      }}
    >
      {size}
    </span>
  )
  // The one button, for the toolbar or the zoomed bar (whose copy isn't
  // where the toolbar's panels anchor).
  const toolOptionButtons = (inZoomedBar: boolean) =>
    optionsTool &&
    optionsStyle &&
    (optionsTool !== 'eraser' && optionsStyle.color !== null ? (
      <div ref={inZoomedBar ? undefined : styleAnchorRef}>
        <HitButton
          label={`${optionsLabel} color and size: ${LAYER_COLORS[optionsStyle.color].name}, ${SIZE_NAMES[optionsStyle.size]}`}
          onClick={() => setMenu(menu === 'style' ? null : 'style')}
          faceClassName={menu === 'style' ? 'bg-(--sv-hover)' : ''}
        >
          {combinedFace(optionsStyle.color, optionsStyle.size)}
        </HitButton>
      </div>
    ) : (
      <div ref={inZoomedBar ? undefined : sizeAnchorRef}>
        <HitButton
          label={`${optionsLabel} size: ${SIZE_NAMES[optionsStyle.size]}`}
          onClick={() => setMenu(menu === 'size' ? null : 'size')}
          faceClassName={menu === 'size' ? 'bg-(--sv-hover)' : ''}
        >
          <span className="flex size-[26px] items-center justify-center rounded-full border-[1.5px] border-current text-[12px] font-bold">
            {optionsStyle.size}
          </span>
        </HitButton>
      </div>
    ))
  const optionsPanel = (body: ReactNode, style: CSSProperties | null, width: number) =>
    body &&
    style &&
    createPortal(
      <div
        style={{ ...style, width }}
        onMouseDown={keepTextKeyboard}
        className={`z-50 ${OPTIONS_PANEL_CLASS}`}
      >
        {body}
      </div>,
      document.body,
    )
  const sizePanel = menu === 'size' && !zoomed && optionsPanel(sizeBody, sizeStyle, sizePanelWidth)
  const stylePanel = menu === 'style' && !zoomed && optionsPanel(styleBody, styleStyle, 312)
  // Pinch-zoomed in Annotate, the toolbar zooms off the screen, so a small
  // bar holds steady at the top right at its normal size (design B of
  // https://claude.ai/artifact/45Cv8tYpwo5Bef9E9E5g5F): every tool, in the
  // toolbar's order, and Undo. Each tool button works as on the toolbar
  // (tap to pick, again for its color and size); the picked tool's colors and sizes
  // float under the bar. Held on a full-screen layer by lib/pinchZoom.ts'
  // holdWhileZoomed, which hides it while not zoomed.
  const zoomedBarTool = (key: Tool) => {
    const { label, Icon } = TOOLS.find((t) => t.key === key)!
    const picked = tool === key
    const own = key !== 'eraser' && key !== 'select' ? toolStyle[key] : null
    return (
      <div onMouseDown={(event) => key === 'text' && textEdit && event.preventDefault()}>
        <HitButton
          label={picked && key !== 'select' ? `${label} (tap for color and size)` : label}
          onClick={() => pickTool(key)}
          faceClassName={picked ? 'bg-accent-fill text-white' : ''}
        >
          <Icon size={22} />
          {own && (
            <span
              className="pointer-events-none absolute bottom-[9px] left-1/2 h-[3px] w-3.5 -translate-x-1/2 rounded-full"
              style={{
                background: layerColor(own.color, pageLook),
                boxShadow: picked ? '0 0 0 1.5px white' : undefined,
              }}
            />
          )}
        </HitButton>
      </div>
    )
  }
  const zoomedBar = (
    <div className="pointer-events-auto absolute top-[max(14px,env(safe-area-inset-top))] right-[max(14px,env(safe-area-inset-right))] flex max-w-[calc(100%-28px)] flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center justify-end rounded-2xl border border-accent/30 bg-accent-soft p-1 text-ink shadow-lg [--sv-hover:var(--color-accent-soft-hover)]">
        {TOOLS.map(({ key }) => (
          <Fragment key={key}>
            {zoomedBarTool(key)}
            {tool === key && key !== 'select' && toolOptionButtons(true)}
          </Fragment>
        ))}
        <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
        <HitButton label="Undo" onClick={() => stepHistory('undo')} disabled={!canUndo}>
          <IconArrowBackUp size={22} />
        </HitButton>
      </div>
      {zoomed && (menu === 'style' || menu === 'size') && (
        <div
          onMouseDown={keepTextKeyboard}
          style={{ width: menu === 'style' ? 312 : sizePanelWidth }}
          className={OPTIONS_PANEL_CLASS}
        >
          {menu === 'style' ? styleBody : sizeBody}
        </div>
      )}
    </div>
  )
  const toolButtons = (
    <>
      {TOOLS.map(({ key, label, Icon }) => {
        const picked = tool === key
        // Pen, highlighter and text carry a bar of their own color under
        // the icon; the eraser and Select have none.
        const own = key !== 'eraser' && key !== 'select' ? toolStyle[key] : null
        return (
          <Fragment key={key}>
            <div
              onMouseDown={(event) => key === 'text' && textEdit && event.preventDefault()}
              className="relative"
            >
              <HitButton
                label={picked && key !== 'select' ? `${label} (tap for color and size)` : label}
                onClick={() => pickTool(key)}
                faceClassName={picked ? 'bg-accent-fill text-white' : ''}
              >
                <Icon size={22} />
                {own && (
                  <span
                    className="pointer-events-none absolute bottom-[9px] left-1/2 h-[3px] w-3.5 -translate-x-1/2 rounded-full"
                    style={{
                      background: layerColor(own.color, pageLook),
                      boxShadow: picked ? '0 0 0 1.5px white' : undefined,
                    }}
                  />
                )}
              </HitButton>
            </div>
            {picked && (
              // Kept in view when the tools' own row scrolls.
              <div className="shrink-0" ref={keepCircleInRow}>
                {toolOptionButtons(false)}
              </div>
            )}
          </Fragment>
        )
      })}
      <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
      {(!toolsInline || toolsAllRight) && layersButton}
      {(!toolsInline || toolsAllRight) && undoRedo}
    </>
  )

  const annotating = mode === 'annotate'
  const drawing = markTool() !== null

  // Lifted off the toolbar as the app's neutral outlined button (option A of
  // https://claude.ai/artifact/FpNMCmUgTMsbqfpiLzDNro): raised fill, hairline
  // border turning green on hover, labeled or not.
  const annotateButton = (
    <HitButton
      label="Annotate"
      onClick={enterAnnotate}
      inset
      faceClassName={`border border-border bg-paper-raised group-hover/b:border-accent ${annotateLabel ? 'px-3 font-medium' : ''}`}
    >
      <IconPencil size={20} />
      {annotateLabel && 'Annotate'}
    </HitButton>
  )
  // Annotate's name, in the exit button's place and in the style of the Trim
  // and Even Out modes' names: exiting takes leaving Annotate first (Done).
  // Only the narrowest phones, where it can't fit, leave out its word; Done
  // gives up its own first.
  const [annotateTopRef, annotateLabels] = useLabelsThatFit<HTMLDivElement>(
    2,
    `${annotating} ${width} ${lonePage}`,
  )
  const annotateName = (
    <span className="flex shrink-0 items-center gap-2 px-2 text-sm font-medium whitespace-nowrap text-accent">
      <IconPencil size={20} aria-label={annotateLabels ? undefined : 'Annotate'} />
      {annotateLabels > 0 && 'Annotate'}
    </span>
  )
  // Done keeps its word wherever it fits: measured in the two-row toolbar; in
  // one row, from a set width, so the cyclers don't move as the picked tool
  // changes how wide the tools are.
  const doneWord = toolsInline ? lonePage || width >= TOOLS_DONE_WORD_MIN_WIDTH : annotateLabels > 1
  const doneButton = (
    <HitButton
      label="Done annotating"
      onClick={leaveAnnotate}
      inset
      faceClassName={`bg-accent-fill text-white group-hover/b:bg-accent-fill/90 ${doneWord ? 'px-3 font-medium' : ''}`}
    >
      <IconCheck size={20} />
      {doneWord && 'Done'}
    </HitButton>
  )
  // The Trim mode's bar (design B), in place of the toolbar: its name and the
  // two automatic buttons left of the page cyclers; Same as previous, Reset
  // page, Cancel and Done on the right. The helpers take the fullest names
  // that fit (TRIM_LABELS); the cyclers sit in the middle, moved over only as
  // far as the names need. Where even the icons don't fit in one row, the name
  // and Cancel/Done, then the helpers, in the same order, beside the cyclers.
  const trimRows = width < PREP_ROW_MIN_WIDTH
  const [trimRowRef, trimFit] = useLabelsThatFit<HTMLDivElement>(
    TRIM_LABELS.length - 1,
    `${trimming} ${tier} ${width} ${lonePage}`,
  )
  const trimNames = TRIM_LABELS[trimFit]
  const trimHelper = (
    label: string,
    name: string,
    icon: ReactNode,
    run: () => void,
    disabled = false,
  ) => (
    <HitButton
      label={label}
      onClick={run}
      disabled={disabled}
      inset={!!name}
      faceClassName={name ? `${FACE_HOVER} px-3` : ''}
    >
      {icon}
      {name}
    </HitButton>
  )
  const trimSame = trimHelper(
    'Same as previous page',
    trimNames.same,
    <IconCopy size={20} />,
    trimLikePrevious,
    trimPage <= pageRange.first,
  )
  const trimAuto = trimHelper(
    'Auto trim this page',
    trimNames.auto,
    <IconArrowsMinimize size={20} />,
    () => void autoTrimPages([trimPage]),
    !!autoTrimming,
  )
  // Even Out Pages' wand, for the same job; nothing to add on a lone page.
  const trimAll =
    shownCount > 1 &&
    trimHelper(
      'Auto trim all pages',
      trimNames.all && autoTrimming && autoTrimming.total > 1
        ? `${autoTrimming.done}/${autoTrimming.total}`
        : trimNames.all,
      <IconWand size={20} />,
      () => void autoTrimPages(Array.from({ length: shownCount }, (_, i) => pageRange.first + i)),
      !!autoTrimming,
    )
  const trimReset = trimHelper(
    'Reset this page',
    trimNames.reset,
    <IconRefresh size={20} />,
    () => setTrimBox(FULL_PAGE),
    !isTrimmed(trimBox),
  )
  const trimName = (
    <span className="flex shrink-0 items-center gap-2 px-2 text-sm font-medium whitespace-nowrap text-accent">
      <IconCrop size={20} />
      Trim margins
    </span>
  )
  const trimDone = (
    <>
      <HitButton
        label="Cancel trimming"
        onClick={cancelTrim}
        inset
        faceClassName={`${FACE_HOVER} px-3`}
      >
        Cancel
      </HitButton>
      <HitButton
        label="Done trimming"
        onClick={finishTrim}
        disabled={!!autoTrimming}
        inset
        faceClassName="bg-accent-fill px-3 font-medium text-white group-hover/b:bg-accent-fill/90"
      >
        <IconCheck size={20} />
        Done
      </HitButton>
    </>
  )
  const trimBar = trimRows ? (
    <>
      <div className="flex h-14 items-center px-1">
        {trimName}
        <span className="flex-1" />
        {trimDone}
      </div>
      {/* On a narrow phone the page count draws in, to fit beside the
            helpers. */}
      <div
        ref={trimRowRef}
        className="flex h-14 items-center border-t border-accent/30 px-1 [&_[data-count]]:min-w-fit [&_[data-count]]:shrink [&_[data-cyclers]]:min-w-0"
      >
        <div className="flex shrink-0 grow items-center">
          {trimAuto}
          {trimAll}
          {trimSame}
          {trimReset}
        </div>
        {cyclers}
      </div>
    </>
  ) : (
    <div
      ref={trimRowRef}
      className="grid h-14 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center px-1"
    >
      <div className="flex items-center">
        {trimName}
        <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
        {trimAuto}
        {trimAll}
      </div>
      {cyclers}
      <div className="flex items-center justify-end">
        {trimSame}
        {trimReset}
        <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
        {trimDone}
      </div>
    </div>
  )
  // The Even Out Pages mode's bar (M3): its name, Auto all pages, Adjust page
  // (which opens the by-hand panel), the page cyclers, Cancel and Done, laid
  // out as the Trim mode's, the buttons taking the fullest names that fit
  // (EVEN_OUT_LABELS).
  const evenRows = width < PREP_ROW_MIN_WIDTH
  const [evenRowRef, evenFit] = useLabelsThatFit<HTMLDivElement>(
    EVEN_OUT_LABELS.length - 1,
    `${evening} ${tier} ${width} ${lonePage}`,
  )
  const evenNames = EVEN_OUT_LABELS[evenFit]
  const evenPad = evenNames.tight ? 'px-2' : 'px-3'
  const evenAdjusted = !!evenDraft && isAdjusted(evenDraft, evenPage)
  const evenAnchorRef = useRef<HTMLDivElement>(null)
  const evenPanelStyle = useAnchoredPanel(
    evenAnchorRef,
    evening && evenPanel && tier !== 'phone',
    'below-center',
    { gap: 6, panelWidth: 312 },
  )
  const evenName = (
    <span className="flex shrink-0 items-center gap-2 px-2 text-sm font-medium whitespace-nowrap text-accent">
      <IconRuler2 size={20} />
      Even out pages
    </span>
  )
  const evenTools = (
    <>
      <HitButton
        label="Straighten and measure all pages"
        onClick={() =>
          void autoMeasure(Array.from({ length: shownCount }, (_, i) => pageRange.first + i))
        }
        disabled={!!measuring}
        inset={!!evenNames.auto}
        faceClassName={evenNames.auto ? `${FACE_HOVER} ${evenPad}` : ''}
      >
        {/* Down to its icon, the count takes the icon's place, so the bar
            stays the same width. */}
        {(evenNames.auto || !measuring) && <IconWand size={20} />}
        {measuring ? (
          <span className="tabular-nums">
            {measuring.done}/{measuring.total}
          </span>
        ) : (
          evenNames.auto && (shownCount < 2 ? 'Auto' : evenNames.auto)
        )}
      </HitButton>
      {/* Opens the by-hand panel: a plain toolbar button, like Trim
          margins' (style 2 of
          https://claude.ai/artifact/Kr4pvjfYcdBZFARn3vdwpz), filled while
          it's open, with a dot when this page has been adjusted. */}
      <div ref={evenAnchorRef}>
        <HitButton
          label={`Adjust page${evenAdjusted ? ' (adjusted)' : ''}`}
          onClick={() => setEvenPanel(!evenPanel)}
          inset
          faceClassName={`${evenPanel ? 'bg-(--sv-hover)' : FACE_HOVER} ${evenPad}`}
        >
          <span className="relative">
            <IconFilePencil size={20} />
            {evenAdjusted && (
              <span
                className={`absolute -top-1 -right-1 size-2 rounded-full bg-accent ring-2 ${
                  evenPanel
                    ? 'ring-accent-soft-hover'
                    : 'ring-accent-soft group-hover/b:ring-accent-soft-hover'
                }`}
              />
            )}
          </span>
          {evenNames.adjust}
        </HitButton>
      </div>
    </>
  )
  const evenFinish = (
    <>
      <HitButton
        label="Cancel evening out"
        onClick={leaveEvenOut}
        inset
        faceClassName={`${FACE_HOVER} px-3`}
      >
        Cancel
      </HitButton>
      <HitButton
        label="Done evening out"
        onClick={finishEvenOut}
        disabled={!!measuring}
        inset
        faceClassName="bg-accent-fill px-3 font-medium text-white group-hover/b:bg-accent-fill/90"
      >
        <IconCheck size={20} />
        Done
      </HitButton>
    </>
  )
  const evenBar = evenRows ? (
    <>
      <div className="flex h-14 items-center px-1">
        {evenName}
        <span className="flex-1" />
        {evenFinish}
      </div>
      <div
        ref={evenRowRef}
        className="flex h-14 items-center border-t border-accent/30 px-1 [&_[data-count]]:min-w-fit [&_[data-count]]:shrink [&_[data-cyclers]]:min-w-0"
      >
        <div className="flex shrink-0 grow items-center">{evenTools}</div>
        {cyclers}
      </div>
    </>
  ) : (
    <div
      ref={evenRowRef}
      className="grid h-14 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center px-1"
    >
      <div className="flex items-center">
        {evenName}
        <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
        {evenTools}
      </div>
      {cyclers}
      <div className="flex items-center justify-end">{evenFinish}</div>
    </div>
  )
  // The by-hand panel: under its button, or along the foot of a phone, so
  // the page's top and the ruler stay in view.
  const evenPanelBody = evenDraft && evenPanel && (
    <EvenOutPanel
      title={`Page ${viewerNumber(evenPage)}`}
      rotation={evenDraft.rotations[evenPage] ?? 0}
      onRotate={rotatePage}
      staff={evenSpace === null ? null : evenSpace * 4}
      onStaff={(height) => changeRuler({ ...shownRuler, height })}
      pageMm={pageMm}
      unread={evenUnread.includes(evenPage)}
      busy={!!measuring}
      onAuto={() => void autoMeasure([evenPage])}
      onReset={resetEvenPage}
      resetDisabled={!rotationOf(evenPage) && !(evenPage in evenDraft.sizes.pages)}
      onAllPages={sizeOffer === evenPage && shownCount > 1 ? giveSizeToAllPages : undefined}
      onClose={() => setEvenPanel(false)}
    />
  )
  const evenPanelCard =
    evenPanelBody &&
    (tier === 'phone' || evenPanelStyle) &&
    createPortal(
      <div
        style={tier === 'phone' ? undefined : { ...evenPanelStyle, width: 312 }}
        className={`z-50 border-border bg-paper px-3 pt-3 font-sans text-ink shadow-xl select-none ${
          tier === 'phone'
            ? 'fixed inset-x-0 bottom-0 rounded-t-2xl border-t pb-[calc(0.5rem+env(safe-area-inset-bottom))]'
            : 'relative rounded-xl border pb-2'
        }`}
      >
        {evenPanelBody}
      </div>,
      document.body,
    )
  const moreButton = (
    <div ref={moreAnchorRef} className="relative">
      <HitButton label="More" onClick={() => setMenu(menu === 'more' ? null : 'more')}>
        <IconDots size={22} />
      </HitButton>
      {/* With Practice Notes in ⋯, its "has notes" dot moves here. */}
      {!notesInline && !custom && notes && menu !== 'more' && !notesOpen && notesDot}
    </div>
  )

  return (
    <div
      data-hits={showHits}
      className="group/sv fixed inset-0 flex flex-col bg-paper font-sans text-ink select-none"
    >
      {/* The shortcut help (hold ? or /): the viewer is outside AppShell,
          which shows it everywhere else. */}
      <ShortcutHelp />
      <Shortcuts
        shortcuts={[
          {
            key: 'q',
            label: sessionKind === 'setlist' ? 'Setlist queue' : 'Practice List',
            run: toggleQueue,
            enabled: inQueue && mode !== 'annotate',
          },
          { key: 'c', label: 'Clock', run: () => setMenu(menu === 'clock' ? null : 'clock') },
          // In Annotate S is Select, so only outside it.
          {
            key: 's',
            label: 'Start or pause the stopwatch',
            run: toggleStopwatch,
            enabled: mode !== 'annotate',
          },
          {
            key: 'n',
            label: 'Practice Notes',
            run: () => openNotes(!notesOpen),
            enabled: !customKey,
          },
          {
            key: 'p',
            label: 'Display',
            run: () => openDisplay(menu !== 'photo'),
          },
          // V switches Pages between One and As many as fit ("view", as
          // the library pages' grid/list key).
          {
            key: 'v',
            label: 'Toggle one page / multiple pages',
            run: () => {
              const pages = photo.pages === 'one' ? 'auto' : 'one'
              setPhoto({ pages })
              flash(pages === 'one' ? 'One page' : 'As many pages as fit')
            },
            enabled: !customKey && activeId !== null,
          },
          { key: 'i', label: 'Info', run: () => openInfo(!infoOpen), enabled: !customKey },
          {
            key: 'a',
            label: 'Toggle Annotate',
            run: () => (mode === 'annotate' ? leaveAnnotate() : enterAnnotate()),
            enabled: !customKey,
          },
          {
            key: 'm',
            label: 'Metronome',
            run: () => showMetronomePanel(menu !== 'metronome'),
            enabled: !customKey,
          },
          // Edge margin. In Annotate E is the Eraser, so only outside it.
          // T stays free for the Theory reference.
          {
            key: 'e',
            label: 'Toggle edge margin',
            run: () => setPhoto({ margin: !photo.margin }),
            enabled: mode !== 'annotate' && !trimView,
          },
          {
            key: 'b',
            label: 'Toggle notes banner',
            run: () => setBar(!barOn),
            enabled: !!notes && !customKey,
          },
          {
            key: 'f',
            label: 'Toggle full screen',
            run: () =>
              void toggleFullscreen().catch(() => flash('Full screen isn’t available here')),
            enabled: canFullscreen(),
          },
          // Favorite, Piece Details' key. In Annotate L is Layers, so only
          // outside it.
          {
            key: 'l',
            label: 'Toggle favorite',
            run: () => {
              if (activeId === null) return
              setFavoriteOverride({ ...favoriteOverride, [activeId]: !favorite })
              flash(
                favorite
                  ? 'Removed from Favorites (mockup: nothing is written)'
                  : 'Added to Favorites (mockup: nothing is written)',
              )
            },
            enabled: mode !== 'annotate' && !customKey && activeId !== null,
          },
        ]}
        options={{ title: 'Sheet Viewer', wide: true, sections: shortcutSections }}
      />
      <header
        className={`relative z-20 shrink-0 border-b pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] ${
          annotating || preparing
            ? 'border-accent/30 bg-accent-soft [--sv-hover:var(--color-accent-soft-hover)]'
            : 'border-border bg-paper [--sv-hover:var(--color-paper-hover)]'
        }`}
      >
        {/* Toolbar rows sit over the menus' backdrop (z-40), so their
            buttons keep working while a menu is open. */}
        <div className="relative z-40">
          {trimming ? (
            trimBar
          ) : evening ? (
            evenBar
          ) : annotating && !toolsInline ? (
            // Annotate without room for the tools in this row (under 720px,
            // phones included): its name, the page cyclers and Done, the tools
            // in their own row below. The cyclers sit in the middle, moved over
            // only as far as the words beside them need.
            <div
              ref={annotateTopRef}
              className="grid h-14 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center px-1"
            >
              <div className="flex items-center">{annotateName}</div>
              {cyclers}
              <div className="flex items-center justify-end">{doneButton}</div>
            </div>
          ) : tier === 'phone' ? (
            <>
              {/* Phones take two rows in Play (a letter or A4 page leaves the
                  height to spare): ✕, the title, Notes, ⋯ and Annotate, then
                  the clock with the page cyclers pinned to the right edge,
                  so they never move as the clock's width changes. (Annotate
                  has its own rows, above.) */}
              <div className="flex h-14 items-center px-1">
                {closeButton}
                {queueButton}
                {titleBlock}
                {!custom && notesButton}
                {moreButton}
                <span className="mx-1 h-7 w-px shrink-0 bg-border" />
                {annotateButton}
              </div>
              <div
                ref={phoneRow2Ref}
                className="flex h-14 items-center border-t border-border px-1"
              >
                <div className="flex min-w-0 flex-1 items-center">{clockButton}</div>
                {cyclers}
              </div>
            </>
          ) : (
            /* Three columns, the outer two equal, so the cyclers in the
               middle sit at exactly the same spot in Play and Annotate
               (Phase 1). With no cyclers (lonePage), Play's title takes
               all the room the tools on the right leave. */
            <div
              className={`grid h-14 items-center px-1 ${
                lonePage && !annotating
                  ? 'grid-cols-[minmax(0,1fr)_0_auto]'
                  : 'grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]'
              }`}
            >
              <div className="flex min-w-0 items-center">
                {annotating ? annotateName : closeButton}
                {queueButton}
                {annotating
                  ? // Inline but not wide enough for all of them on the right:
                    // Layers, Undo and Redo on the left; the tools sit by Done.
                    !toolsAllRight && (
                      <>
                        <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
                        {layersButton}
                        {undoRedo}
                      </>
                    )
                  : titleBlock}
              </div>
              {cyclers}
              <div className="flex min-w-0 items-center justify-end">
                {!annotating && (
                  <>
                    {clockButton}
                    {!custom && notesInline && notesButton}
                    {!custom && metronomeInline && metronomeButton}
                    {theoryInline && theoryButton}
                    {photoInline && photoButton}
                    {moreNeeded && moreButton}
                    <span className="mx-1 h-7 w-px shrink-0 bg-border" />
                    {annotateButton}
                  </>
                )}
                {/* Inline (wide), the tools sit next to Done; toolButtons
                    ends with the divider between them. */}
                {annotating && toolsInline && toolButtons}
                {annotating && toolsAllRight && (
                  <span className="mx-1 h-7 w-px shrink-0 bg-accent/30" />
                )}
                {annotating && doneButton}
              </div>
            </div>
          )}
          {annotating && !toolsInline && (
            // Scrolls sideways within itself when the picked tool's button
            // doesn't leave room (a phone): the button stays beside its tool.
            <div className="flex items-center overflow-x-auto border-t border-accent/30 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {/* On an iPad (two rows from TOOLS_ROW_RIGHT_MIN_WIDTH), the
                  row sits at the right, under Done, where the hand already
                  is. A spacer, not justify-end, so a row that overflows
                  still scrolls from its start. */}
              {width >= TOOLS_ROW_RIGHT_MIN_WIDTH && <span className="flex-1" />}
              {toolButtons}
            </div>
          )}
        </div>

        {menu && (
          <>
            {/* Under the toolbar row (z-40), so its buttons still work —
                tapping the clock or ⋯ again closes its menu — and over the
                score, so a tap there only closes the menu, never turns. */}
            <div className="fixed inset-0 z-30" onPointerDown={() => setMenu(null)} />
            {clockMenu}
            {infoPanel}
            {notesPanel}
            {photoPanel}
            {metronomePanel}
            {queuePanel}
            {layersPanel}
            {sizePanel}
            {stylePanel}
            {ghostCard}
            {menu === 'more' && (
              // The tools that didn't fit in the toolbar, in its own order.
              <div className="absolute top-full right-2 z-50 mt-1.5 w-72 rounded-xl border border-border bg-paper p-3 shadow-xl [--sv-hover:var(--color-paper-hover)]">
                {!notesInline && !custom && (
                  <MenuRow
                    icon={<IconNote size={20} />}
                    label="Practice Notes"
                    trailing={
                      notes ? (
                        <span className="block size-2 rounded-full bg-accent-fill" />
                      ) : undefined
                    }
                    onClick={() => openNotes(true)}
                  />
                )}
                {!metronomeInline && !customKey && (
                  <MenuRow
                    icon={<IconMetronome size={20} />}
                    label="Metronome"
                    trailing={metroPlaying ? `${metro.bpm} BPM` : undefined}
                    onClick={() => showMetronomePanel(true)}
                  />
                )}
                {!theoryInline && (
                  <MenuRow
                    icon={<IconClef size={20} />}
                    label="Theory reference"
                    trailing="Coming soon"
                    soon
                  />
                )}
                {!photoInline && (
                  <MenuRow
                    icon={<IconAdjustmentsHorizontal size={20} />}
                    label="Display"
                    trailing={photoChanged ? 'Filters on' : undefined}
                    onClick={() => openDisplay(true)}
                  />
                )}
              </div>
            )}
          </>
        )}
      </header>

      <main
        className={`relative min-h-0 flex-1 cursor-default overflow-hidden ${zoomed && !drawing ? 'touch-manipulation' : 'touch-pinch-zoom'} ${drawing ? 'select-none [-webkit-touch-callout:none]' : ''}`}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerCancel}
        onLostPointerCapture={onStagePointerCancel}
      >
        {/* Plain white mat (plan: launch default). Its filter is set here,
            not by index.css's score-page rules, so the theme's treatment and
            the user's photo filters compose in one list (see scoreFilter).
            The margin keeps the page clear of the screen's edges. */}
        {/* The filter is on the mat and the page image, never the marks
            laid over them (plan: an invert mustn't recolor annotations). */}
        <div style={{ filter: scoreFilter }} className="absolute inset-0 bg-white" />
        {/* The margin moves this box's own edges in, not padding inside
            it: the page is sized in container units of this box, and
            Firefox and Safari don't recompute those when only its padding
            changes — the page stayed put until the window was resized. */}
        <div
          ref={setStageEl}
          style={{ containerType: 'size' }}
          className={`absolute flex items-center justify-center ${
            margin
              ? 'inset-6 bottom-[calc(1.5rem+env(safe-area-inset-bottom))]'
              : 'inset-0 bottom-[env(safe-area-inset-bottom)]'
          }`}
        >
          {custom ? (
            <div style={{ filter: scoreFilter }}>
              <PlaceholderPage entry={custom} wideColumn={tier !== 'phone'} />
            </div>
          ) : (
            activeId !== null && (
              // The pages on screen: side by side or stacked, a lone page
              // placed like a book (first on the right, last on the left).
              // Sliding, every nearby page sits on one strip that slides.
              <div
                data-slide-strip
                className={`absolute inset-0 ${sliding ? 'transition-transform duration-200 ease-out motion-reduce:transition-none' : ''}`}
                style={{ transform: layout.shift }}
              >
                {layout.pages.map(([n, place]) => renderPage(n, place))}
              </div>
            )
          )}
        </div>
        {showZones && (mode === 'play' || !tool) && <ZoneOverlay />}
        {/* The notes bar (Phase 3): your notes' first line over the top of
            the page; tap it for Practice Notes, ✕ hides it for this piece
            (Practice Notes' "Show practice notes as banner" brings it back).
            Its own taps never turn. */}
        {showBar && activeId !== null && (
          <div
            className="absolute inset-x-0 top-0 z-10 flex items-center border-b border-accent/30 bg-accent-soft pr-1 pl-2 [--sv-hover:var(--color-accent-soft-hover)]"
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              data-hit
              onClick={() => openNotes(true)}
              className={`${HIT} min-w-0 flex-1 justify-start group/b`}
              aria-label="Open your notes"
            >
              <span className={`${FACE} ${FACE_HOVER} min-w-0 flex-1 justify-start gap-2.5 px-2`}>
                <IconNotebook size={18} className="shrink-0 text-accent" />
                {/* The first line through MarkdownText, like the notes
                    everywhere else (bold, italics, music symbols), cut to
                    one line. */}
                <MarkdownText className="min-w-0 truncate text-[15px] [&_p]:inline">
                  {firstLine(notes)}
                </MarkdownText>
              </span>
            </button>
            <HitButton label="Hide the banner for this piece" onClick={() => setBar(false)}>
              <IconX size={18} />
            </HitButton>
          </div>
        )}
        {/* The Trim mode's advice, at the top like Even Out Pages', until the
            first drag; a message there takes its place. */}
        {trimming && trimAdvice && !hint && (
          <div className="pointer-events-none absolute top-4 left-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-2xl bg-scrim/90 px-4 py-2 text-center text-sm text-white">
            {/* The icon too, since narrow screens leave out the button's words. */}
            <span className="block text-balance">
              <IconArrowsMinimize
                size={16}
                className="mr-1 inline align-[-3px]"
                aria-hidden="true"
              />
              <span className="font-medium">Auto trim</span> works inward from the current edges,
              including any you’ve moved.
            </span>
            <span className="mt-1 block text-balance text-white/80">
              Trim close: a small margin is added on screen.
            </span>
          </div>
        )}
        {/* Even Out Pages' advice, at the top by the buttons it's about, until
            the first one's used; a message there takes its place. */}
        {evening && evenAdvice && !evenPanel && !hint && (
          <div className="pointer-events-none absolute top-4 left-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-2xl bg-scrim/90 px-4 py-2 text-center text-sm text-white">
            {/* The wand rather than the button's words, which the narrowest
                phones leave out. */}
            <span className="block text-balance">
              Tap <IconWand size={16} className="mx-0.5 inline align-[-3px]" aria-label="Auto" /> to{' '}
              {shownCount > 1
                ? 'straighten every page and match their note sizes.'
                : 'straighten the page and measure its notes.'}
            </span>
            <span className="mt-1 block text-balance text-white/80">
              To adjust a page by hand, tap{' '}
              <span className="font-medium text-white">{evenNames.adjust}</span>, or stretch the
              ruler to fit a staff.
            </span>
          </div>
        )}
        {/* A frame just set by hand, offered to every page: at the foot, or
            over the frame's bottom handle where it would cover it. */}
        {trimming && trimOffer === trimPage && shownCount > 1 && trimEdge !== null && (
          <div
            className="absolute left-1/2 z-10 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center rounded-full bg-scrim/90 pl-4 text-sm text-white"
            style={{ bottom: `calc(${offerFoot(trimEdge)}px + env(safe-area-inset-bottom))` }}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
          >
            Page {viewerNumber(trimPage)} only
            <button
              type="button"
              data-hit
              onClick={giveFrameToAllPages}
              className="h-12 cursor-pointer px-4 font-semibold underline underline-offset-2"
            >
              Use on all pages
            </button>
          </div>
        )}
        {/* A size just set by hand, offered to every page (in the panel
            while that's open). */}
        {evening && !evenPanel && sizeOffer === evenPage && shownCount > 1 && (
          <div
            className="absolute bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-1/2 z-10 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center rounded-full bg-scrim/90 pl-4 text-sm text-white"
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
          >
            Page {viewerNumber(evenPage)} only
            <button
              type="button"
              data-hit
              onClick={giveSizeToAllPages}
              className="h-12 cursor-pointer px-4 font-semibold underline underline-offset-2"
            >
              Use on all pages
            </button>
          </div>
        )}
        {hint && (
          <div
            key={hint.id}
            className={`pointer-events-none absolute ${
              // Clear of Even Out Pages' panel, which hangs from the bar.
              evenPanel && tier !== 'phone' ? 'bottom-4' : showBar ? 'top-16' : 'top-4'
            } left-1/2 z-10 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-[20px] bg-scrim/90 px-4 py-2 text-center text-sm text-balance text-white`}
          >
            {hint.text}
          </div>
        )}
      </main>
      {mode === 'annotate' && !customKey && (
        <div ref={holdWhileZoomed} className="pointer-events-none invisible fixed inset-0 z-[45]">
          {zoomedBar}
        </div>
      )}
      {evenPanelCard}
      {/* Manage Pages, opened from Display. */}
      {activeId !== null && piece && (
        <ManagePagesWindow
          open={managePagesOpen}
          onClose={() => setManagePagesOpen(false)}
          title={piece.title}
          credit={credit}
          pageCount={pageCount}
          skipStart={skip.start}
          skipEnd={skip.end}
          onSave={(start, end) => setSkipByPiece({ ...skipByPiece, [activeId]: { start, end } })}
          renderPage={(n) => (
            <img
              src={getPieceThumbnailUrl(activeId, n)}
              alt=""
              draggable={false}
              className="score-page block h-auto w-full"
            />
          )}
        />
      )}
      {/* Mockup-only controls, bottom-left and over everything (portaled,
          above the cards), opening upward; outside the score, so they never
          turn a page. */}
      {createPortal(
        <div
          className={`fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-[60] flex-col-reverse items-start gap-2 ${
            // Out of the way of Even Out Pages' panel on a phone.
            evenPanel && tier === 'phone' ? 'hidden' : 'flex'
          }`}
        >
          <button
            type="button"
            onClick={() => setPanelOpen(!panelOpen)}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-full bg-scrim/85 px-4 text-sm font-medium text-white shadow-lg"
          >
            <IconAdjustmentsHorizontal size={18} />
            Mockup
          </button>
          {panelOpen && (
            <div className="flex max-h-[calc(100dvh-5rem)] w-72 flex-col gap-3 overflow-y-auto overscroll-contain rounded-xl border border-border bg-paper-raised p-3 text-sm shadow-xl">
              <p className="font-display font-medium">Mockup</p>
              <SingleSelect
                size="sm"
                label="Piece"
                options={picks.map((p) => ({
                  value: String(p.id),
                  label: `${p.title} (${p.pageCount} pp.)`,
                }))}
                value={activeId === null ? '' : String(activeId)}
                onChange={(v) => {
                  // Play on a piece: one on your Practice List opens the
                  // list at it; any other opens just that piece (Phase 6).
                  setSessionKind(practiceList.includes(Number(v)) ? 'list' : 'piece')
                  setPieceId(Number(v))
                  setPage(1)
                  setEditing(false)
                }}
              />
              <SingleSelect
                size="sm"
                label="Opened from"
                options={[
                  { value: 'piece', label: 'Play on a piece' },
                  { value: 'list', label: 'The sidebar’s Practice List' },
                  { value: 'setlist', label: 'Play set (example setlist)' },
                ]}
                value={sessionKind}
                onChange={(v) => openSession(v as SessionKind)}
              />
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={practiceList.length === 0}
                  onChange={(e) => setListOverride(e.target.checked ? [] : null)}
                />
                Empty Practice List
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={hasNotes} onChange={(e) => setHasNotes(e.target.checked)} />
                Piece has notes
              </label>
              <SingleSelect
                size="sm"
                label="Theme"
                options={[
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
                value={theme}
                onChange={(v) => setTheme(v as 'light' | 'dark')}
              />
              <label className="flex items-center gap-2">
                <Checkbox checked={darkScores} onChange={(e) => setDarkScores(e.target.checked)} />
                Dark Mode Scores
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={showZones} onChange={(e) => setShowZones(e.target.checked)} />
                Show tap zones
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={showHits} onChange={(e) => setShowHits(e.target.checked)} />
                Show hit areas
              </label>
              <p className="text-xs text-ink-soft">
                Tap the score’s sides to turn pages; arrow keys, Space and Page Up/Down act as a
                pedal. The exit arrow needs two taps.
              </p>
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <p className="font-medium">Turn test</p>
                <p className="text-xs text-ink-soft">
                  Times page turns on this piece’s real pages: one at a time as today, two turning
                  by spread, and two sliding, with the canvas memory each needs. About half a
                  minute; don’t touch the screen.
                </p>
                <button
                  type="button"
                  disabled={turnTestRunning || !piece || piece.pageCount < 4}
                  onClick={async () => {
                    if (!piece) return
                    setTurnTestRunning(true)
                    setTurnTestCopied(false)
                    const id = piece.id
                    setTurnTestResult(
                      await runTurnTest((p) => getPiecePageUrl(id, p), piece.pageCount),
                    )
                    setTurnTestRunning(false)
                  }}
                  className="h-9 cursor-pointer rounded-lg border border-border bg-paper-raised font-medium text-ink hover:border-accent disabled:opacity-50"
                >
                  {turnTestRunning
                    ? 'Running…'
                    : piece && piece.pageCount < 4
                      ? 'Pick a piece of 4+ pages'
                      : 'Run turn test'}
                </button>
                {turnTestResult && (
                  <>
                    <pre className="max-h-48 overflow-auto rounded-lg bg-paper-sunken p-2 text-xs whitespace-pre-wrap select-text">
                      {turnTestResult}
                    </pre>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () =>
                          setTurnTestCopied(await copyToClipboard(turnTestResult))
                        }
                        className="h-8 flex-1 cursor-pointer rounded-lg border border-border bg-paper-raised text-ink hover:border-accent"
                      >
                        {turnTestCopied ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          clearInterruptedTurnTest()
                          setTurnTestResult(null)
                        }}
                        className="h-8 flex-1 cursor-pointer rounded-lg border border-border bg-paper-raised text-ink hover:border-accent"
                      >
                        Clear
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}

// A custom setlist entry's stand-in page in a setlist session (Phase 6): the
// Setlist PDF's Generated Program Page (SetlistProgramPageMockup.tsx,
// drawProgramPage), drawn the same way at a Letter page's proportions —
// sized in real points against the page's width (1pt = PAGE_WIDTH / 612).
const PRINT_INK = '#1c1815'
const PRINT_FAINT = '#5c5349'
const PRINT_FAINTER = '#b3a99e'
const LETTER = { w: 612, h: 792 }
// The page's width, from the viewer area around it (its size container),
// not the page's own: the page isn't a container, so cqw units inside it
// are shares of the viewer's width.
const PAGE_WIDTH = `min(100cqw, calc(100cqh * ${LETTER.w} / ${LETTER.h}))`
const pt = (n: number) => `calc(${n} * ${PAGE_WIDTH} / ${LETTER.w})`
// A box moved by dx, dy (shares of the page), and a selection's text
// boxes with the selected ones moved.
const shiftBox = (b: PageBox, dx: number, dy: number): PageBox => ({
  left: b.left + dx,
  right: b.right + dx,
  top: b.top + dy,
  bottom: b.bottom + dy,
})
function shiftBoxes(boxes: Map<string, PageBox>, ids: string[], dx: number, dy: number) {
  const out = new Map(boxes)
  for (const id of ids) {
    const b = out.get(id)
    if (b) out.set(id, shiftBox(b, dx, dy))
  }
  return out
}

// What an undo step did, for its pill: marks added, erased, or a text mark
// edited or moved (one replaced by another).
function describeChange(change: MarkChange) {
  if (change.what) return change.what
  const added = change.added[0]
  if (change.added.length && change.removed.length) return 'text edit'
  if (!added)
    return change.removed.length > 1
      ? 'erase'
      : change.removed[0]?.mark.kind === 'text'
        ? 'text removed'
        : 'erase'
  if (added.kind === 'text') return 'text'
  return added.tool === 'highlighter' ? 'highlight' : 'pen stroke'
}

// An open text box (Phase 17): a new one (original null) or an existing
// text mark being edited, which is hidden while its box is open.
type TextEdit = {
  key: string
  x: number
  y: number
  layer: number
  size: number
  italic?: boolean
  text: string
  original: TextMark | null
}
// Where a text mark (or its box) sits: its left edge at x, its first line's
// box one size above the baseline, at its size (a percent of the page's
// width, so cqw on the page-wide text layer), wrapping at the page's edge.
function textBoxStyle(m: { x: number; y: number; size: number }): CSSProperties {
  return {
    left: `${m.x * 100}%`,
    top: `calc(${m.y * 100}% - ${m.size}cqw)`,
    fontSize: `${m.size}cqw`,
    maxWidth: `calc(${(1 - m.x) * 100}% - 1cqw)`,
    // Not the app's Cabin tracking (body's 0.02em, inherited as a fixed
    // 0.32px), which would set a note tighter or looser with the screen and
    // so wrap it differently: plain Lexend, as annotated PDFs draw it.
    letterSpacing: 'normal',
    // Lexend Medium (bold is its 700): heavy enough to read from the stand.
    fontWeight: 500,
  }
}
// How far above the keyboard an open text box stays, in px.
const LIFT_GAP = 16

// The page's text marks, as real text over it (plan: DOM elements, through
// MarkdownText with the :shortcode: symbols), in Lexend Medium. Hidden
// colors' text shows as a ghost like any mark. With the Text tool picked
// (onDrag), a text mark takes the pointer: a tap edits it, a drag moves it.
// Children (the open text box) share its page-wide container.
function TextMarks({
  marks,
  hidden,
  ghosts,
  look,
  drag,
  selected = [],
  shift = null,
  onDrag,
  rotation = null,
  children,
}: {
  marks: TextMark[]
  hidden: number[]
  ghosts: boolean
  look: PageLook
  drag: { id: string; dx: number; dy: number } | null
  // Select: the selected marks glow, and move by `shift` mid-drag.
  selected?: string[]
  shift?: [number, number] | null
  onDrag?: {
    start: () => void
    move: (id: string, dx: number, dy: number) => void
    end: (m: TextMark, dx: number, dy: number, moved: boolean) => void
    cancel: () => void
  }
  rotation?: DrawnRotation | null
  children?: ReactNode
}) {
  const press = useRef<{ x: number; y: number; moved: boolean; dx: number; dy: number } | null>(
    null,
  )
  const shown = ghosts ? marks : marks.filter((m) => !hidden.includes(m.layer))
  return (
    <div className="pointer-events-none absolute inset-0" style={{ containerType: 'inline-size' }}>
      {shown.map((m) => {
        const ghost = hidden.includes(m.layer)
        const live = onDrag && !ghost
        const picked = selected.includes(m.id)
        const at =
          drag?.id === m.id
            ? { ...m, x: m.x + drag.dx, y: m.y + drag.dy }
            : picked && shift
              ? { ...m, x: m.x + shift[0], y: m.y + shift[1] }
              : m
        return (
          <div
            key={m.id}
            data-text-mark={m.id}
            className={`absolute w-max [overflow-wrap:anywhere] ${
              live ? 'pointer-events-auto cursor-move touch-none' : ''
            }`}
            style={{
              ...textBoxStyle(at),
              lineHeight: TEXT_LINE_HEIGHT,
              color: ghost ? '#7a746e' : layerColor(m.layer, look),
              opacity: ghost ? GHOST_OPACITY : 1,
              fontStyle: m.italic ? 'italic' : undefined,
              textShadow: picked
                ? '0 0 0.15em color-mix(in srgb, var(--color-accent) 60%, transparent), 0 0 0.35em color-mix(in srgb, var(--color-accent) 45%, transparent)'
                : undefined,
            }}
            onPointerDown={
              live
                ? (event) => {
                    event.stopPropagation()
                    if (event.button !== 0) return
                    onDrag.start()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    press.current = {
                      x: event.clientX,
                      y: event.clientY,
                      moved: false,
                      dx: 0,
                      dy: 0,
                    }
                  }
                : undefined
            }
            onPointerMove={
              live
                ? (event) => {
                    const p = press.current
                    const page = event.currentTarget.parentElement
                    if (!p || !page?.offsetWidth) return
                    const mx = event.clientX - p.x
                    const my = event.clientY - p.y
                    if (!p.moved && Math.hypot(mx, my) < 8) return
                    p.moved = true
                    const [dx, dy] = rotatedBack(rotation, mx, my)
                    p.dx = dx / page.offsetWidth
                    p.dy = dy / page.offsetHeight
                    onDrag.move(m.id, p.dx, p.dy)
                  }
                : undefined
            }
            onPointerUp={
              live
                ? (event) => {
                    event.stopPropagation()
                    const p = press.current
                    press.current = null
                    if (p) onDrag.end(m, p.dx, p.dy, p.moved)
                  }
                : undefined
            }
            onPointerCancel={
              live
                ? () => {
                    press.current = null
                    onDrag.cancel()
                  }
                : undefined
            }
          >
            {/* Paragraphs (a blank line) sit 0.5em apart — MarkdownText's
                0.5rem, at the mark's own size, so the gap scales with the
                text on every screen, as annotated PDFs draw it. */}
            <MarkText text={m.text} />
          </div>
        )
      })}
      {children}
    </div>
  )
}

// A text mark's words, remembered like a stroke's outline (MarkShape).
const MarkText = memo(function MarkText({ text }: { text: string }) {
  return <MarkdownText className="font-hand! [&_:is(p,ul,ol)]:mb-[0.5em]">{text}</MarkdownText>
})

// One layer of the page's strokes (strokeLayers) over it, in each color for
// the page's look. A highlighter layer's drawing blends as a whole with the page
// beside it. A hidden color's marks stay as a faint gray ghost
// (H2) in Play and Annotate, so hiding never reads as "nothing here" (the
// Layers menu shows them again). The eraser's reach while it's down and
// Select's loop draw on top, in the last layer.
function PageMarks({
  items,
  blend = false,
  live = null,
  eraserAt = null,
  eraserRadius = 0,
  selected = [],
  shift = null,
  lasso = null,
  hidden,
  aspect,
  look,
  rotation = null,
  easeRotation = false,
}: {
  items: LayerItem[]
  // A highlighter layer.
  blend?: boolean
  // The stroke being drawn, over the items.
  live?: StrokeMark | null
  eraserAt?: [number, number] | null
  eraserRadius?: number
  // Select: the selected marks (moved by `shift` mid-drag, as shares of the
  // page) and the loop being drawn.
  selected?: string[]
  shift?: [number, number] | null
  lasso?: [number, number][] | null
  hidden: number[]
  aspect: number
  look: PageLook
  // Rotated with the page (Even Out Pages), eased while it's being adjusted.
  rotation?: DrawnRotation | null
  easeRotation?: boolean
}) {
  const w = MARKS_W
  const h = w / aspect
  // Rotated inside the drawing. Unclipped, since a rotated mark can pass the
  // page's edge.
  const rotating =
    rotation || easeRotation
      ? {
          transform: `rotate(${rotation?.deg ?? 0}deg)`,
          transformBox: 'view-box' as const,
          transformOrigin: `${(rotation?.x ?? 0.5) * 100}% ${(rotation?.y ?? 0.5) * 100}%`,
        }
      : undefined
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`pointer-events-none absolute inset-0 h-full w-full ${rotating ? 'overflow-visible' : ''}`}
      style={{ mixBlendMode: blend ? highlighterBlend(look) : undefined }}
      aria-hidden="true"
    >
      <g
        style={rotating}
        className={
          easeRotation
            ? 'transition-transform duration-200 ease-out motion-reduce:transition-none'
            : undefined
        }
      >
        {items.map(({ mark, part }) => (
          <g
            key={`${mark.id}-${part}`}
            transform={
              shift && selected.includes(mark.id)
                ? `translate(${shift[0] * w} ${shift[1] * h})`
                : undefined
            }
          >
            <MarkShape
              mark={mark}
              part={part}
              ghost={hidden.includes(mark.layer)}
              look={look}
              aspect={aspect}
            />
          </g>
        ))}
        {lasso && lasso.length > 1 && (
          <path
            d={`M${lasso.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join(' L')}`}
            style={{ fill: 'var(--color-accent)', stroke: 'var(--color-accent)' }}
            fillOpacity={0.06}
            strokeWidth={2}
            strokeDasharray="7 5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {live && (
          <MarkShape
            mark={live}
            ghost={hidden.includes(live.layer)}
            look={look}
            aspect={aspect}
            live
          />
        )}
        {eraserAt && (
          <circle
            cx={eraserAt[0] * w}
            cy={eraserAt[1] * h}
            r={eraserRadius * w}
            fill="rgb(122 116 110 / 0.12)"
            stroke="#7a746e"
            strokeWidth={1.5}
          />
        )}
      </g>
    </svg>
  )
}

// One mark, remembered (memo) until something about it changes, so a finished
// stroke's outline is worked out once rather than on every move of the pointer:
// drawing, erasing and dragging all redraw the page's list of marks. A mark is
// never edited in place, so the same mark always looks the same.
const MARKS_W = 1000
// Ghost marks: warm grey at 12% on every page look (tuned in the ghost
// playground, https://claude.ai/artifact/Sjh9udhJz2mLTLuZf2CrSS).
const GHOST_OPACITY = 0.12
const MarkShape = memo(function MarkShape({
  mark: m,
  ghost,
  look,
  aspect,
  live = false,
  part = 'stroke',
}: {
  mark: StrokeMark
  ghost: boolean
  look: PageLook
  aspect: number
  live?: boolean
  // Selected (Select's look 2): a soft accent glow under it.
  part?: LayerItem['part']
}) {
  const w = MARKS_W
  const color = ghost ? '#7a746e' : layerColor(m.layer, look)
  const highlight = m.tool === 'highlighter'
  const d = strokePath(m, w, aspect, !live)
  if (part === 'glow')
    return (
      <path
        d={d}
        style={{ fill: 'var(--color-accent)', stroke: 'var(--color-accent)' }}
        opacity={0.35}
        strokeWidth={10}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    )
  return (
    <path
      d={d}
      fill={color}
      opacity={ghost ? GHOST_OPACITY : highlight ? (look === 'dark' ? 0.55 : 0.42) : 1}
      // Highlighter: multiplied on light pages, screened on dark ones, here
      // with the other highlights in its layer; the layer then blends with
      // the page (strokeLayers).
      style={highlight && !ghost ? { mixBlendMode: highlighterBlend(look) } : undefined}
    />
  )
})

// On screen it's drawn half again as large as the printed page (picked from
// a side-by-side, https://claude.ai/artifact/WRq89mAWk6oVYk4N595MGS, option
// B): print size read small on a stand. Margins and the optical lift stay
// the page's; the column widens to 400pt. Outside the phone layout the
// name and notes instead wrap at half the viewer's width (at most 480px, a
// comfortable line for the capped text however wide the screen), centered — past
// the page's edges where it's narrower, onto the mat, which is white too.
// The Setlist PDF is unchanged.
const PLACEHOLDER_SCALE = 1.5
const PLACEHOLDER_COLUMN = 400
// The text block (and the gaps, diamond and rule in it) never shrinks so
// far that the notes, its smallest text (12pt × 1.08 × 1.5), drop below
// 16px — a short screen (a phone on its side) makes the page tiny. Past
// that floor the whole block grows together; the page's margins don't.
const PLACEHOLDER_MIN_UNIT = 16 / (12 * 1.08 * PLACEHOLDER_SCALE)
// Nor grows past a 32px title (the notes then about 17px): on a big
// portrait screen (a 14" tablet stood up, a page about 920px wide) it
// otherwise grew half again, the title past 50px. Past that cap the block
// stays put in the middle of the larger page.
const PLACEHOLDER_MAX_UNIT = 32 / (24 * PLACEHOLDER_SCALE)
const ps = (n: number) =>
  `calc(${n * PLACEHOLDER_SCALE} * clamp(${PLACEHOLDER_MIN_UNIT}px, ${PAGE_WIDTH} / ${LETTER.w}, ${PLACEHOLDER_MAX_UNIT}px))`
function PlaceholderPage({ entry, wideColumn }: { entry: CustomEntry; wideColumn: boolean }) {
  const column = wideColumn ? 'min(50cqw, 480px)' : pt(PLACEHOLDER_COLUMN)
  const smallCaps = {
    fontSize: ps(11 * 1.08),
    letterSpacing: '0.1em',
    lineHeight: 'normal',
    color: PRINT_FAINT,
  }
  return (
    <div
      className="relative bg-white"
      style={{
        width: PAGE_WIDTH,
        aspectRatio: `${LETTER.w} / ${LETTER.h}`,
      }}
    >
      {/* Optically centered: 72pt margins, lifted 4% of the page height. */}
      <div
        className="absolute flex flex-col items-center justify-center text-center"
        style={{ inset: `${pt(72)} ${pt(72)} ${pt(72 + 2 * 0.04 * LETTER.h)}` }}
      >
        <div className="flex flex-col items-center" style={{ gap: ps(10) }}>
          <span
            aria-hidden="true"
            style={{
              display: 'block',
              width: ps(6),
              height: ps(6),
              background: PRINT_FAINTER,
              transform: 'rotate(45deg)',
              margin: `${ps(3)} 0 ${ps(11)}`,
            }}
          />
          <span className="font-sans uppercase" style={smallCaps}>
            {entry.role}
          </span>
          {/* Upright in the title weight when counted as music, as in the
              Set PDF; italic otherwise. */}
          <span
            className={`font-display ${entry.music ? '' : 'italic'}`}
            style={{
              fontSize: ps(24),
              lineHeight: 1.24,
              color: PRINT_INK,
              width: column,
              fontWeight: entry.music ? 500 : undefined,
            }}
          >
            {entry.name}
          </span>
          {entry.notes && (
            <>
              <span
                aria-hidden="true"
                style={{
                  height: ps(1),
                  width: ps(24),
                  background: PRINT_FAINTER,
                  margin: `${ps(2)} 0`,
                }}
              />
              <p
                className="font-sans"
                style={{
                  fontSize: ps(12 * 1.08),
                  letterSpacing: '0.02em',
                  lineHeight: 1.4,
                  color: PRINT_FAINT,
                  width: column,
                  margin: 0,
                }}
              >
                {entry.notes}
              </p>
            </>
          )}
          {entry.duration && (
            <span className="font-sans uppercase tabular-nums" style={smallCaps}>
              {entry.duration}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function MenuRow({
  icon,
  label,
  trailing,
  onClick,
  soon,
}: {
  icon: ReactNode
  label: string
  trailing?: ReactNode
  onClick?: () => void
  soon?: boolean
}) {
  return (
    <button
      type="button"
      data-hit
      onClick={onClick}
      aria-disabled={soon || undefined}
      className={`${HIT} w-full group/b ${soon ? 'cursor-default text-ink-fainter' : ''}`}
    >
      <span className={`${FACE} ${soon ? '' : FACE_HOVER} w-full justify-start gap-3 px-3`}>
        {icon}
        {label}
        {trailing && <span className="ml-auto text-xs text-ink-faint">{trailing}</span>}
      </span>
    </button>
  )
}

function ZoneOverlay() {
  const back = 'color-mix(in srgb, var(--color-accent) 16%, transparent)'
  const forward = 'color-mix(in srgb, #2f6fb5 16%, transparent)'
  const label =
    'absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper-raised px-2.5 py-1 text-xs font-bold tracking-wider uppercase'
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-y-0 left-0 w-1/3" style={{ background: back }} />
      <div className="absolute top-0 left-1/3 h-1/2 w-1/3" style={{ background: back }} />
      <div className="absolute inset-y-0 right-0 w-1/3" style={{ background: forward }} />
      <div className="absolute bottom-0 left-1/3 h-1/2 w-1/3" style={{ background: forward }} />
      <span className={`${label} top-1/2 left-1/6 text-accent`}>‹ Back</span>
      <span className={`${label} top-1/4 left-1/2 text-accent`}>‹ Back</span>
      <span className={`${label} top-1/2 left-5/6 text-ink`}>Forward ›</span>
      <span className={`${label} top-3/4 left-1/2 text-ink`}>Forward ›</span>
    </div>
  )
}
