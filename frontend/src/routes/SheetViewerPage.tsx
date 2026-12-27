import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowLeft,
  IconArrowRight,
  IconArrowsMinimize,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconCircleCheckFilled,
  IconCircleOff,
  IconClef,
  IconClock,
  IconContrast,
  IconCopy,
  IconTrash,
  IconCrop,
  IconRuler2,
  IconDots,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconGripVertical,
  IconHandFinger,
  IconHeart,
  IconHeartFilled,
  IconNote,
  IconListNumbers,
  IconMetronome,
  IconMinus,
  IconNotebook,
  IconPencil,
  IconAdjustmentsHorizontal,
  IconLink,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerPlayFilled,
  IconPlayerStopFilled,
  IconPlaylist,
  IconPlus,
  IconRefresh,
  IconStack2,
  IconStopwatch,
  IconSun,
  IconWand,
  IconFilePencil,
  IconX,
} from '@tabler/icons-react'
import {
  getAnnotations,
  savePageAnnotations,
  withAnnotations,
  type AnnotationPages,
} from '../api/annotations'
import { startDownload } from '../lib/download'
import { ApiError } from '../api/client'
import { getConfig } from '../api/config'
import {
  getPracticed,
  getPracticeList,
  removeFromPracticeList,
  reorderPracticeList,
  refreshAfterPracticed,
  setPracticed,
  type PracticedState,
  type PracticeListEntry,
} from '../api/practiceList'
import { getSetlist } from '../api/setlists'
import type { EvenOut, SetlistPieceSummary } from '../api/types'
import { listPracticeStatuses } from '../api/lookups'
import {
  DEFAULT_PRACTICE_SETTINGS,
  getPiece,
  getPieceFileUrl,
  getPiecePageUrl,
  getPieceThumbnailUrl,
  getPracticeSettings,
  preparePiecePages,
  savePracticeSettings,
  setPiecePracticeStatus,
  setPieceSkippedPages,
  resetPieceTrims,
  setPieceTrims,
  setPieceEvenOut,
  setPieceUserNotes,
  updatePiece,
  type PracticeSettings,
} from '../api/pieces'
import { ManagePagesModal } from '../components/ManagePagesModal'
import { holdWhileZoomed } from '../lib/pinchZoom'
import { loadToolMemory, saveToolMemory } from '../lib/sheetViewerToolMemory'
import {
  getUserSettings,
  type MetronomeShow,
  TURN_GUARD_DEFAULT,
  updateUserSettings,
  type UserSettings,
} from '../api/userSettings'
import { InfoTooltip } from '../components/InfoTooltip'
import { PageMarks, TextMarks } from '../components/SheetViewerAnnotations'
import { TrimFrame } from '../components/SheetViewerTrimFrame'
import { RULER_WIDTH, StaffRulerOverlay } from '../components/SheetViewerStaffRuler'
import { EvenOutPanel, LevelLines } from '../components/SheetViewerEvenOut'
import { drawPage, type RotatedPage } from '../lib/drawPage'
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
  placeTrimmedInCell,
  sameFrame,
  trimExtent,
  trimmedAspect,
  type TrimBox,
} from '../lib/sheetViewerTrim'
import { MarkdownText } from '../components/MarkdownText'
import { PracticeStatusKeyIcon } from '../components/PracticeStatusIcon'
import { Toggle } from '../components/Toggle'
import { useAnchoredPanel } from '../hooks/useAnchorRect'
import { useThumbnailVersion } from '../hooks/useThumbnailVersion'
import { useLabelsThatFit } from '../hooks/useLabelsThatFit'
import { useNoPageScroll } from '../hooks/useNoPageScroll'
import { useKeepScreenAwake } from '../hooks/useKeepScreenAwake'
import { useNoContextMenu } from '../hooks/useNoContextMenu'
import { useToday } from '../hooks/useToday'
import { stageTurn, type StagePoint } from '../lib/sheetViewerGestures'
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
import { takeTip } from '../lib/sheetViewerTips'
import {
  describeChange,
  LAYER_COLORS,
  layerColor,
  layerLabelColor,
  LIFT_GAP,
  SIZE_NAMES,
  sizesOf,
  sizeValue,
  textBoxStyle,
  TOOL_START,
  TOOLS,
  TOOLS_DONE_WORD_MIN_WIDTH,
  TOOLS_INLINE_MIN_WIDTH,
  TOOLS_ALL_RIGHT_MIN_WIDTH,
  TOOLS_ROW_RIGHT_MIN_WIDTH,
  DUPLICATE_STEP_PX,
  SELECT_BAR_ROOM_PX,
  SELECT_GRAB_PX,
  SELECT_PAD_PX,
  SELECT_TAP_PX,
  SELECT_TAP_REACH_PX,
  type ColorTool,
  type PageLook,
  type Size,
  type TextEdit,
  type Tool,
} from '../lib/sheetViewerTools'
import { hasPermission, useAuth } from '../lib/AuthContext'
import { pieceToWriteRequest } from '../lib/pieceToWriteRequest'
import { COMMAND_KEY, type ShortcutSection } from '../lib/shortcuts'
import { Shortcuts } from '../components/Shortcuts'
import { ShortcutHelp } from '../components/ShortcutHelp'
import { isAnyModalOpen } from '../components/Modal'
import { canFullscreen, toggleFullscreen } from '../lib/fullscreen'
import { sortPracticeStatuses } from '../lib/practiceStatusOrder'
import { useDarkScoresSync, useThemeSync } from '../lib/theme'
import { usePageTitle } from '../lib/usePageTitle'
import { MarkdownHint } from '../components/MarkdownHint'
import {
  fitPages,
  groupSpreads,
  pagesShown,
  shownRange,
  SPREAD_GAP,
  turnTarget,
} from '../lib/sheetViewerSpreads'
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
import { cancelImageOnUnmount } from '../lib/cancelImageOnUnmount'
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

// The Sheet Viewer (design doc §13; plan phases in memory): a full-screen
// mode for reading a piece — the score, and a toolbar that's always there.
// Built from /mockup/sheet-viewer (SheetViewerMockup.tsx), which stays the
// design's reference. Phases 9–10 of its plan: real pages, turning (tap
// zones, swipes, pedal keys, debounced), the clock, photo filters and the
// edge margin, and Info — your notes, practice status and the piece's
// details — with the notes bar. Settings are saved: the clock's per account,
// the page's look and the notes bar per piece. Annotate (phase 18): pen,
// highlighter, text and eraser, in six colors that can be hidden per piece,
// with undo across the session, each account's marks saved page by page.
//
// Every control's hit area is 48×48: a 48px button around a smaller drawn
// face. Each carries data-hit for frontend/scripts/check-hit-areas.mjs.

const HIT = 'relative flex h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center'
const FACE =
  'flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-[10px] whitespace-nowrap'
// The hover fill follows the surface: paper-hover on the toolbar and in
// menus. Each surface sets --sv-hover.
const FACE_HOVER = 'group-hover/b:bg-(--sv-hover)'

const PHOTO_WIDTH = 320

// Photo controls: discrete steps, never live-dragged values.
const PHOTO_STEP = 10
const PHOTO_MIN = 50
const PHOTO_MAX = 150
// A burst of changes (stepping brightness) is saved once, this long after
// the last.
const SAVE_DELAY_MS = 400

const INFO_WIDTH = 380
// The metronome's panel, and the lists of tempo markings and subdivisions
// it opens.
const METRONOME_WIDTH = 320
const MARKS_WIDTH = 220
const NOTES_WIDTH = 240
// How much wider the metronome button is with its beat or tempo showing
// (measured in Chromium).
const METRONOME_BEAT_EXTRA = 24
const METRONOME_TEMPO_EXTRA = 33
const METRONOME_SHOW: [MetronomeShow, string][] = [
  ['beat', 'Beat'],
  ['tempo', 'Tempo'],
  ['icon', 'Icon only'],
]
// Fitting the toolbar's right-hand group (see fits): the page cyclers'
// width (two 48pt buttons around the page count), the divider before
// Annotate with its margins, the labeled Annotate button, the clock
// button's usual width until it's measured, and the five tools that can
// move into ⋯ (Practice Notes, Metronome, Theory reference, Photo filters,
// Info).
const CYCLERS_WIDTH = 173
// Sliding, the strip of pages moves a page at a time (instant with Reduce
// Motion).
const SLIDE_CLASS = 'transition-transform duration-200 ease-out motion-reduce:transition-none'
// A page joining the preload window as a slide starts waits this long, so
// its drawing never competes with the slide.
const SLIDE_SETTLE_MS = 250
// With Reduce Motion, the quick fade that stands in for a slide.
const SLIDE_FADE_MS = 160
const SEPARATOR_WIDTH = 9
const ANNOTATE_LABELED_WIDTH = 126
const CLOCK_WIDTH_GUESS = 129
// Practice Notes, Metronome, Theory reference and Display. (Info opens from
// the title.)
const TOOL_COUNT = 4
const QUEUE_WIDTH = 380
// A piece counts as practiced today once this long has been spent on it in
// the viewer, across visits in a session.
const PRACTICED_MS = 30_000
// Notes are broad strokes and a practice log; markings on the music belong
// in Annotate.
const EMPTY_NOTES =
  'Nothing yet. Big picture notes go here: what to remember about this piece, or a log of how practice is going. Markings on the music can be made in Annotate mode.'

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60)
  return `${m}:${String(seconds % 60).padStart(2, '0')}`
}
// The notes bar shows the first line, Markdown and all.
function firstLine(markdown: string) {
  return (markdown.split('\n').find((l) => l.trim()) ?? '').trim()
}

// A turn in the same direction within the user's double-turn guard (User
// Settings › Sheet Viewer, 500ms by default) of the last one is ignored — an
// accidental double tap or a bouncing pedal — with a "Double-turn ignored"
// pill, so it's clear the press registered; the opposite direction always
// fires, and every turn resets both.
const CLOSE_CONFIRM_MS = 3000
const HINT_MS = 1800
// A Letter page's height, for the staff size until the page is in.
const LETTER_MM = 279.4
// How long a page may take before "Preparing page…" shows, so a page that's
// already rendered never flashes it.
const SLOW_PAGE_MS = 300
// An undo or redo of a change on another page turns there first, then
// applies it this long after the page shows, so you see it happen — or
// after UNDO_WAIT_MS if the page never shows.
const UNDO_TURN_MS = 450
const UNDO_WAIT_MS = 10_000
// Page-turner pedals pair as keyboards sending this fixed set; no remapping.
const BACK_KEYS = ['ArrowLeft', 'ArrowUp', 'PageUp']
const FORWARD_KEYS = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter']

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

// The theme and Dark Mode Scores as <html> has them right now — they can
// change while the viewer is open (a "system" theme following the device).
function subscribeRootAttributes(callback: () => void) {
  const observer = new MutationObserver(callback)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-dark-scores'],
  })
  return () => observer.disconnect()
}
function useRootTheme() {
  const dark = useSyncExternalStore(
    subscribeRootAttributes,
    () => document.documentElement.dataset.theme === 'dark',
  )
  const darkScores = useSyncExternalStore(subscribeRootAttributes, () =>
    document.documentElement.hasAttribute('data-dark-scores'),
  )
  return { dark, darkScores }
}

/** The clock and stopwatch readouts, in the app's time figures
 * (`time-figures`: Atkinson Hyperlegible Next, tabular, spaced) at the
 * button's 500 weight (400, the durations' weight, read too thin here), so the time never shifts as it ticks. Its
 * colons sit on the baseline, so each is raised 0.09em — centered on the
 * figures' height, measured from the font's own outlines. */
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
// The stopwatch always shows seconds — without them it sits at 00:00 for its
// first minute and reads as broken.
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

// No title tooltips on the viewer's controls: once Chrome on the Mac shows
// one, it keeps the plain arrow cursor while tooltip mode lasts, and a
// toolbar of touching buttons never lets it reset — so the hand cursor
// vanished across the whole bar. Each control keeps its aria-label.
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

/** A faint, tappable "coming soon" button — the app's InfoTooltip treatment.
 * Sits where the real control will go, so its place is already familiar. */
function SoonButton({
  label,
  message,
  children,
  faceClassName = '',
  inset,
}: {
  label: string
  message: string
  children: ReactNode
  faceClassName?: string
  /** As HitButton's: a wide face stays 4px inside its tap area. */
  inset?: boolean
}) {
  return (
    <span data-hit className={HIT}>
      <InfoTooltip
        message={message}
        ariaLabel={label}
        showPointerCursor={false}
        triggerClassName={`flex h-12 min-w-12 items-center justify-center text-ink-fainter ${inset ? 'px-1' : ''}`}
      >
        <span className={`${FACE} ${faceClassName}`}>{children}</span>
      </InfoTooltip>
    </span>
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

// A Piece Preparation step (S2): its number in a circle (a tick once done)
// on the line joining the steps, its name, and its status. Without onClick
// it isn't built yet, and greys.
function PrepStep({
  n,
  label,
  hint,
  done,
  trailing,
  onClick,
  start,
  last,
}: {
  n: number
  label: string
  /** What the step does, in a line under its name (set A of
   * https://claude.ai/artifact/KKcuLswt46QnoS1JZunrmj). */
  hint: string
  done: boolean
  trailing: string
  onClick?: () => void
  start?: boolean
  /** The last step draws no line down to the next. */
  last?: boolean
}) {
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
          <span className={`text-xs leading-snug ${onClick ? 'text-ink-muted' : ''}`}>{hint}</span>
        </span>
      </span>
    </button>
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

// The Sheet Viewer's switch row (design D): label first, lined up with the
// icon rows' text (12px padding + 20px icon + 10px gap), the 44×26 switch at
// the right edge; the whole 48pt row flips it.
function SwitchRow({
  label,
  checked,
  onChange,
  disabled,
  indent = true,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  // Lined up with icon rows' text, or flush with the panel's own text
  // where no row above has an icon.
  indent?: boolean
}) {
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

function StepperRow({
  label,
  Icon,
  value,
  onChange,
}: {
  label: string
  Icon: typeof IconSun
  value: number
  onChange: (v: number) => void
}) {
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

type ClockMode = 'clock' | 'stopwatch'

// A session: what the viewer plays through. A piece on its own; the
// Practice List (from the sidebar, or Play on a piece that's on it, opened
// at that piece); or a setlist (Play Set), whose custom entries show as
// placeholder pages. The viewer below shows one item at a time, remounted
// per item; what has to carry across items lives here.
type QueueItem =
  | {
      kind: 'piece'
      key: string
      id: number
      title: string
      credit: string
      pageCount: number
      // Its role in a setlist (Prelude…), shown before the credit.
      role?: string | null
    }
  | {
      kind: 'custom'
      key: string
      name: string
      role: string | null
      notes: string | null
      durationSeconds: number | null
      // Counted as music: its name is set like a piece title.
      music: boolean
    }
// Where an item opens: its first or last page, or a given page (an undo
// that turns back to another piece).
type StartPage = 'first' | 'last' | number

interface Session {
  kind: 'piece' | 'list' | 'setlist'
  /** The queue's title: "Practice List", or the setlist's name. */
  title: string
  items: QueueItem[]
  /** The item showing, or -1 (a piece on its own; an empty list). */
  index: number
  goTo: (index: number, page: StartPage, hint?: string) => void
  /** Where Exit goes when the viewer wasn't opened from inside the app. */
  exitTo: string
  /** Practice List only: each piece's mark for today, and its edits. */
  marks?: Record<number, boolean | null>
  onMark?: (pieceId: number, practiced: boolean) => void
  onRemove?: (pieceId: number) => void
  onReorder?: (pieceIds: number[]) => void
  shared: SessionShared
}

// Kept across items: the stopwatch keeps running, the double-turn guard
// still catches a double tap at a piece's end, and time on a piece adds up
// toward "practiced" across visits.
interface SessionShared {
  swStart: number | null
  swAcc: number
  setSwStart: (v: number | null) => void
  setSwAcc: (v: number) => void
  /** False when a turn repeats the last one's direction within guardMs
   * (the double-turn guard); otherwise records it. */
  allowTurn: (dir: -1 | 1, guardMs: number) => boolean
  /** Time spent on a piece so far this session, and adding to it. */
  spentOn: (pieceId: number) => number
  addSpent: (pieceId: number, ms: number) => void
  hint: string | null
  annotations: AnnotationSession
}

// Annotate's session-long state, which outlives each item's viewer: the
// mode, the picked tool and each tool's color and size, every visited
// piece's marks (as loaded, then as edited), the undo history, and saving.
// A page is saved whole, shortly after its last change, and when the
// viewer closes or the app goes to the background.
interface AnnotationSession {
  mode: 'play' | 'annotate'
  setMode: (mode: 'play' | 'annotate') => void
  tool: Tool | null
  setTool: (tool: Tool | null) => void
  toolStyle: Record<ColorTool, { color: number; size: Size }>
  setToolStyle: (style: Record<ColorTool, { color: number; size: Size }>) => void
  eraserSize: Size
  setEraserSize: (size: Size) => void
  /** Marks by piece id, then page; a piece not loaded yet is missing. */
  pages: Record<number, AnnotationPages>
  load: (pieceId: number) => void
  update: (pieceId: number, page: number, change: (marks: Mark[]) => Mark[]) => void
  history: { done: MarkChange[]; undone: MarkChange[] }
  record: (change: MarkChange) => void
  /** Undoes (or redoes) the last change, wherever it was. */
  apply: (direction: 'undo' | 'redo') => void
  /** A step handed to the item it turns to, applied once its page shows. */
  pending: { key: string; direction: 'undo' | 'redo' } | null
  setPending: (step: { key: string; direction: 'undo' | 'redo' } | null) => void
  /** Where a failed load or save is reported: the item showing. */
  setNotify: (notify: (text: string) => void) => void
  /** Saves every change still waiting, now; true once all of them (and any
   * save already on its way) have landed. */
  saveNow: () => Promise<boolean>
}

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

// Annotate's last-used colors and sizes start where this device left them
// (lib/sheetViewerToolMemory.ts), not from the defaults each session.
const TOOL_MEMORY_START = {
  toolStyle: TOOL_START,
  eraserSize: 'L' as Size,
  lastDrawTool: 'pen' as ColorTool,
}

function useAnnotationSession(): AnnotationSession {
  const [mode, setMode] = useState<'play' | 'annotate'>('play')
  const [tool, setTool] = useState<Tool | null>(null)
  const [toolStyle, setToolStyle] = useState(() => loadToolMemory(TOOL_MEMORY_START).toolStyle)
  const [eraserSize, setEraserSize] = useState(() => loadToolMemory(TOOL_MEMORY_START).eraserSize)
  useEffect(() => saveToolMemory({ toolStyle, eraserSize }), [toolStyle, eraserSize])
  const [pages, setPages] = useState<Record<number, AnnotationPages>>({})
  const [history, setHistory] = useState<{ done: MarkChange[]; undone: MarkChange[] }>({
    done: [],
    undone: [],
  })
  const [pending, setPending] = useState<{ key: string; direction: 'undo' | 'redo' } | null>(null)
  // Mirrors of the two states, read by saves and by steps applied from a
  // timer, which mustn't see an older render's copy.
  const pagesRef = useRef(pages)
  const historyRef = useRef(history)
  const loading = useRef(new Set<number>())
  const unsaved = useRef(new Set<string>())
  const saveTimer = useRef<number | undefined>(undefined)
  // The saves on their way, and whether they all landed.
  const inFlight = useRef<Promise<boolean>>(Promise.resolve(true))
  const notify = useRef<(text: string) => void>(() => {})
  function setAllPages(next: Record<number, AnnotationPages>) {
    pagesRef.current = next
    setPages(next)
  }
  function load(pieceId: number) {
    if (pagesRef.current[pieceId] || loading.current.has(pieceId)) return
    loading.current.add(pieceId)
    getAnnotations(pieceId)
      .then((loaded) => setAllPages({ ...pagesRef.current, [pieceId]: loaded }))
      .catch(() => {
        loading.current.delete(pieceId)
        notify.current('Couldn’t load your marks')
      })
  }
  function flush() {
    window.clearTimeout(saveTimer.current)
    const keys = [...unsaved.current]
    unsaved.current.clear()
    const saves = keys.map((key) => {
      const [pieceId, page] = key.split(':').map(Number)
      return savePageAnnotations(pieceId, page, pagesRef.current[pieceId]?.[page] ?? []).then(
        () => true,
        () => {
          notify.current('Couldn’t save your marks')
          return false
        },
      )
    })
    const before = inFlight.current.then(() => true)
    inFlight.current = Promise.all([before, ...saves]).then((done) => done.every(Boolean))
    return inFlight.current
  }
  function update(pieceId: number, page: number, change: (marks: Mark[]) => Mark[]) {
    const piece = pagesRef.current[pieceId] ?? {}
    setAllPages({ ...pagesRef.current, [pieceId]: { ...piece, [page]: change(piece[page] ?? []) } })
    unsaved.current.add(`${pieceId}:${page}`)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(flush, SAVE_DELAY_MS)
  }
  function setAllHistory(next: { done: MarkChange[]; undone: MarkChange[] }) {
    historyRef.current = next
    setHistory(next)
  }
  function record(change: MarkChange) {
    setAllHistory({ done: [...historyRef.current.done, change], undone: [] })
  }
  function apply(direction: 'undo' | 'redo') {
    const h = historyRef.current
    const change = (direction === 'undo' ? h.done : h.undone).at(-1)
    if (!change) return
    const [pieceId, page] = change.key.split(':').map(Number)
    update(pieceId, page, (marks) => applyChange(marks, change, direction))
    setAllHistory(
      direction === 'undo'
        ? { done: h.done.slice(0, -1), undone: [...h.undone, change] }
        : { done: [...h.done, change], undone: h.undone.slice(0, -1) },
    )
  }
  // Closing the viewer, or the app going to the background, saves at once.
  const flushRef = useRef(flush)
  useEffect(() => {
    flushRef.current = flush
  })
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushRef.current()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      flushRef.current()
    }
  }, [])
  return {
    mode,
    setMode,
    tool,
    setTool,
    toolStyle,
    setToolStyle,
    eraserSize,
    setEraserSize,
    pages,
    load,
    update,
    history,
    record,
    apply,
    pending,
    setPending,
    setNotify: (fn) => {
      notify.current = fn
    },
    saveNow: flush,
  }
}

function useSessionShared(hint: string | null): SessionShared {
  const [swStart, setSwStart] = useState<number | null>(null)
  const [swAcc, setSwAcc] = useState(0)
  const lastTurn = useRef({ dir: 0, at: 0 })
  const spent = useRef(new Map<number, number>())
  function allowTurn(dir: -1 | 1, guardMs: number) {
    const t = performance.now()
    if (dir === lastTurn.current.dir && t - lastTurn.current.at < guardMs) return false
    lastTurn.current = { dir, at: t }
    return true
  }
  function spentOn(pieceId: number) {
    return spent.current.get(pieceId) ?? 0
  }
  function addSpent(pieceId: number, ms: number) {
    spent.current.set(pieceId, spentOn(pieceId) + ms)
  }
  const annotations = useAnnotationSession()
  // The screen stays awake for the whole session, from item to item
  // (User Settings › Sheet Viewer › Keep the screen awake).
  const { data: settings } = useQuery({ queryKey: ['user-settings'], queryFn: getUserSettings })
  useKeepScreenAwake(settings?.keepAwake ?? true)
  return { swStart, swAcc, setSwStart, setSwAcc, allowTurn, spentOn, addSpent, hint, annotations }
}

function pieceItem(piece: SetlistPieceSummary, key: string, role?: string | null): QueueItem {
  return {
    kind: 'piece',
    key,
    role,
    id: piece.id,
    title: piece.title,
    credit: [
      ...piece.composer.map((p) => p.name),
      ...piece.arranger.map((p) => `arr. ${p.name}`),
    ].join(', '),
    pageCount: piece.pageCount,
  }
}

/** /pieces/:id/play. The whole viewer needs the `practice` permission;
 * without it (a link followed, a typed address) it goes back to the piece.
 * A piece on your Practice List opens the list at that piece. */
export function SheetViewerPage() {
  const { id } = useParams()
  const me = useAuth()
  const pieceId = Number(id)
  if (!Number.isInteger(pieceId) || pieceId < 1) return <Navigate to="/" replace />
  if (!hasPermission(me, 'practice')) return <Navigate to={`/pieces/${pieceId}`} replace />
  return <PieceOrListSession key={pieceId} pieceId={pieceId} />
}

/** /practice-list/play — the Practice List from the top (the Practice
 * Dashboard's Practice button); opened straight from an address, it exits
 * to the dashboard. */
export function PracticeListPlayPage() {
  const me = useAuth()
  if (!hasPermission(me, 'practice')) return <Navigate to="/" replace />
  return <ListSession startId={null} exitTo="/practice" />
}

/** /setlists/:id/play — Play set: the setlist in its order, for this
 * session only (the Practice List is left alone). */
export function SetlistPlayPage() {
  const { id } = useParams()
  const me = useAuth()
  const setlistId = Number(id)
  if (!Number.isInteger(setlistId) || setlistId < 1) return <Navigate to="/" replace />
  if (!hasPermission(me, 'practice')) return <Navigate to={`/setlists/${setlistId}`} replace />
  return <SetlistSession key={setlistId} setlistId={setlistId} />
}

function PieceOrListSession({ pieceId }: { pieceId: number }) {
  const day = useToday()
  const { data: entries, isError } = useQuery({
    queryKey: ['practice-list', day],
    queryFn: () => getPracticeList(day),
  })
  const [hint, setHint] = useState<string | null>(null)
  // Once opened as the list it stays the list, so taking this piece off the
  // list in the queue moves to the piece before it (ListSession's onRemove)
  // rather than dropping out to the piece alone.
  const [asList, setAsList] = useState(false)
  const shared = useSessionShared(hint)
  if (!entries && !isError) return <div className="fixed inset-0 bg-paper" />
  const onList = entries?.some((e) => e.piece.id === pieceId) ?? false
  if (onList && !asList) setAsList(true)
  if (onList || asList) return <ListSession startId={pieceId} exitTo={`/pieces/${pieceId}`} />
  const item: QueueItem = {
    kind: 'piece',
    key: `p:${pieceId}`,
    id: pieceId,
    title: '',
    credit: '',
    pageCount: 1,
  }
  const session: Session = {
    kind: 'piece',
    title: '',
    items: [],
    index: -1,
    goTo: (_index, _page, next) => setHint(next ?? null),
    exitTo: `/pieces/${pieceId}`,
    shared,
  }
  return <SheetViewer key={item.key} item={item} startPage="first" session={session} />
}

function ListSession({ startId, exitTo }: { startId: number | null; exitTo: string }) {
  const day = useToday()
  const queryClient = useQueryClient()
  const listKey = ['practice-list', day]
  const { data: entries, isError } = useQuery({
    queryKey: listKey,
    queryFn: () => getPracticeList(day),
  })
  const [current, setCurrent] = useState<{ id: number | null; page: StartPage }>({
    id: startId,
    page: 'first',
  })
  const [hint, setHint] = useState<string | null>(null)
  const shared = useSessionShared(hint)

  if (!entries && !isError) return <div className="fixed inset-0 bg-paper" />
  const list = entries ?? []
  const items = list.map((e) => pieceItem(e.piece, `p:${e.piece.id}`))
  // The sidebar's entry starts at the top. A piece taken off the list in the
  // queue while showing gives way to the one before it (onRemove); taken off
  // anywhere else, to the top.
  let index = items.findIndex((i) => i.kind === 'piece' && i.id === current.id)
  if (index < 0 && items.length) index = 0

  function updateList(change: (entries: PracticeListEntry[]) => PracticeListEntry[]) {
    queryClient.setQueryData<PracticeListEntry[]>(listKey, (old) => change(old ?? []))
  }
  function failed(message: string) {
    setHint(message)
    queryClient.invalidateQueries({ queryKey: ['practice-list'] })
  }
  const session: Session = {
    kind: 'list',
    title: 'Practice List',
    items,
    index,
    goTo: (i, page, next) => {
      const item = items[i]
      if (item?.kind !== 'piece') return
      setCurrent({ id: item.id, page })
      setHint(next ?? null)
    },
    exitTo,
    marks: Object.fromEntries(list.map((e) => [e.piece.id, e.practiced])),
    onMark: (pieceId, practiced) => {
      updateList((old) => old.map((e) => (e.piece.id === pieceId ? { ...e, practiced } : e)))
      queryClient.setQueryData<PracticedState>(['practiced', pieceId, day], (old) => ({
        practiced,
        lastPracticed: practiced ? day : (old?.lastPracticed ?? null),
      }))
      setPracticed(pieceId, day, practiced)
        .then((result) => {
          queryClient.invalidateQueries({ queryKey: ['practiced', pieceId] })
          refreshAfterPracticed(queryClient, pieceId, result)
        })
        .catch(() => failed('Couldn’t save the mark'))
    },
    onRemove: (pieceId) => {
      if (pieceId === current.id) {
        // The open piece: open the one before it (the next, if it was first).
        const at = list.findIndex((e) => e.piece.id === pieceId)
        const neighbor = list[at - 1] ?? list[at + 1]
        setCurrent({ id: neighbor?.piece.id ?? null, page: 'first' })
      }
      updateList((old) => old.filter((e) => e.piece.id !== pieceId))
      removeFromPracticeList(pieceId).catch(() => failed('Couldn’t remove that piece'))
    },
    onReorder: (pieceIds) => {
      updateList((old) => pieceIds.flatMap((id) => old.filter((e) => e.piece.id === id)))
      reorderPracticeList(pieceIds).catch(() => failed('Couldn’t save the new order'))
    },
    shared,
  }
  const item = index >= 0 ? items[index] : null
  return (
    <SheetViewer
      key={item?.key ?? 'empty'}
      item={item}
      startPage={current.page}
      session={session}
    />
  )
}

function SetlistSession({ setlistId }: { setlistId: number }) {
  const { data: setlist, error } = useQuery({
    queryKey: ['setlist', setlistId],
    queryFn: () => getSetlist(setlistId),
  })
  const [current, setCurrent] = useState<{ index: number; page: StartPage }>({
    index: 0,
    page: 'first',
  })
  const [hint, setHint] = useState<string | null>(null)
  const shared = useSessionShared(hint)
  if (!setlist && !error) return <div className="fixed inset-0 bg-paper" />
  const items: QueueItem[] = (setlist?.entries ?? []).map((e) =>
    e.kind === 'piece' && e.piece
      ? pieceItem(e.piece, `e:${e.id}`, e.role)
      : {
          kind: 'custom',
          key: `e:${e.id}`,
          name: e.customName ?? '',
          role: e.role,
          notes: e.description ?? null,
          durationSeconds: e.customDurationSeconds ?? null,
          music: !!e.customCountsAsMusic,
        },
  )
  const index = items.length ? Math.min(current.index, items.length - 1) : -1
  const session: Session = {
    kind: 'setlist',
    title: setlist?.name ?? 'Setlist',
    items,
    index,
    goTo: (i, page, next) => {
      setCurrent({ index: i, page })
      setHint(next ?? null)
    },
    exitTo: `/setlists/${setlistId}`,
    shared,
  }
  const item = index >= 0 ? items[index] : null
  return (
    <SheetViewer
      key={item?.key ?? 'empty'}
      item={item}
      startPage={current.page}
      session={session}
    />
  )
}

function SheetViewer({
  item,
  startPage,
  session,
}: {
  item: QueueItem | null
  startPage: StartPage
  session: Session
}) {
  const pieceId = item?.kind === 'piece' ? item.id : null
  const custom = item?.kind === 'custom' ? item : null
  // Nothing here scrolls: no page bounce, no browser pull-to-refresh.
  useNoPageScroll()
  useNoContextMenu()
  const navigate = useNavigate()
  const width = useWindowWidth()
  // Pinch-zoomed in, the score pans instead of turning: taps and swipes
  // on it do nothing (the pedal keys and the toolbar still turn).
  // The current page's full 300ppi image also lies over its screen-size
  // drawing then, so zoomed detail stays sharp.
  const zoomed = usePinchZoomed()
  // The clock button's width as drawn (seconds, a stopwatch's hours and the
  // clock face all change it), for fitting the toolbar. Watched through the
  // element itself, a new one whenever the toolbar changes layout; a
  // detached one measures 0.
  const clockAnchorRef = useRef<HTMLDivElement>(null)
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
  // Outside AppShell, so the viewer keeps the theme in step itself.
  const { data: settings } = useQuery({ queryKey: ['user-settings'], queryFn: getUserSettings })
  // What the metronome's button shows beside its icon (per user), and how
  // much wider that makes it: it's the second tool, so the fit counts it
  // once Metronome is in the row.
  const metroShow: MetronomeShow = settings?.metronomeShow ?? 'icon'
  const metroExtra =
    custom || metroShow === 'icon'
      ? 0
      : metroShow === 'beat'
        ? METRONOME_BEAT_EXTRA
        : METRONOME_TEMPO_EXTRA
  // Phones, and any window too narrow for the one-row toolbar even with its
  // right-hand group at its most compact (the clock, ⋯ and Annotate's
  // icon), take two rows.
  const half = (width - 8 - CYCLERS_WIDTH) / 2
  const oneRowFits = clockWidth + SEPARATOR_WIDTH + 2 * 48 <= half
  const tier = width < 640 || !oneRowFits ? 'phone' : 'wide'
  // The toolbar's right-hand group, in one order at every width: Clock,
  // Practice Notes, Metronome, Theory reference, Display, then ⋯ (only when
  // something is in it) and Annotate; Info opens from the title. As the
  // window narrows, Annotate drops its label first; then the tools move into
  // ⋯ from the right end (Display first, Practice Notes last), keeping their
  // order there. The clock stays. Sized from the clock's measured width, so
  // its seconds or a stopwatch never push the group into the centered page
  // cyclers. On phones Practice Notes stays in the first row, the rest in ⋯.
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

  useThemeSync()
  useDarkScoresSync(settings?.darkModeScores)
  const { dark, darkScores } = useRootTheme()

  const {
    data: piece,
    error: pieceError,
    refetch: refetchPiece,
  } = useQuery({
    queryKey: ['piece', pieceId],
    queryFn: () => getPiece(pieceId as number),
    enabled: pieceId !== null,
  })
  const { data: config } = useQuery({ queryKey: ['config'], queryFn: getConfig })
  usePageTitle(custom ? custom.name : piece?.title)
  const pageCount = custom ? 1 : (piece?.pageCount ?? 1)
  const pageVersion =
    piece && config ? `${piece.fileHash.slice(0, 16)}.${config.pagesVersion}` : undefined

  // Opening the piece starts rendering all its pages, so the ones ahead are
  // ready before they're turned to. Its failure only means each page
  // renders as it's asked for.
  useEffect(() => {
    if (pieceId !== null) preparePiecePages(pieceId).catch(() => {})
  }, [pieceId])

  // Arriving backward from the next item starts on this one's last page,
  // known once the piece has loaded.
  const [pageState, setPage] = useState<number | 'last'>(
    startPage === 'last' ? 'last' : startPage === 'first' ? 1 : startPage,
  )
  // Manage Pages: the piece runs from its first shown page to its last;
  // Display's Show skipped pages brings the rest back for this visit (the
  // viewer remounts per item, so it's off again on the next). The counter
  // counts from `first`, so the viewer's page 1 is the first shown page.
  const [showSkipped, setShowSkipped] = useState(false)
  const skippedCount = custom || !piece ? 0 : piece.skipStart + piece.skipEnd
  const range =
    custom || !piece || showSkipped
      ? { first: 1, last: pageCount }
      : shownRange(pageCount, piece.skipStart, piece.skipEnd)
  const shownCount = range.last - range.first + 1
  const viewerNumber = (n: number) => n - range.first + 1
  // Piece Preparation's Trim Margins (S2 and Trim mode B of
  // https://claude.ai/artifact/3mpmGQfJggWhAUPXV5nNVg; lib/sheetViewerTrim.ts):
  // the piece's frames by page (shared by everyone, set with edit), and the
  // frames being edited while the Trim mode is open. Its advice shows until
  // the first drag. After Piece Preparation's Reset the frames are kept
  // (savedTrims, where the Trim mode starts) but switched off (trims).
  const savedTrims: Record<number, TrimBox> = {}
  if (!custom && piece)
    for (const t of piece.pageTrims ?? [])
      savedTrims[t.page] = { left: t.left, top: t.top, right: t.right, bottom: t.bottom }
  const trims = piece?.pageTrimsOff ? {} : savedTrims
  const [trimDraft, setTrimDraft] = useState<Record<number, TrimBox> | null>(null)
  const [trimAdvice, setTrimAdvice] = useState(false)
  // The page whose frame was just set by hand (offered to all pages), and how
  // far Auto all pages has got.
  const [trimOffer, setTrimOffer] = useState<number | null>(null)
  const [autoTrimming, setAutoTrimming] = useState<{ done: number; total: number } | null>(null)
  const trimming = trimDraft !== null
  // Even Out Pages (S1 and M3 of
  // https://claude.ai/artifact/8Y17Ajmff4JToSMJCPzgFc;
  // lib/sheetViewerEvenOut.ts): how far each of the piece's pages is rotated
  // and how large its notes are (shared by everyone, set with edit), and
  // the settings being made while its mode is open.
  const evenOut: EvenOut = {
    rotations: (!custom && piece?.pageRotations) || {},
    sizes: (!custom && piece?.noteSizes) || NO_NOTE_SIZES,
  }
  const noteSizes = evenOut.sizes
  const [evenDraft, setEvenDraft] = useState<EvenOut | null>(null)
  // Where the ruler sits on each page.
  const [rulers, setRulers] = useState<Record<number, StaffRuler>>({})
  // Its advice shows until the first change.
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
  // Either Piece Preparation mode: one page, the edge margin on, the
  // piece's own pages only, no letter keys.
  const preparing = trimming || evening
  // `page` is the file's page number, kept inside the range: opening at
  // page 1 lands on the first shown page, at 'last' on the last.
  const page = Math.min(
    Math.max(pageState === 'last' ? range.last : pageState, range.first),
    range.last,
  )
  // Per page URL: its finished drawing (PageDrawing); failed to load. A
  // retry bumps attempt, which remounts the failed page.
  const [ready, setReady] = useState<Record<string, HTMLCanvasElement>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [attempt, setAttempt] = useState(0)
  // An empty Practice List opens with its queue showing what to do.
  const [menu, setMenu] = useState<
    | 'clock'
    | 'more'
    | 'photo'
    | 'info'
    | 'notes'
    | 'metronome'
    | 'queue'
    | 'layers'
    | 'size'
    | 'style'
    | null
  >(session.kind === 'list' && !item ? 'queue' : null)
  const [closeArmed, setCloseArmed] = useState(false)
  // A pill the session handed over (moving to the next item shows its
  // name), shown on arrival.
  const [hint, setHint] = useState<{ text: string; id: number } | null>(() =>
    session.shared.hint ? { text: session.shared.hint, id: 1 } : null,
  )
  const queryClient = useQueryClient()
  const hintTimer = useRef<number | undefined>(undefined)
  useEffect(() => {
    hintTimer.current = window.setTimeout(() => setHint(null), HINT_MS)
  }, [])
  // A short-lived pill over the page (a guarded turn, a failed save).
  function flash(text: string, ms = HINT_MS) {
    window.clearTimeout(hintTimer.current)
    // A new id each time, so a pill replacing one still showing restarts.
    setHint((current) => ({ text, id: (current?.id ?? 0) + 1 }))
    hintTimer.current = window.setTimeout(() => setHint(null), ms)
  }

  // The clock's settings follow the user to every piece (user_settings),
  // saved as they change.
  const clockOn = settings?.clockShown ?? true
  const clockMode: ClockMode = settings?.clockMode ?? 'clock'
  const showSeconds = settings?.clockSeconds ?? false
  function setClock(
    change: Partial<Pick<UserSettings, 'clockShown' | 'clockMode' | 'clockSeconds'>>,
  ) {
    if (!settings) return
    const next = { ...settings, ...change }
    queryClient.setQueryData(['user-settings'], next)
    updateUserSettings(next).catch(() => {
      flash('Couldn’t save the clock setting')
      queryClient.invalidateQueries({ queryKey: ['user-settings'] })
    })
  }
  const setClockOn = (clockShown: boolean) => setClock({ clockShown })
  const setClockMode = (mode: ClockMode) => setClock({ clockMode: mode })
  const setShowSeconds = (clockSeconds: boolean) => setClock({ clockSeconds })

  // The page's look and the notes bar are kept per piece: shown at once,
  // saved shortly after the last change. Its own cache key, outside
  // ['piece', id], so a refresh of the piece never overwrites a change
  // that's still waiting to be saved.
  const practiceKey = ['practice-settings', pieceId]
  const { data: practice = DEFAULT_PRACTICE_SETTINGS } = useQuery({
    queryKey: practiceKey,
    queryFn: () => getPracticeSettings(pieceId as number),
    enabled: pieceId !== null,
  })
  // A piece whose banner the user hasn't set follows User Settings' "Show
  // practice notes as banner"; switching it here sets it for this piece.
  const notesBarShown = practice.notesBarShown ?? settings?.notesBarDefault ?? false
  const pendingPractice = useRef<PracticeSettings | null>(null)
  const practiceTimer = useRef<number | undefined>(undefined)
  const flushPractice = useRef(() => {})
  useEffect(() => {
    flushPractice.current = () => {
      window.clearTimeout(practiceTimer.current)
      const next = pendingPractice.current
      pendingPractice.current = null
      if (next && pieceId !== null)
        savePracticeSettings(pieceId, next).catch(() => {
          flash('Couldn’t save this piece’s settings')
          queryClient.invalidateQueries({ queryKey: ['practice-settings', pieceId] })
        })
    }
  })
  // Leaving the viewer saves anything still waiting.
  useEffect(() => () => flushPractice.current(), [])
  // Built on the cached copy, not this render's: a held − or + on the
  // metronome changes it again from a timer, before a re-render.
  function setPractice(change: Partial<PracticeSettings>) {
    const next = {
      ...(queryClient.getQueryData<PracticeSettings>(practiceKey) ?? practice),
      ...change,
    }
    queryClient.setQueryData(practiceKey, next)
    pendingPractice.current = next
    window.clearTimeout(practiceTimer.current)
    practiceTimer.current = window.setTimeout(() => flushPractice.current(), SAVE_DELAY_MS)
  }
  const photo = practice

  // The metronome (design A5 of
  // https://claude.ai/artifact/FqYsh6YjuaqHNeFBzmuqZD, subdivisions as B
  // with C's dots of https://claude.ai/artifact/1ueVX73wWrosYCdRbVCftG).
  // Its tempo, beats and subdivision are this piece's practice setting,
  // starting from the piece's own BPM and beats per measure until changed.
  // It plays for this item only: moving on unmounts this viewer, which
  // stops it.
  const metro = practice.metronome ?? seedMetronome(piece ?? {})
  const metroEngine = useRef<MetronomeEngine | null>(null)
  const [metroPlaying, setMetroPlaying] = useState(false)
  const [metroBeat, setMetroBeat] = useState(-1)
  // The click within the beat (0 for the beat itself), for the tiles' dots.
  const [metroClick, setMetroClick] = useState(-1)
  const [swing, setSwing] = useState(false)
  const reducedMotion = usePrefersReducedMotion()
  // Beat or Tempo puts text beside the button's icon at all times: the
  // tempo, or the beat playing now (a dash while it's stopped).
  const metroText =
    custom || metroShow === 'icon'
      ? null
      : metroShow === 'tempo'
        ? String(metro.bpm)
        : metroPlaying && metroBeat >= 0
          ? String(metroBeat + 1)
          : '\u2013'
  // A piece with no tempo of its own says where it started, until it's set.
  const metroHint =
    piece && piece.bpm == null && !practice.metronome
      ? 'No tempo on this piece: 100 BPM, 4 beats'
      : null
  function changeMetro(update: (m: MetronomeSettings) => MetronomeSettings) {
    if (pieceId === null) return
    const current = queryClient.getQueryData<PracticeSettings>(practiceKey) ?? practice
    setPractice({ metronome: update(current.metronome ?? seedMetronome(piece ?? {})) })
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
    if (custom || pieceId === null) return
    if (metroPlaying) {
      metroEngine.current?.stop()
      setMetroPlaying(false)
      return
    }
    metroEngine.current ??= new MetronomeEngine()
    metroEngine.current.start(metro, (beat, click) => {
      setMetroClick(click)
      if (click > 0) return
      setMetroBeat(beat)
      setSwing((on) => !on)
    })
    setMetroBeat(-1)
    setMetroClick(-1)
    setMetroPlaying(true)
  }
  // A change while it plays applies from the next click.
  useEffect(() => {
    if (metroPlaying) metroEngine.current?.update(metro)
  }, [metro, metroPlaying])
  // Leaving the item (or the viewer) stops it.
  useEffect(() => () => metroEngine.current?.stop(), [])
  function setMetroShow(metronomeShow: MetronomeShow) {
    if (!settings) return
    const next = { ...settings, metronomeShow }
    queryClient.setQueryData(['user-settings'], next)
    updateUserSettings(next).catch(() => {
      flash('Couldn’t save the metronome setting')
      queryClient.invalidateQueries({ queryKey: ['user-settings'] })
    })
  }
  // The stopwatch belongs to the session, so it keeps running across items.
  const { swStart, swAcc, setSwStart, setSwAcc } = session.shared
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [])
  const readout =
    clockMode === 'stopwatch'
      ? stopwatchText(swAcc + (swStart !== null ? Math.max(0, now - swStart) : 0))
      : (showSeconds ? clockFormatSeconds : clockFormat).format(now)

  const setPhoto = setPractice
  // With Dark Mode Scores on, the page is already inverted, so Invert shows
  // as on and locked, and the user's own invert is set aside (not cleared)
  // until Dark Mode Scores is off again.
  const invertLocked = dark && darkScores
  // The theme's own treatment sits underneath, never shown as a setting: the
  // dark theme's 85% dim, or Dark Mode Scores' invert — then the user's
  // filters on top, so their values stay relative to the theme. On the page
  // and its mat together, so an invert doesn't leave a white frame.
  const scoreFilter =
    [
      dark ? (darkScores ? 'invert(0.95) hue-rotate(180deg)' : 'brightness(0.85)') : '',
      photo.brightness !== 100 ? `brightness(${photo.brightness / 100})` : '',
      photo.contrast !== 100 ? `contrast(${photo.contrast / 100})` : '',
      photo.grayscale ? 'grayscale(1)' : '',
      // A full invert, deliberately unlike Dark Mode Scores' invert(0.95):
      // a light-theme Invert reaches true black, where Dark Mode Scores
      // stops at near-black (#0d0d0d). Matching the two is an open question.
      photo.invert && !invertLocked ? 'invert(1) hue-rotate(180deg)' : '',
    ]
      .filter(Boolean)
      .join(' ') || 'none'
  const photoChanged =
    photo.brightness !== 100 || photo.contrast !== 100 || photo.grayscale || photo.invert

  // The score area's size, for drawing each page at screen size. Measured
  // whole pixels, so a redraw only follows a real change (rotation, the edge
  // margin).
  const [stageBox, setStageBox] = useState<{ w: number; h: number } | null>(null)
  function measureStage(el: HTMLDivElement | null) {
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width)
      const h = Math.round(entry.contentRect.height)
      setStageBox((box) => (box && box.w === w && box.h === h ? box : { w, h }))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }

  // More pages on bigger screens (https://claude.ai/artifact/J9T8zCieMcc82cRqRJXKFD,
  // lib/sheetViewerSpreads.ts): as many as fit by fitPages' two rules,
  // unless Display's Pages is One; turned by spread (links, page 1 alone)
  // or slid a page at a time. A piece's own Pages and Turn win over User
  // Settings' defaults. `page` is the first page on screen.
  const layoutPages = practice.pages ?? settings?.sheetViewerPages ?? 'auto'
  const layoutTurn = practice.turn ?? settings?.sheetViewerTurn ?? 'spread'
  // The piece's page shape, from its first drawing (they're drawn at the
  // size it decides, so it can't wait for the page on screen).
  const [fitAspect, setFitAspect] = useState(8.5 / 11)
  // Trimmed (unless you show the original pages), every shown page is drawn
  // at the one scale the frames' extent sets — the widest frame's width,
  // the tallest's height — each frame centered in its cell; pages fit and
  // spread in that trimmed shape, parted by the edge margin's width.
  const shownTrims = Array.from(
    { length: shownCount },
    (_, i) => trims[range.first + i] ?? FULL_PAGE,
  )
  const trimmedCount = shownTrims.filter(isTrimmed).length
  const prepared = Object.keys(trims).length > 0
  const showOriginal = practice.showOriginal ?? true
  const trimView = prepared && !showOriginal && !preparing
  // How a page is drawn rotated (Even Out Pages): about its frame's middle
  // when trimmed, and about its own while evening out.
  const rotationOf = (p: number): DrawnRotation | null =>
    evenDraft
      ? rotationAbout(FULL_PAGE, evenDraft.rotations[p] ?? 0)
      : trimView
        ? rotationAbout(trims[p] ?? FULL_PAGE, evenOut.rotations[p] ?? 0)
        : null
  // The part of the page its frame covers once rotated.
  const rotatedFrame = (p: number) =>
    roomForRotation(trims[p] ?? FULL_PAGE, evenOut.rotations[p] ?? 0, fitAspect)
  // Even Out Pages draws a page with smaller notes larger, so every page's
  // notes come out one size; the page that grows most sets the extent.
  const shownScales = noteScales(
    noteSizes,
    shownTrims.map((_, i) => range.first + i),
  )
  const scaleOf = (p: number) => shownScales[p - range.first] ?? 1
  const extent = trimExtent(
    shownTrims.map((_, i) => rotatedFrame(range.first + i)),
    shownScales,
  )
  const slotAspect = trimView ? trimmedAspect(fitAspect, extent) : fitAspect
  const pageGap = trimView ? TRIMMED_GAP : SPREAD_GAP
  const fit = fitPages(
    { width: stageBox?.w ?? 0, height: stageBox?.h ?? 0 },
    slotAspect,
    custom ? 1 : shownCount,
    pageGap,
  )
  // The Trim mode shows one page at a time.
  const perScreen = custom || layoutPages === 'one' || preparing ? 1 : fit.count
  const sliding = layoutTurn === 'slide' && perScreen > 1
  const spreads = groupSpreads(
    range.last,
    perScreen,
    practice.firstAlone,
    new Set(practice.links),
    range.first,
  )
  const shownFor = (first: number) =>
    pagesShown(first, range.last, perScreen, sliding, spreads, range.first)
  const shown = shownFor(page)
  function windowFor(first: number) {
    const on = shownFor(first)
    const pages: number[] = []
    for (let p = on[0] - perScreen; p <= on[on.length - 1] + 2 * perScreen; p++)
      if (p >= range.first && p <= range.last) pages.push(p)
    return pages
  }
  const pageUrl = (p: number) => getPiecePageUrl(pieceId ?? 0, p, pageVersion)
  // Each page on screen sits in a cell of whole pixels, drawn at the cell's
  // size and centered in it (ShownPage); one page's cell is the whole area.
  const cells = (() => {
    if (!stageBox) return null
    const W = stageBox.w
    const H = stageBox.h
    if (perScreen === 1) return { width: W, height: H, step: 0, lead: 0, across: true }
    const across = fit.axis === 'row'
    const pageW = Math.floor(fit.width)
    const pageH = Math.floor(pageW / slotAspect)
    const width = across ? pageW : W
    const height = across ? H : pageH
    const step = (across ? width : height) + pageGap
    const span = perScreen * (across ? width : height) + (perScreen - 1) * pageGap
    return { width, height, step, lead: Math.floor(((across ? W : H) - span) / 2), across }
  })()
  const cellAt = (slot: number): CSSProperties | undefined =>
    cells === null
      ? undefined
      : {
          width: cells.width,
          height: cells.height,
          left: cells.across ? cells.lead + slot * cells.step : 0,
          top: cells.across ? 0 : cells.lead + slot * cells.step,
        }
  // A trimmed page in its cell: its frame clipped out of the whole page,
  // drawn that much larger. The page and its marks each sit in one, so they
  // stay in register.
  const trimPlace = (p: number) =>
    trimView && cells
      ? placeTrimmedInCell(
          { width: cells.width, height: cells.height },
          rotatedFrame(p),
          extent,
          fitAspect,
          scaleOf(p),
        )
      : null
  const inTrim = (p: number, child: ReactNode) => {
    const t = trimPlace(p)
    return t ? (
      <div data-trim-clip className="absolute overflow-hidden" style={t.clip}>
        <div className="absolute" style={t.page}>
          {child}
        </div>
      </div>
    ) : (
      child
    )
  }
  // The pages drawn on screen and each one's slot: sliding, every page near
  // the screen on one strip that moves; by spread, the spread's pages, a
  // short one placed like a book (first in the piece on the right, last on
  // the left).
  const onScreen: [number, number][] = sliding
    ? windowFor(page)
        .filter((p) => p >= shown[0] - 1 && p <= shown[shown.length - 1] + 1)
        .map((p) => [p, p - 1])
    : shown.map((p, i) => [
        p,
        i +
          (shown.length < perScreen && shown[0] === spreads[0]?.[0] ? perScreen - shown.length : 0),
      ])
  const stripShift =
    sliding && cells
      ? `translate${cells.across ? 'X' : 'Y'}(${-(shown[0] - 1) * cells.step}px)`
      : undefined
  // With Reduce Motion a slide is instant (motion-reduce on the strip), so
  // the pages fade in quickly instead, still showing the turn without
  // moving (an opacity change, which the slide's own reason to skip
  // doesn't cover). Not on the first showing, only on a turn.
  const firstShown = shown[0]
  const lastFirstShown = useRef(firstShown)
  useLayoutEffect(() => {
    if (lastFirstShown.current === firstShown) return
    lastFirstShown.current = firstShown
    if (!sliding || !reducedMotion) return
    document.querySelectorAll<HTMLElement>('[data-slide-strip]').forEach((strip) =>
      strip.animate([{ opacity: 0.35 }, { opacity: 1 }], {
        duration: SLIDE_FADE_MS,
        easing: 'ease-out',
      }),
    )
  }, [firstShown, sliding, reducedMotion])
  // Annotate marks the page on screen you touch, which stays the marked
  // one until you touch another or turn it away.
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
  const layoutIdle = screenIdle ?? (layoutPages === 'one' ? 'Showing one page at a time.' : null)
  // Display's Keep pages together page, in place of the panel's own.
  const [displaySub, setDisplaySub] = useState(false)
  function openDisplay(open: boolean) {
    setDisplaySub(false)
    setMenu(open ? 'photo' : null)
  }
  const thumbVersion = useThumbnailVersion()

  // Shows a page of this item (a turn, or an undo turning back).
  function showPage(next: number) {
    setPage(next)
    // An undo turning to a skipped page shows the skipped pages.
    if (piece && !custom) {
      const r = shownRange(pageCount, piece.skipStart, piece.skipEnd)
      if (next < r.first || next > r.last) setShowSkipped(true)
    }
    if (pieceId === null) return
    // Pages leaving the preload window unmount; drop their "ready" so one
    // that comes back shows only once it's decoded again.
    const keep = new Set(windowFor(next).map(pageUrl))
    setReady((r) => Object.fromEntries(Object.entries(r).filter(([url]) => keep.has(url))))
  }

  // Annotate (plan phases 11–18, built from the mockup). The mode, the
  // tools and the undo history belong to the session (useAnnotationSession),
  // so they carry on into the next item. Marks are the account's own, saved
  // a page at a time; hidden colors are kept per piece. A custom setlist
  // entry has nothing to annotate.
  const annot = session.shared.annotations
  const annotating = annot.mode === 'annotate' && !custom
  const { tool, toolStyle, eraserSize, setToolStyle, setEraserSize } = annot
  const eraserRadius = sizeValue('eraser', eraserSize) / 200
  const hiddenLayers = LAYER_COLORS.map((_, i) => i).filter((i) => practice.hiddenColors & (1 << i))
  function setHiddenLayers(layers: number[]) {
    setPractice({ hiddenColors: layers.reduce((mask, l) => mask | (1 << l), 0) })
  }
  const ghostsOn = settings?.ghostMarks ?? true
  // The page's look, for the colors: inverted (Dark Mode Scores or the
  // photo panel's Invert), the dark theme's dimmed page, or white.
  const pageLook: PageLook = invertLocked || photo.invert ? 'dark' : dark ? 'dim' : 'light'
  useEffect(() => {
    if (pieceId !== null) annot.load(pieceId)
  }, [pieceId, annot])
  useEffect(() => {
    annot.setNotify(flash)
  })
  const loadedPages = pieceId !== null ? annot.pages[pieceId] : undefined
  // Info's Download PDF + Annotations (title bar, beside Close): the piece's
  // PDF with these marks as real annotations, hidden colors left out. It
  // saves any change still waiting first, so a mark just drawn is in it.
  // Faded, with its reason on a tap, when there's nothing to export;
  // hidden without the download permission.
  const me = useAuth()
  const canDownload = hasPermission(me, 'download')
  const canEdit = hasPermission(me, 'edit')
  // Manage Pages, opened from Display.
  const [managePagesOpen, setManagePagesOpen] = useState(false)
  const skippedPagesMutation = useMutation({
    mutationFn: ({ start, end }: { start: number; end: number }) =>
      setPieceSkippedPages(pieceId as number, start, end),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['setlists'] })
      queryClient.invalidateQueries({ queryKey: ['setlist'] })
    },
  })
  // Trim Margins' frames, saved for everyone on Done (and Reset).
  const trimsMutation = useMutation({
    mutationFn: (frames: Record<number, TrimBox>) =>
      setPieceTrims(
        pieceId as number,
        Object.entries(frames).map(([page, box]) => ({ page: Number(page), ...box })),
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
    },
  })
  // The Trim mode (design B): its own bar in place of the toolbar, the page
  // whole with its frame on it; turning works as usual, within the piece.
  // It starts from the piece's frames; Done saves, Cancel drops the edits.
  function enterTrim() {
    if (pieceId === null || custom || !canEdit) return
    if (annotating) leaveAnnotate()
    setMenu(null)
    setTrimDraft({ ...savedTrims })
    setTrimOffer(null)
    setTrimAdvice(true)
  }
  // Counts the automatic runs, so one still going when the mode closes is
  // dropped.
  const trimRun = useRef(0)
  function cancelTrim() {
    trimRun.current++
    setAutoTrimming(null)
    setTrimDraft(null)
  }
  function finishTrim() {
    if (!trimDraft || trimsMutation.isPending) return
    trimRun.current++
    const kept = Object.fromEntries(
      Object.entries(trimDraft).filter(([, box]) => isTrimmed(box)),
    ) as Record<number, TrimBox>
    // Doing a step turns your own Show original pages off, so you see it.
    const done = () => {
      setTrimDraft(null)
      if (Object.keys(kept).length) {
        if (showOriginal) setPractice({ showOriginal: false })
        flash('Pages trimmed')
      } else flash('No pages trimmed')
    }
    if (!piece?.pageTrimsOff && JSON.stringify(kept) === JSON.stringify(trims)) {
      done()
      return
    }
    trimsMutation.mutate(kept, { onSuccess: done, onError: () => flash('Couldn’t save the trims') })
  }
  // The frame on the page in the Trim mode, and its helpers.
  const trimPage = shown[0]
  const trimBox = trimDraft?.[trimPage] ?? FULL_PAGE
  function setTrimBox(box: TrimBox) {
    if (!trimDraft) return
    setTrimAdvice(false)
    setTrimOffer(null)
    const rest = { ...trimDraft }
    delete rest[trimPage]
    setTrimDraft(isTrimmed(box) ? { ...trimDraft, [trimPage]: box } : rest)
  }
  function trimLikePrevious() {
    if (!trimDraft || trimPage <= range.first) return
    setTrimBox(trimDraft[trimPage - 1] ?? FULL_PAGE)
    flash(`Same as page ${viewerNumber(trimPage - 1)}`)
  }
  // The frame just set by hand, given to every page (offered once a drag
  // ends, as Even Out Pages offers a size).
  function giveFrameToAllPages() {
    if (!trimDraft) return
    const all = { ...trimDraft }
    for (let n = range.first; n <= range.last; n++) {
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
  const trimDraftRef = useRef(trimDraft)
  useLayoutEffect(() => {
    trimDraftRef.current = trimDraft
  })
  async function autoTrimPages(pages: number[]) {
    if (!trimDraft || pieceId === null || !piece || autoTrimming) return
    const version = thumbVersion(piece.fileHash)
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
            found[n] = await autoTrimImage(
              getPieceThumbnailUrl(pieceId, n, version),
              before[n] ?? FULL_PAGE,
            )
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
  // rotation and size. Done saves the settings for everyone, Cancel drops them.
  const evenDraftRef = useRef(evenDraft)
  useLayoutEffect(() => {
    evenDraftRef.current = evenDraft
  })
  // Counts the automatic runs, so one still going when the mode closes is
  // dropped.
  const measureRun = useRef(0)
  const levelTimer = useRef(0)
  function enterEvenOut() {
    if (pieceId === null || custom || !canEdit || !prepared) return
    if (annotating) leaveAnnotate()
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
  const evenOutMutation = useMutation({
    mutationFn: (settings: EvenOut) => setPieceEvenOut(pieceId as number, settings),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
    },
  })
  function finishEvenOut() {
    if (!evenDraft || measuring || evenOutMutation.isPending) return
    const kept = tidyEvenOut(evenDraft)
    const nothing = kept.sizes.all === null && !Object.keys(kept.rotations).length
    const done = () => {
      leaveEvenOut()
      if (nothing) {
        flash('Nothing to even out')
        return
      }
      if (showOriginal) setPractice({ showOriginal: false })
      flash('Pages evened out')
    }
    if (JSON.stringify(kept) === JSON.stringify(evenOut)) {
      done()
      return
    }
    evenOutMutation.mutate(kept, {
      onSuccess: done,
      onError: () => flash('Couldn’t save the changes'),
    })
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
    if (pieceId === null || !piece || measuring) return
    const version = thumbVersion(piece.fileHash)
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
            found[n] = await measurePageImage(getPieceThumbnailUrl(pieceId, n, version))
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

  const evenDone = noteSizes.all !== null || Object.keys(evenOut.rotations).length > 0
  // Piece Preparation's Reset undoes Trim onward (skipped pages stay), on a
  // second tap, and turns your Show original pages back on. The frames are
  // kept for the Trim mode to start from.
  const resetMutation = useMutation({
    mutationFn: () => resetPieceTrims(pieceId as number),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
    },
  })
  const [resetArmed, setResetArmed] = useState(false)
  const resetTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(resetTimer.current), [])
  function pressReset() {
    window.clearTimeout(resetTimer.current)
    if (!resetArmed) {
      setResetArmed(true)
      resetTimer.current = window.setTimeout(() => setResetArmed(false), CLOSE_CONFIRM_MS)
      return
    }
    setResetArmed(false)
    resetMutation.mutate(undefined, {
      onSuccess: () => {
        if (!showOriginal) setPractice({ showOriginal: true })
        flash('Piece Preparation reset')
      },
      onError: () => flash('Couldn’t reset Piece Preparation'),
    })
  }
  const pieceMarks = Object.values(loadedPages ?? {}).flat()
  // Sliding, which layers of strokes (strokeLayers) any page of the piece
  // draws; none by spread.
  const slideLayers = useMemo(() => {
    const used: boolean[] = []
    if (!sliding) return used
    const hidden = LAYER_COLORS.map((_, i) => i).filter((i) => practice.hiddenColors & (1 << i))
    for (const marks of Object.values(loadedPages ?? {}))
      strokeLayers(marks, fitAspect, { hidden }).forEach((items, i) => {
        used[i] ||= items.length > 0
      })
    return used
  }, [sliding, loadedPages, practice.hiddenColors, fitAspect])
  const exportHidden = pieceMarks.filter((m) => hiddenLayers.includes(m.layer)).length
  const exportShown = pieceMarks.length - exportHidden
  const exportBlocked = !loadedPages
    ? 'Still loading your marks'
    : exportShown > 0
      ? null
      : exportHidden > 0
        ? 'Your marks here are all in hidden colors'
        : 'No annotations on this piece yet'
  async function downloadAnnotated() {
    if (pieceId === null) return
    if (exportBlocked) {
      flash(exportBlocked)
      return
    }
    if (!(await annot.saveNow())) return
    startDownload(withAnnotations(getPieceFileUrl(pieceId)))
    flash(
      exportHidden ? 'Downloading, hidden colors left out' : 'Downloading with your annotations',
    )
  }
  const pageKey = `${pieceId}:${markPage}`
  const pageMarks = loadedPages?.[markPage] ?? []
  const marksFor = (key: string) => {
    const [pid, pg] = key.split(':').map(Number)
    return annot.pages[pid]?.[pg] ?? []
  }
  const updateKey = (key: string, change: (marks: Mark[]) => Mark[]) => {
    const [pid, pg] = key.split(':').map(Number)
    annot.update(pid, pg, change)
  }

  function tip(id: string, text: string) {
    if (takeTip(id)) flash(text)
  }
  function enterAnnotate() {
    annot.setMode('annotate')
    // A tool is always picked in Annotate — the drawing tool last used —
    // and only ever switched; leaving Annotate is how it's put down.
    annot.setTool(lastDrawTool)
    setMenu(null)
    tip('annotate', 'Annotate: draw on the page; turn with the arrows or a pedal')
  }
  function leaveAnnotate() {
    finishText()
    clearSelection()
    annot.setMode('play')
    annot.setTool(null)
    setMenu(null)
    tip('play', 'Play: taps turn pages')
  }
  // A tool is never put down in Annotate, only switched: tapping the picked
  // one again opens its color and size, as the circle beside it does.
  // The drawing tool last picked (Pen, Highlighter or Text), for the zoomed
  // Annotate bar's tool button.
  const [lastDrawTool, setLastDrawTool] = useState<ColorTool>(() =>
    tool && tool !== 'eraser' && tool !== 'select'
      ? tool
      : loadToolMemory(TOOL_MEMORY_START).lastDrawTool,
  )
  if (tool && tool !== 'eraser' && tool !== 'select' && tool !== lastDrawTool) setLastDrawTool(tool)
  useEffect(() => saveToolMemory({ lastDrawTool }), [lastDrawTool])

  function pickTool(key: Tool) {
    if (tool !== key) {
      finishText()
      clearSelection()
      annot.setTool(key)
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

  // Marking. Strokes go through perfect-freehand (lib/sheetViewerMarks.ts)
  // with an Apple Pencil's real pressure, or pressure simulated from speed
  // for a finger or mouse. Every point is a share of the page.
  const pageBoxRef = useRef<HTMLDivElement>(null)
  // The marked page's drawing, once it's ready: its shape is the page's.
  const drawingNow = ready[getPiecePageUrl(pieceId ?? 0, markPage, pageVersion)]
  const pageAspect = drawingNow
    ? Number(drawingNow.dataset.cssWidth) / Number(drawingNow.dataset.cssHeight)
    : 8.5 / 11
  const [live, setLive] = useState<StrokeMark | null>(null)
  const [eraserAt, setEraserAt] = useState<[number, number] | null>(null)
  const marking = useRef<{ id: number; type: string } | null>(null)
  const liveRef = useRef<StrokeMark | null>(null)
  // Where the pointer is, while a pen stroke without a stylus is drawn.
  const mouseRaw = useRef<[number, number] | null>(null)
  const erasing = useRef<{
    key: string
    before: Mark[]
    removed: Set<string>
    last: [number, number]
    textBoxes: Map<string, PageBox>
  } | null>(null)
  // Marks are only made once the page's saved marks are in, so a load can't
  // replace them.
  function markTool() {
    if (!annotating || pieceId === null || !loadedPages || !drawingNow) return null
    return tool === 'pen' || tool === 'highlighter' || tool === 'eraser' ? tool : null
  }
  function pagePoint(event: { clientX: number; clientY: number }): [number, number] | null {
    const box = pageBoxRef.current?.getBoundingClientRect()
    if (!box?.width) return null
    return pointOnRotated(box, rotationOf(markPage), event.clientX, event.clientY)
  }
  // A new mark's id: unique on the page, and across devices editing it.
  // getRandomValues, not randomUUID: randomUUID only exists over HTTPS, and
  // Sonneck is usually reached over plain HTTP on the local network.
  function newMarkId() {
    return Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('')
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
        before: pageMarks,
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
    // A pen stroke without a stylus is eased as it's drawn (easeMousePoint)
    // and saved with its own pressures; the raw pointer is kept for where
    // it lifts.
    const eased = t === 'pen' && event.pointerType !== 'pen'
    mouseRaw.current = eased ? p : null
    const mark: StrokeMark = {
      id: newMarkId(),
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
  // whole marks only; a hidden color's marks are never erased.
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
    updateKey(e.key, (marks) => marks.filter((m) => !ids.has(m.id)))
  }
  function finishMark(event: React.PointerEvent<HTMLDivElement>) {
    if (marking.current?.id !== event.pointerId) return false
    marking.current = null
    const e = erasing.current
    if (e) {
      erasing.current = null
      setEraserAt(null)
      const removed = removedSince(e.before, e.removed)
      if (removed.length) annot.record({ key: e.key, added: [], removed })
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
      // Trimmed, a stroke is cut at the frame's edge: no mark is made where
      // the trim hides it.
      const added: StrokeMark[] = trimView
        ? clipStroke(mark.points, trims[markPage] ?? FULL_PAGE).map((points, i) => ({
            ...mark,
            id: i ? `${mark.id}-${i}` : mark.id,
            points,
          }))
        : [mark]
      if (!added.length) return true
      updateKey(pageKey, (marks) => [...marks, ...added])
      annot.record({ key: pageKey, added, removed: [] })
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
      updateKey(e.key, () => e.before)
    }
  }

  // Select (the lasso; action bar A and look 2 of
  // https://claude.ai/artifact/JY84LH3NnTLwv3T7MKYcZh). A loop takes every
  // visible mark it touches (crosses or encloses); a tap takes the topmost
  // one under it, or clears; a drag that starts on the selection moves it,
  // kept on the page. A floating bar over the selection recolors,
  // duplicates or deletes it. Each is one undo step, saved like any change.
  // The selection lives on the marked page and goes with a page turn,
  // another tool, leaving Annotate, or an Undo or Redo. Its text marks'
  // drawn boxes are kept with it (measured when it's made, moved with it),
  // since a text's size is only known from the page.
  const [selection, setSelection] = useState<{
    key: string
    ids: string[]
    boxes: Map<string, PageBox>
  } | null>(null)
  const [lasso, setLasso] = useState<[number, number][] | null>(null)
  const [selectDrag, setSelectDrag] = useState<[number, number] | null>(null)
  const [selectColors, setSelectColors] = useState(false)
  if (selection && (selection.key !== pageKey || tool !== 'select' || !annotating))
    setSelection(null)
  const visibleMark = (m: Mark) => !hiddenLayers.includes(m.layer)
  const selectedIds =
    selection && selection.key === pageKey && tool === 'select' && annotating
      ? selection.ids.filter((id) => pageMarks.some((m) => m.id === id && visibleMark(m)))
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
  // Like markTool: only once the page's saved marks are in.
  function selectTool() {
    return annotating && pieceId !== null && !!loadedPages && !!drawingNow && tool === 'select'
  }
  function clearSelection() {
    setSelection(null)
    setSelectColors(false)
    setSelectDrag(null)
  }
  // Pixels to page shares of its width.
  function pxToPage(px: number) {
    const w = pageBoxRef.current?.getBoundingClientRect().width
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
      pageMarks.filter((m) => selectedIds.includes(m.id)),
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
      Math.hypot(event.clientX - sel.startClient[0], event.clientY - sel.startClient[1]) >
        SELECT_TAP_PX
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
    if (sel.drag && sel.moved) {
      const p = pagePoint(event)
      const [dx, dy] = p ? clampMove(sel.drag, p[0] - sel.start[0], p[1] - sel.start[1]) : [0, 0]
      if ((dx || dy) && selection) {
        replaceSelection((m) => offsetMark(m, dx, dy), 'move')
        setSelection({ ...selection, boxes: shiftBoxes(selection.boxes, selectedIds, dx, dy) })
      }
      return true
    }
    if (!sel.moved) {
      // A tap: the topmost visible mark under it, or nothing.
      const hit = markAt(
        pageMarks,
        sel.start,
        pxToPage(SELECT_TAP_REACH_PX),
        pageAspect,
        sel.textBoxes,
        visibleMark,
      )
      setSelection(hit ? { key: pageKey, ids: [hit.id], boxes: sel.textBoxes } : null)
      return true
    }
    const ids = pageMarks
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
    return pageMarks
      .map((mark, index) => ({ mark, index }))
      .filter((r) => selectedIds.includes(r.mark.id))
  }
  // Apply a change to this page (saved shortly after) and keep it for Undo.
  function applySelectChange(change: MarkChange) {
    updateKey(change.key, (marks) => applyChange(marks, change, 'redo'))
    annot.record(change)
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
    const added = picked.map((m) => ({ ...offsetMark(m, dx, dy), id: newMarkId() }))
    applySelectChange({ key: pageKey, added, removed: [], what: 'duplicate' })
    const boxes = new Map(selection?.boxes)
    picked.forEach((m, i) => {
      const b = boxes.get(m.id)
      if (b) boxes.set(added[i].id, shiftBox(b, dx, dy))
    })
    setSelection({ key: pageKey, ids: added.map((m) => m.id), boxes })
  }
  // Select's look (2): a soft accent glow on the selected marks and a dashed
  // box around them, both following a drag; its action bar (A) floats over
  // the box — under it near the top of the page (or a trimmed page's
  // frame) — and hides while dragging.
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
  const selectionMarks = (box: PageBox, pageHeight: number) => {
    const frameTop = trimView ? (trims[markPage] ?? FULL_PAGE).top : 0
    const below = (box.top - frameTop) * pageHeight < SELECT_BAR_ROOM_PX
    const dot =
      selectLayers.length === 1
        ? layerColor(selectLayers[0], pageLook)
        : `conic-gradient(${LAYER_COLORS.map((c, i) => `${c[pageLook]} ${i * 60}deg ${(i + 1) * 60}deg`).join(', ')})`
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-lg border-2 border-dashed border-accent bg-accent/5"
          style={{
            left: `calc(${box.left * 100}% - ${SELECT_PAD_PX}px)`,
            top: `calc(${box.top * 100}% - ${SELECT_PAD_PX}px)`,
            width: `calc(${(box.right - box.left) * 100}% + ${2 * SELECT_PAD_PX}px)`,
            height: `calc(${(box.bottom - box.top) * 100}% + ${2 * SELECT_PAD_PX}px)`,
          }}
        />
        {!selectDrag && (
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
        )}
      </>
    )
  }

  // Text marks. One text field stays mounted while the Text tool is picked,
  // so a tap can move it into place and focus it inside the tap itself:
  // iPad Safari raises the keyboard only for a focus made in the user's own
  // gesture. Return starts a new line; a tap anywhere else, another tool or
  // a page turn finishes the box; finished empty, it adds nothing (or
  // removes the mark it edited). Each finished box is one undo step.
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null)
  const [lift, setLift] = useState(0)
  const [textDrag, setTextDrag] = useState<{ id: string; dx: number; dy: number } | null>(null)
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
    if (!loadedPages) return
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
    updateKey(key, (prev) => {
      const next = [...prev]
      const at = original ? next.findIndex((m) => m.id === original.id) : -1
      if (at >= 0) {
        if (mark) next[at] = mark
        else next.splice(at, 1)
      } else if (mark) next.push(mark)
      return next
    })
    if (removed.length || mark) annot.record({ key, added: mark ? [mark] : [], removed })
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
    placeText(key, original, {
      id: original?.id ?? newMarkId(),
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
  // Every drawn text mark's box on this page, as shares of the page (text
  // wraps, so its size is only known from the page).
  function drawnTextBoxes() {
    const boxes = new Map<string, PageBox>()
    const box = pageBoxRef.current?.getBoundingClientRect()
    if (!pageBoxRef.current || !box?.width) return boxes
    pageBoxRef.current.querySelectorAll<HTMLElement>('[data-text-mark]').forEach((el) => {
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
  // keyboard (the visual viewport's bottom), never past the box's own top,
  // and settles back when it closes.
  useEffect(() => {
    if (!textEdit) return
    function measure() {
      const field = textWrapRef.current
      const page = pageBoxRef.current
      const area = page?.parentElement
      if (!field || !page || !area) return
      const applied = new DOMMatrixReadOnly(getComputedStyle(page).transform).m42
      const r = field.getBoundingClientRect()
      const top = r.top - applied
      const bottom = r.bottom - applied
      const vv = window.visualViewport
      const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
      const room = Math.max(0, top - area.getBoundingClientRect().top - LIFT_GAP)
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
  }, [textEdit])

  // Undo and Redo: the whole session's history, marking, erasing and text
  // edits (never hide/show). A change on another page, or another piece in
  // the queue, turns there first, then visibly applies once the page shows
  // (UNDO_TURN_MS) — or after UNDO_WAIT_MS if it never does. Every press
  // shows a pill naming what it did.
  const [awaiting, setAwaiting] = useState<{ key: string; direction: 'undo' | 'redo' } | null>(null)
  const handedOver =
    annot.pending && pieceId !== null && annot.pending.key.startsWith(`${pieceId}:`)
      ? annot.pending
      : null
  const waiting = awaiting ?? handedOver
  useEffect(() => {
    if (!waiting) return
    const shown = waiting.key === pageKey && !!drawingNow
    const t = window.setTimeout(
      () => {
        annot.apply(waiting.direction)
        setAwaiting(null)
        annot.setPending(null)
      },
      shown ? UNDO_TURN_MS : UNDO_WAIT_MS,
    )
    return () => window.clearTimeout(t)
  }, [waiting, pageKey, drawingNow, annot])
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
    if (!annotating || waiting || marking.current) return
    const h = annot.history
    const change = (direction === 'undo' ? h.done : h.undone).at(-1)
    if (!change) return
    clearSelection()
    const [pid, pg] = change.key.split(':').map(Number)
    const elsewhere = session.items.find((i) => i.kind === 'piece' && i.id === pid)
    const where =
      pid !== pieceId
        ? `, ${elsewhere?.kind === 'piece' ? elsewhere.title : 'another piece'}`
        : !shown.includes(pg)
          ? `, page ${pg}`
          : ''
    const pillText = `${direction === 'undo' ? 'Undo' : 'Redo'}: ${describeChange(change)}${where}`
    flash(pillText)
    // A change on a page on screen applies there, without turning.
    if (pid === pieceId && shown.includes(pg)) {
      setFocusPage(pg)
      annot.apply(direction)
      return
    }
    if (pid === pieceId) {
      showPage(pg)
      setAwaiting({ key: change.key, direction })
      return
    }
    const index = session.items.findIndex((i) => i.kind === 'piece' && i.id === pid)
    if (index < 0) {
      annot.apply(direction)
      return
    }
    annot.setPending({ key: change.key, direction })
    // The pill goes with it: the next item's viewer shows it on arrival.
    session.goTo(index, pg, pillText)
  }
  const stepHistoryRef = useRef(stepHistory)
  useEffect(() => {
    stepHistoryRef.current = stepHistory
  })

  function toggleLayer(layer: number) {
    setHiddenLayers(
      hiddenLayers.includes(layer)
        ? hiddenLayers.filter((l) => l !== layer)
        : [...hiddenLayers, layer],
    )
  }

  const photoAnchorRef = useRef<HTMLDivElement>(null)
  const phoneRow2Ref = useRef<HTMLDivElement>(null)
  const moreAnchorRef = useRef<HTMLDivElement>(null)
  const infoAnchorRef = useRef<HTMLDivElement>(null)
  const notesAnchorRef = useRef<HTMLDivElement>(null)
  const metronomeAnchorRef = useRef<HTMLDivElement>(null)
  const queueAnchorRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      window.clearTimeout(closeTimer.current)
      window.clearTimeout(hintTimer.current)
    },
    [],
  )

  function turn(dir: -1 | 1) {
    finishText()
    if (!session.shared.allowTurn(dir, settings?.turnGuardMs ?? TURN_GUARD_DEFAULT)) {
      flash('Double-turn ignored')
      return
    }
    const next = turnTarget(page, dir, range.last, perScreen, sliding, spreads, range.first)
    if (next === null) {
      // In a queue, turning past an item's end goes on to the next item;
      // back from its start, to the previous one's last page.
      // Not in the Trim mode, which stays on its piece.
      const neighbor =
        session.index >= 0 && !preparing ? session.items[session.index + dir] : undefined
      if (neighbor) {
        const name = neighbor.kind === 'piece' ? neighbor.title : neighbor.name
        session.goTo(
          session.index + dir,
          dir > 0 ? 'first' : 'last',
          `${dir > 0 ? 'Next' : 'Previous'}: ${name}`,
        )
        return
      }
      flash(
        dir < 0
          ? 'First page'
          : session.kind === 'piece' || preparing
            ? 'Last page'
            : session.kind === 'list'
              ? 'End of the list'
              : 'End of the setlist',
      )
      return
    }
    showPage(next)
  }
  const turnRef = useRef(turn)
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
  })

  // The pedal keys. Space/Enter would also press whichever toolbar button
  // last took focus, so the viewer claims them (capture phase).
  const menuOpen = menu !== null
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
      if (BACK_KEYS.includes(event.key)) {
        event.preventDefault()
        if (!event.repeat) turnRef.current(-1)
      } else if (FORWARD_KEYS.includes(event.key)) {
        event.preventDefault()
        if (!event.repeat) turnRef.current(1)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [menuOpen])

  // The preload window: the pages showing, one screen before them and two
  // after stay drawn, off screen, so a turn just copies the next ones onto
  // the screen (ShownPage). Pages further away are let go (decoding is what
  // a turn would otherwise cost).
  const windowPages = windowFor(page)
  const currentUrl = pageUrl(shown[0])
  const currentReady = !!ready[currentUrl]
  const currentFailed = !!failed[currentUrl]
  const [slowUrl, setSlowUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!pageVersion || currentReady) return
    const t = window.setTimeout(() => setSlowUrl(currentUrl), SLOW_PAGE_MS)
    return () => window.clearTimeout(t)
  }, [currentUrl, currentReady, pageVersion])

  function pressClose() {
    finishText()
    window.clearTimeout(closeTimer.current)
    if (closeArmed) {
      setCloseArmed(false)
      exit()
      return
    }
    setCloseArmed(true)
    closeTimer.current = window.setTimeout(() => setCloseArmed(false), CLOSE_CONFIRM_MS)
  }
  // Back where the viewer was opened from; a viewer opened straight from an
  // address goes to the piece (or the setlist, or home for the list).
  function exit() {
    if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1)
    else navigate(session.exitTo, { replace: true })
  }
  // Info's "Exit to details page": leave for the piece's own page. It takes the
  // viewer's place in history, so Back goes where the viewer was opened
  // from; opened from this piece's own Piece Details (its Play button
  // marks that), it just goes back there rather than stacking a second
  // copy. Leaving saves anything still waiting, as Exit does.
  const location = useLocation()
  function openPieceDetails(id: number) {
    const fromPiece = (location.state as { fromPiece?: number } | null)?.fromPiece
    if (fromPiece === id && (window.history.state as { idx?: number } | null)?.idx) navigate(-1)
    else navigate(`/pieces/${id}`, { replace: true })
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
    if (annotating && shown.length > 1) {
      const hit = Array.from(document.querySelectorAll<HTMLElement>('[data-marks-for]')).find(
        (box) => {
          // A trimmed page's box runs past its clip; the clip is what shows.
          const r = (box.closest('[data-trim-clip]') ?? box).getBoundingClientRect()
          return (
            event.clientX >= r.left &&
            event.clientX <= r.right &&
            event.clientY >= r.top &&
            event.clientY <= r.bottom
          )
        },
      )
      const hitPage = hit ? Number(hit.dataset.marksFor?.split(':')[1]) : null
      if (hitPage !== null && hitPage !== markPage && shown.includes(hitPage)) {
        flushSync(() => setFocusPage(hitPage))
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
      down.current = { x: event.clientX, y: event.clientY, t: event.timeStamp }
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
    if (annotating && tool) {
      // The Text tool: a tap on the page opens a text box there.
      if (tool === 'text') {
        const p = pagePoint({ clientX: start.x, clientY: start.y })
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y)
        if (p && moved < 10 && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1) startTextBox(p)
      }
      return
    }
    const end = { x: event.clientX, y: event.clientY, t: event.timeStamp }
    const dir = stageTurn(start, end, event.currentTarget.getBoundingClientRect())
    if (dir) turn(dir)
  }
  function onStagePointerCancel(event: React.PointerEvent<HTMLDivElement>) {
    if (marking.current?.id === event.pointerId) cancelMark()
    if (selecting.current?.id === event.pointerId) cancelSelect()
    fingers.current.delete(event.pointerId)
    down.current = null
  }

  // Exit: the back arrow — the app's "go back", which is where exiting takes
  // you. Two taps, the first arming it for 3 seconds. A fixed width (picked
  // from a side-by-side, https://claude.ai/artifact/AGotxhczR6JhLquY1YMJBB):
  // the arrow and the armed "Exit?" share one grid cell, so the face is
  // always as wide as "Exit?" and the toolbar never shifts when it's tapped.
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
        className="z-50 w-72 rounded-xl border border-border bg-paper px-3 pt-3 pb-2 font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]"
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
              <span className={`${FACE} ${FACE_HOVER} w-full justify-start gap-2.5 px-3`}>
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
              <span className={`${FACE} ${FACE_HOVER} w-full justify-start gap-2.5 px-3`}>
                <IconRefresh size={20} />
                Reset
              </span>
            </button>
          </div>
        )}
        {/* Clock mode only: the stopwatch always shows seconds. */}
        {clockMode === 'clock' && (
          <SwitchRow label="Show seconds" checked={showSeconds} onChange={setShowSeconds} />
        )}
        <button
          type="button"
          data-hit
          className={`${HIT} w-full group/b`}
          onClick={() => setClockOn(!clockOn)}
        >
          <span className={`${FACE} ${FACE_HOVER} w-full justify-start gap-2.5 px-3`}>
            {clockMode === 'stopwatch' ? <IconStopwatch size={20} /> : <IconClock size={20} />}
            {clockOn ? 'Hide' : 'Show'} {clockMode === 'stopwatch' ? 'stopwatch' : 'clock'}
          </span>
        </button>
      </div>,
      document.body,
    )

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
        {/* "Beat" counts the beats beside the icon, "Tempo" shows the BPM,
            each in a slot of fixed width so the button keeps one width. */}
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

  // The Display panel (Photo filters, renamed): the page layout over the
  // filters (design A of https://claude.ai/artifact/J9T8zCieMcc82cRqRJXKFD).
  // Its Keep pages together page replaces the panel's own while open.
  // Links and Page 1 alone apply to the shown pages: page 1 is the first
  // shown one, and a link on a skipped page does nothing.
  const firstLinked = practice.links.includes(range.first)
  const shownLinks = practice.links.filter((l) => l >= range.first && l < range.last)
  const linkSummary =
    [
      practice.firstAlone && !firstLinked ? 'page 1 alone' : '',
      shownLinks.length ? counted(shownLinks.length, 'link') : '',
    ]
      .filter(Boolean)
      .join(', ') || 'None'
  // Turn and Keep pages together grey out, with the reason, while nothing
  // would turn.
  const displayLayout = (
    <>
      <LayoutPictures
        value={layoutPages === 'one' ? 'one' : layoutTurn}
        onChange={(kind) =>
          kind === 'one'
            ? setPractice({ pages: 'one' })
            : setPractice({ pages: 'auto', turn: kind })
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
      {/* Piece Preparation (S2 of
          https://claude.ai/artifact/3mpmGQfJggWhAUPXV5nNVg): the chain as
          numbered steps on a line, a done step ticked; tapping one (re)does
          it. The steps and Reset need edit; Show skipped pages and Show
          original pages are everyone's own. */}
      {!custom && piece && (canEdit || prepared || skippedCount > 0) && (
        <>
          <div className="flex min-h-12 items-center pl-3">
            <h3 className="flex-1 text-xs font-semibold tracking-[0.08em] text-ink-faint uppercase">
              Piece Preparation
            </h3>
            {canEdit && (
              <button
                type="button"
                data-hit
                disabled={!prepared || resetMutation.isPending}
                onClick={pressReset}
                className={`${HIT} group/b disabled:opacity-45`}
              >
                <span
                  className={`${FACE} ${FACE_HOVER} px-3 text-sm font-medium ${resetArmed ? 'text-danger' : 'text-ink-soft'}`}
                >
                  {resetArmed ? 'Reset?' : 'Reset'}
                </span>
              </button>
            )}
          </div>
          {canEdit && (
            <div>
              <PrepStep
                n={1}
                label="Manage pages"
                hint="Skip covers, title pages and catalogues."
                done={skippedCount > 0}
                trailing={`Optional \u2022 ${skippedCount ? `${skippedCount} skipped` : 'none skipped'}`}
                onClick={() => {
                  openDisplay(false)
                  setManagePagesOpen(true)
                }}
              />
              <PrepStep
                n={2}
                label="Trim margins"
                hint="Crop the blank margins around the music."
                done={prepared}
                trailing={prepared ? `${trimmedCount} of ${shownCount} pages` : 'Start'}
                start={!prepared}
                onClick={enterTrim}
              />
              <PrepStep
                n={3}
                label="Even out pages"
                hint="Straighten pages and match their note sizes."
                done={prepared && evenDone}
                trailing={
                  !prepared
                    ? 'After trimming'
                    : evenDone
                      ? evenOutStatus(evenOutCounts(evenOut, range.first, range.last))
                      : 'Start'
                }
                start={prepared && !evenDone}
                onClick={prepared ? enterEvenOut : undefined}
              />
              <PrepStep
                n={4}
                label="Slice & reflow"
                hint="Cut systems apart to fill the screen."
                done={false}
                trailing="Coming soon"
                last
              />
            </div>
          )}
          {skippedCount > 0 && (
            <SwitchRow label="Show skipped pages" checked={showSkipped} onChange={setShowSkipped} />
          )}
          <SwitchRow
            label="Show original pages"
            checked={!prepared || showOriginal}
            onChange={(on) => setPractice({ showOriginal: on })}
            disabled={!prepared}
          />
          <div className="-mx-3 my-1 border-t border-border" />
        </>
      )}
    </>
  )
  // Keep pages together (editor A1 of the same artifact): every page in
  // rows of three, each followed by its link to the next; a link keeps that
  // pair in one spread. Only when turning by spread.
  const preview = groupSpreads(
    range.last,
    Math.max(2, perScreen),
    practice.firstAlone,
    new Set(practice.links),
    range.first,
  )
  const keepTogether = pieceId !== null && (
    <>
      <SwitchRow
        label="Page 1 alone"
        checked={practice.firstAlone && !firstLinked}
        onChange={(firstAlone) => setPractice({ firstAlone })}
        disabled={firstLinked}
        indent={false}
      />
      {firstLinked && (
        <p className="-mt-1 px-3 pb-1 text-xs text-ink-muted">
          Pages 1 and 2 are linked, so they always show together.
        </p>
      )}
      {/* Padded one link's width on the left too, which centers the pages
          themselves. */}
      <div className="grid grid-cols-[repeat(3,auto)] justify-center gap-y-2.5 py-2 pl-[34px]">
        {Array.from({ length: shownCount }, (_, i) => range.first + i).map((n) => {
          const linked = practice.links.includes(n)
          return (
            <span key={n} className="flex items-center">
              <span className="relative block h-[61px] w-[46px] overflow-hidden rounded-[3px] bg-white ring-1 ring-border">
                <img
                  ref={cancelImageOnUnmount}
                  src={getPieceThumbnailUrl(pieceId, n, thumbVersion(piece?.fileHash))}
                  alt=""
                  draggable={false}
                  className="score-page block h-full w-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-white/85 text-center text-[11px] font-medium text-scrim time-figures">
                  {viewerNumber(n)}
                </span>
              </span>
              {n < range.last ? (
                <button
                  type="button"
                  aria-pressed={linked}
                  aria-label={`Keep pages ${viewerNumber(n)} and ${viewerNumber(n) + 1} together`}
                  onClick={() =>
                    setPractice({
                      links: linked
                        ? practice.links.filter((l) => l !== n)
                        : [...practice.links, n].sort((a, b) => a - b),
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
                ? `${viewerNumber(g[0])}\u2013${viewerNumber(g[g.length - 1])}`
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
  // Under the photo button, or ⋯ when it's in there; on a phone, centered
  // under the whole two-row toolbar so it never covers the page cyclers.
  const photoStyle = useAnchoredPanel(
    tier === 'phone' ? phoneRow2Ref : photoInline ? photoAnchorRef : moreAnchorRef,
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
        className="z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-paper font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]"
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
              <StepperRow
                label="Brightness"
                Icon={IconSun}
                value={photo.brightness}
                onChange={(v) => setPhoto({ brightness: v })}
              />
              <StepperRow
                label="Contrast"
                Icon={IconContrast}
                value={photo.contrast}
                onChange={(v) => setPhoto({ contrast: v })}
              />
              <SwitchRow
                label="Grayscale"
                checked={photo.grayscale}
                onChange={(v) => setPhoto({ grayscale: v })}
              />
              <SwitchRow
                label="Invert"
                checked={invertLocked ? true : photo.invert}
                onChange={(v) => setPhoto({ invert: v })}
                disabled={invertLocked}
              />
              {invertLocked && (
                <p className="-mt-1 pr-3 pb-1 pl-[42px] text-xs text-ink-muted">
                  Dark Mode Scores already inverts the pages.
                </p>
              )}
              <SwitchRow
                label="Edge margin"
                checked={photo.edgeMargin || trimView}
                onChange={(v) => setPhoto({ edgeMargin: v })}
                disabled={trimView}
              />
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

  const credit = piece
    ? [
        ...piece.composer.values.map((p) => p.name),
        ...piece.arranger.values.map((p) => `arr. ${p.name}`),
      ].join(', ')
    : ''
  // A custom setlist entry shows its name in italics (as the setlist's
  // program does) and its role.
  const subtitle = custom ? custom.role : credit

  // Info: your notes (edited in place), your practice status and the
  // piece's details — a card under the title on tablets and desktop,
  // a bottom sheet on phones. It shares the menus' backdrop, so a tap on the
  // score closes it first rather than turning the page.
  const notes = piece?.userNotes ?? ''
  const infoOpen = menu === 'info'
  const notesOpen = menu === 'notes'
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [sheetFull, setSheetFull] = useState(false)
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null)
  const { data: practiceStatuses = [] } = useQuery({
    queryKey: ['practice-statuses'],
    queryFn: listPracticeStatuses,
  })
  const notesMutation = useMutation({
    mutationFn: (next: string) => setPieceUserNotes(pieceId as number, next || null),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      setEditing(false)
    },
    onError: () => flash('Couldn’t save your notes'),
  })
  const statusMutation = useMutation({
    mutationFn: (status: string | null) => setPiecePracticeStatus(pieceId as number, status),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
    },
    onError: () => flash('Couldn’t save the practice status'),
  })
  // Shown at once while it saves, then the saved piece's.
  const status = statusMutation.isPending
    ? (statusMutation.variables ?? null)
    : (piece?.practiceStatus ?? null)
  // The favorite heart beside the title in About this piece (option B of
  // https://claude.ai/artifact/PFNMqbNZoR42qUDCyiPbuB). Favoriting saves the
  // whole piece, as Piece Details' heart does, so it needs `edit` and is
  // left out without it.
  const canFavorite = hasPermission(useAuth(), 'edit')
  const favoriteMutation = useMutation({
    mutationFn: (next: boolean) =>
      updatePiece(pieceId as number, { ...pieceToWriteRequest(piece!), favorite: next }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['piece', pieceId], updated)
      queryClient.invalidateQueries({ queryKey: ['pieces'] })
      queryClient.invalidateQueries({ queryKey: ['pieceFacets'] })
      flash(updated.favorite ? 'Added to Favorites' : 'Removed from Favorites')
    },
    onError: () => flash('Couldn’t save the favorite'),
  })
  const favorite = favoriteMutation.isPending
    ? favoriteMutation.variables
    : (piece?.favorite ?? false)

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
  // Hidden while another menu or panel is open, so nothing stacks over it.
  // Practice Notes keeps it, so its banner switch shows its effect behind it.
  const showBar = !custom && notes !== '' && notesBarShown && (menu === null || menu === 'notes')

  // Info: the piece's own details (your practice status and notes are in
  // Practice Notes, the split of
  // https://claude.ai/artifact/1my7Fq6HxJsynRmTp7w68n's option F). It opens
  // from the title — the piece's name and credit — which hugs its text with
  // a hover fill like a toolbar button's, turns green while Info is open and
  // cuts off with an ellipsis when room runs short. A custom entry, the
  // loading title and an empty list's have no Info, so they're plain text.
  const titleText = (
    <>
      <span className={`truncate font-display font-medium ${custom ? 'italic' : ''}`}>
        {custom ? custom.name : item ? (piece?.title ?? 'Loading…') : session.title}
      </span>
      {subtitle && (
        <span className={`truncate text-xs ${infoOpen ? 'text-accent' : 'text-ink-soft'}`}>
          {subtitle}
        </span>
      )}
    </>
  )
  const titleBlock = (
    <div className="flex min-w-0 flex-1 items-center">
      {pieceId !== null && piece ? (
        <div ref={infoAnchorRef} className="relative flex min-w-0">
          <button
            type="button"
            data-hit
            aria-label={`Info: ${piece.title}`}
            aria-expanded={infoOpen}
            onClick={() => openInfo(!infoOpen)}
            className="group/b flex h-12 min-w-0 cursor-pointer items-center text-left"
          >
            <span
              className={`flex min-w-0 flex-col rounded-[10px] px-2 py-0.5 ${infoOpen ? 'bg-accent-soft text-accent' : FACE_HOVER}`}
            >
              {titleText}
            </span>
          </button>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col px-2">{titleText}</div>
      )}
    </div>
  )
  // A dot on Practice Notes (or on ⋯, when it's in there) whenever the
  // piece has notes and the panel is closed.
  const notesDot = (
    <span
      className={`pointer-events-none absolute top-[11px] right-[11px] size-[9px] rounded-full bg-accent-fill ring-2 ${annotating ? 'ring-accent-soft' : 'ring-paper'}`}
    />
  )
  const notesButton = (
    <div ref={notesAnchorRef} className="relative">
      <HitButton
        label="Practice Notes"
        onClick={() => openNotes(!notesOpen)}
        faceClassName={
          notesOpen ? (annotating ? 'bg-accent-fill text-white' : 'bg-accent-soft text-accent') : ''
        }
      >
        <IconNote size={22} />
      </HitButton>
      {notes && !notesOpen && notesDot}
    </div>
  )

  const sectionLabel = 'text-xs font-semibold tracking-wider text-ink-muted uppercase'
  // Info's description: three lines until More, which shows only when the
  // text runs past them (measured as it lays out).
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

  const infoBody = (
    <div className="flex flex-col gap-5 px-5 pt-4 pb-5">
      {piece && (
        <section className="flex flex-col gap-2">
          {/* The favorite heart beside the title, as on Piece Details: an
              outline when off, filled green when on. Its 48pt tap area
              hangs past the title's first line, like the notes' pencil. */}
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg leading-snug font-medium">{piece.title}</p>
              {credit && <p className="text-sm text-ink-soft">{credit}</p>}
            </div>
            {canFavorite && (
              <div className="-my-2 -mr-1 shrink-0">
                <HitButton
                  label={favorite ? 'Remove from Favorites' : 'Add to Favorites'}
                  onClick={() => favoriteMutation.mutate(!favorite)}
                  disabled={favoriteMutation.isPending}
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
              https://claude.ai/artifact/1my7Fq6HxJsynRmTp7w68n). Markdown and
              :shortcodes:, as everywhere. */}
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
          {/* Leaves the viewer for the piece's own page, with everything the
              details above leave out (option C of
              https://claude.ai/artifact/3bwSWq4TLtSrpPAWksqmmS). */}
          <button
            type="button"
            data-hit
            onClick={() => openPieceDetails(piece.id)}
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
      {/* The piece menu's practice status strip at 48pt: your own statuses
          in practice order (one with no icon shows its initial), the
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
                onClick={() => statusMutation.mutate(isCurrent ? null : item.name)}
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
            labels do and the pencil's face lines up with the content edge. */}
        <div className="flex min-h-8 items-center">
          <h3 className={sectionLabel}>Your notes</h3>
          <span className="flex-1" />
          {notes && !editing && (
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
                onClick={() => notesMutation.mutate(draft.trim())}
                disabled={notesMutation.isPending}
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
            {/* The switch row: the label lined up with the notes' text (the
                card's 1px border + 16px padding), the switch at the card's
                right edge. */}
            <div
              data-hit
              className={`${HIT} -mx-2 -mt-1 -mb-2`}
              onClick={(event) => {
                if (event.target === event.currentTarget)
                  setPractice({ notesBarShown: !notesBarShown })
              }}
            >
              <Toggle
                row
                checked={notesBarShown}
                onChange={(v) => setPractice({ notesBarShown: v })}
                label="Show practice notes as banner"
                className="h-10 w-full rounded-[10px] pr-2 pl-[25px] hover:bg-(--sv-hover)"
              />
            </div>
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

  // Info hangs from the title, lined up with its left edge; Practice Notes
  // from its button, or from ⋯ when it's in there. On phones both are
  // bottom sheets.
  const infoStyle = useAnchoredPanel(infoAnchorRef, infoOpen && tier !== 'phone', 'below', {
    gap: 6,
    panelWidth: INFO_WIDTH,
  })
  const notesStyle = useAnchoredPanel(
    notesInline ? notesAnchorRef : moreAnchorRef,
    notesOpen && tier !== 'phone',
    'below-center',
    { gap: 6, panelWidth: INFO_WIDTH },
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
      {which === 'info' && piece && canDownload && (
        <HitButton
          label={
            exportBlocked
              ? `Download PDF + annotations (${exportBlocked.toLowerCase()})`
              : 'Download PDF + annotations'
          }
          onClick={downloadAnnotated}
          faceClassName={exportBlocked ? 'opacity-50' : ''}
        >
          <IconDownload size={20} />
        </HitButton>
      )}
      <HitButton label={`Close ${PANEL_NAMES[which]}`} onClick={() => setMenu(null)}>
        <IconX size={20} />
      </HitButton>
    </div>
  )
  const renderPanel = (
    which: PanelKind,
    title: string,
    style: CSSProperties | null | undefined,
    body: ReactNode,
    width = INFO_WIDTH,
  ) =>
    tier === 'phone'
      ? createPortal(
          <div
            className={`fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl border-t border-border bg-paper pb-[env(safe-area-inset-bottom)] font-sans text-ink shadow-2xl select-none [--sv-hover:var(--color-paper-hover)] ${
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
            className="z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-paper font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]"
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
  const metronomeOpen = menu === 'metronome' && !custom && pieceId !== null
  const metronomeStyle = useAnchoredPanel(
    metronomeInline ? metronomeAnchorRef : moreAnchorRef,
    metronomeOpen && tier !== 'phone',
    'below-center',
    { gap: 6, panelWidth: METRONOME_WIDTH },
  )
  const metronomePanel =
    metronomeOpen &&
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
  // From 720px (every iPad, portrait included) the tools share the one
  // toolbar row: Layers, Undo and Redo left of the page cyclers, the tools
  // beside Done on the right. Narrower, they take a second row.
  const toolsInline = width >= TOOLS_INLINE_MIN_WIDTH
  // From 1100px all of them sit on the right, in the second row's order: the
  // tools, a divider, Layers, Undo, Redo, then a divider before Done.
  const toolsAllRight = width >= TOOLS_ALL_RIGHT_MIN_WIDTH
  // Undo and Redo fade (disabled) when there's nothing to undo or redo.
  const undoRedo = (
    <>
      <HitButton
        label="Undo"
        onClick={() => stepHistory('undo')}
        disabled={!annot.history.done.length && !textEdit}
      >
        <IconArrowBackUp size={22} />
      </HitButton>
      <HitButton
        label="Redo"
        onClick={() => stepHistory('redo')}
        disabled={!annot.history.undone.length}
      >
        <IconArrowForwardUp size={22} />
      </HitButton>
    </>
  )
  const layersAnchorRef = useRef<HTMLDivElement>(null)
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
  // The Layers menu: no color names — each row is the color, its marks on
  // this page and its eye (the name stays as the row's label for screen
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
              <span className="flex size-6 items-center justify-center">
                <ColorDot layer={i} hidden={hidden} look={pageLook} />
              </span>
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
  // The picked tool's options: its six colors and its sizes (the eraser:
  // just its sizes). Picking a hidden color is allowed — it shows again as
  // soon as you mark with it. An open text box takes either change too.
  // Select has no color or size.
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
    if (optionsTool === 'text' && textEdit)
      setTextEdit({ ...textEdit, size: sizeValue('text', size) })
  }
  function setOptionsColor(color: number) {
    if (!optionsTool || optionsTool === 'eraser') return
    setToolStyle({ ...toolStyle, [optionsTool]: { ...toolStyle[optionsTool], color } })
    if (optionsTool === 'text' && textEdit) setTextEdit({ ...textEdit, layer: color })
  }
  // Picking a color or size keeps the text box's keyboard up.
  const keepTextKeyboard = (event: ReactMouseEvent) => textEdit && event.preventDefault()
  // The picked tool's color and size: one button right beside it, at every
  // width and in the zoomed bar (design A of
  // https://claude.ai/artifact/XNcKs6NW2EKi9RU3ZxCABf, made one circle): the
  // color as a dot with the size letter on it, opening one panel with both,
  // which stays open for picking both until × or a tap outside. The
  // eraser's is the same circle, outlined, opening its sizes. Pinch-zoomed,
  // the button sits beside the zoomed bar's tool, its panel under that bar.
  const sizeAnchorRef = useRef<HTMLDivElement>(null)
  const styleAnchorRef = useRef<HTMLDivElement>(null)
  // Wide enough for the tool's sizes: three 48pt buttons, or four for the
  // pen and eraser.
  const sizePanelWidth = optionsTool && sizesOf(optionsTool).length > 3 ? 248 : 200
  const sizeStyle = useAnchoredPanel(sizeAnchorRef, menu === 'size' && !zoomed, 'below-center', {
    gap: 6,
    panelWidth: sizePanelWidth,
  })
  const styleStyle = useAnchoredPanel(styleAnchorRef, menu === 'style' && !zoomed, 'below-center', {
    gap: 6,
    panelWidth: 312,
  })
  const optionsLabel = optionsTool ? TOOLS.find((t) => t.key === optionsTool)?.label : ''
  const OPTIONS_PANEL_CLASS =
    'relative rounded-xl border border-border bg-paper px-3 pt-3 pb-3 font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]'
  const panelHeading = (text: string, first = true) => (
    <p
      className={`px-1 pb-1 text-xs font-semibold tracking-wider text-ink-muted uppercase ${first ? '' : 'pt-2'}`}
    >
      {text}
    </p>
  )
  const colorRow = (closeOnPick: boolean) =>
    optionsStyle && (
      <div className="flex">
        {LAYER_COLORS.map((c, i) => (
          <HitButton
            key={c.name}
            label={`${c.name}${hiddenLayers.includes(i) ? ' (hidden)' : ''}`}
            onClick={() => {
              setOptionsColor(i)
              if (closeOnPick) setMenu(null)
            }}
            faceClassName={FACE_HOVER}
          >
            <ColorDot
              layer={i}
              hidden={hiddenLayers.includes(i)}
              picked={optionsStyle.color === i}
              look={pageLook}
            />
          </HitButton>
        ))}
      </div>
    )
  const sizeRow = (closeOnPick: boolean) =>
    optionsStyle && (
      <div className="flex rounded-[13px] bg-paper-sunken px-1">
        {sizesOf(optionsTool!).map((sz) => (
          <button
            key={sz}
            type="button"
            data-hit
            aria-label={SIZE_NAMES[sz]}
            aria-pressed={optionsStyle.size === sz}
            onClick={() => {
              setOptionsSize(sz)
              if (closeOnPick) setMenu(null)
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
    )
  const sizeBody = optionsTool && (
    <>
      {panelClose(`Close ${optionsLabel} size`)}
      {panelHeading(`${optionsLabel} size`)}
      {sizeRow(true)}
    </>
  )
  const styleBody = optionsTool && optionsTool !== 'eraser' && (
    <>
      {panelClose(`Close ${optionsLabel} color and size`)}
      {panelHeading(`${optionsLabel} color`)}
      {colorRow(false)}
      {panelHeading('Size', false)}
      {sizeRow(false)}
    </>
  )
  // The color as a dot with the size letter on it, the letter dark or white
  // by how light the dot is on this page (layerLabelColor).
  const combinedFace = (color: number, size: Size) => (
    <span
      className="flex size-[26px] items-center justify-center rounded-full text-[12px] font-bold"
      style={{
        background: layerColor(color, pageLook),
        color: layerLabelColor(color, pageLook),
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
  const optionsPanel = (body: ReactNode, style: CSSProperties | null, w: number) =>
    body &&
    style &&
    createPortal(
      <div
        style={{ ...style, width: w }}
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
  // (tap to pick, again for its color and size), with its color and size buttons
  // beside it and their panels under the bar. Held on a full-screen layer by lib/pinchZoom.ts'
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
        <HitButton
          label="Undo"
          onClick={() => stepHistory('undo')}
          disabled={!annot.history.done.length && !textEdit}
        >
          <IconArrowBackUp size={22} />
        </HitButton>
      </div>
      {zoomed && (menu === 'size' || menu === 'style') && (
        <div
          onMouseDown={keepTextKeyboard}
          style={{ width: menu === 'size' ? sizePanelWidth : 312 }}
          className={OPTIONS_PANEL_CLASS}
        >
          {menu === 'size' ? sizeBody : styleBody}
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
  const drawingTool = markTool() !== null
  // The stage's inset from the screen's edges: the edge margin, else just
  // the home indicator. The marks layer takes the same, so it lines up.
  // Trimmed, and in the Trim mode (so a handle is never at the screen's
  // edge), the margin stays on.
  const stageInset =
    photo.edgeMargin || trimView || preparing
      ? 'p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
      : 'pb-[env(safe-area-inset-bottom)]'
  // How far above the screen's foot (and its home indicator) the Trim mode's
  // frame ends: the page is centered in the stage, over the 24px margin.
  const trimEdge = (() => {
    if (!trimming || !stageBox) return null
    const drawing = ready[pageUrl(trimPage)]
    const aspect = drawing
      ? Number(drawing.dataset.cssWidth) / Number(drawing.dataset.cssHeight)
      : pageAspect
    const height = Math.min(stageBox.h, stageBox.w / aspect)
    return 24 + stageBox.h - ((stageBox.h - height) / 2 + height * trimBox.bottom)
  })()
  // Text marks take the pointer (tap to edit, drag to move) with the Text
  // tool picked, once the page's marks are in.
  const textTool = annotating && tool === 'text' && !!loadedPages
  const moreButton = (
    <div ref={moreAnchorRef} className="relative">
      <HitButton label="More" onClick={() => setMenu(menu === 'more' ? null : 'more')}>
        <IconDots size={22} />
      </HitButton>
      {/* With Practice Notes in ⋯, its "has notes" dot moves here. */}
      {!notesInline && pieceId !== null && notes && menu !== 'more' && !notesOpen && notesDot}
    </div>
  )

  // Practiced today (Track practice on, User Settings): time on a piece
  // adds up while it shows, across visits in the session; once its last
  // page has been reached too, it's marked — unless it already has a mark
  // for today, practiced or explicitly unmarked. A setlist session records
  // it too, just without showing marks.
  const day = useToday()
  const tracking = settings?.trackPractice !== false
  const { data: practicedToday } = useQuery({
    queryKey: ['practiced', pieceId, day],
    queryFn: () => getPracticed(pieceId as number, day),
    enabled: pieceId !== null && tracking,
  })
  const trackState = useRef({ marked: false, ready: false, since: 0 })
  useEffect(() => {
    trackState.current.ready = tracking && practicedToday !== undefined
    if (practicedToday?.practiced != null) trackState.current.marked = true
  })
  useEffect(() => {
    if (pieceId === null) return
    const { spentOn, addSpent } = session.shared
    const state = trackState.current
    state.since = Date.now()
    const t = window.setInterval(() => {
      if (!state.ready || state.marked) return
      if (spentOn(pieceId) + Date.now() - state.since < PRACTICED_MS) return
      state.marked = true
      queryClient.setQueryData<PracticedState>(['practiced', pieceId, day], {
        practiced: true,
        lastPracticed: day,
      })
      queryClient.setQueryData<PracticeListEntry[]>(['practice-list', day], (old) =>
        old?.map((e) => (e.piece.id === pieceId ? { ...e, practiced: true } : e)),
      )
      setPracticed(pieceId, day, true)
        .then((result) => refreshAfterPracticed(queryClient, pieceId, result))
        .catch(() => {
          state.marked = false
          queryClient.invalidateQueries({ queryKey: ['practiced', pieceId] })
        })
    }, 1000)
    return () => {
      window.clearInterval(t)
      addSpent(pieceId, Date.now() - state.since)
    }
  }, [pieceId, day, queryClient, session.shared])

  // The next piece in the queue loads ahead from this piece's last pages,
  // so moving on to it shows its first page at once.
  const nextItem = session.index >= 0 ? session.items[session.index + 1] : undefined
  const nextPieceId = nextItem?.kind === 'piece' ? nextItem.id : null
  const nearEnd = item !== null && page >= range.last - 1
  useEffect(() => {
    if (!nearEnd || nextPieceId === null || !config) return
    preparePiecePages(nextPieceId).catch(() => {})
    queryClient
      .fetchQuery({ queryKey: ['piece', nextPieceId], queryFn: () => getPiece(nextPieceId) })
      .then((next) => {
        new Image().src = getPiecePageUrl(
          nextPieceId,
          1,
          `${next.fileHash.slice(0, 16)}.${config.pagesVersion}`,
        )
      })
      .catch(() => {})
  }, [nearEnd, nextPieceId, config, queryClient])

  // The queue: a card under its button (a bottom sheet on phones), like
  // Info. The Practice List can be reordered and trimmed here; a setlist's
  // queue is jump-only (its order is the real program, edited on Setlist
  // Details). Marks show in the Practice List only, with tracking on.
  const editableQueue = session.kind === 'list'
  const showMarks = tracking && session.kind === 'list'
  const marks = session.marks ?? {}
  // While dragging, the order shown; saved whole on the drop.
  const [dragOrder, setDragOrder] = useState<number[] | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragGhost, setDragGhost] = useState<{
    x: number
    y: number
    dx: number
    dy: number
    width: number
  } | null>(null)
  const queueItems: QueueItem[] = dragOrder
    ? dragOrder.flatMap((id) => session.items.filter((q) => q.kind === 'piece' && q.id === id))
    : session.items
  const queueList = useRef<HTMLUListElement>(null)
  // The queue row the arrow keys have picked (Enter opens it), by its place
  // in the list as shown.
  const [queueCursor, setQueueCursor] = useState<number | null>(null)
  function moveQueue(dir: -1 | 1) {
    const count = queueItems.length
    if (!count) return
    const from = queueCursor ?? queueItems.findIndex((q) => q.key === item?.key)
    const next = from < 0 ? (dir > 0 ? 0 : count - 1) : (from + dir + count) % count
    setQueueCursor(next)
    queueList.current?.querySelectorAll('[data-row]')[next]?.scrollIntoView({ block: 'nearest' })
  }
  function openQueued() {
    const q = queueCursor === null ? undefined : queueItems[queueCursor]
    if (q) jump(session.items.indexOf(q))
  }
  function toggleQueue() {
    setMenu(menu === 'queue' ? null : 'queue')
    setQueueCursor(null)
    setSheetFull(false)
  }
  useEffect(() => {
    if (dragIndex === null) return
    document.body.style.cursor = 'grabbing'
    return () => {
      document.body.style.cursor = ''
    }
  }, [dragIndex])
  function endDrag() {
    if (dragOrder) session.onReorder?.(dragOrder)
    setDragOrder(null)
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
    const next = queueItems.flatMap((q) => (q.kind === 'piece' ? [q.id] : []))
    const [moved] = next.splice(dragIndex, 1)
    next.splice(target, 0, moved)
    setDragOrder(next)
    setDragIndex(target)
  }
  function jump(i: number) {
    setMenu(null)
    if (i !== session.index) session.goTo(i, 'first')
  }
  const queuePieceIds = session.items.flatMap((q) => (q.kind === 'piece' ? [q.id] : []))
  const practicedCount = queuePieceIds.filter((id) => marks[id] === true).length
  const queueSub =
    session.kind === 'setlist'
      ? 'Setlist, in its order for this session'
      : showMarks
        ? `${practicedCount} of ${session.items.length} practiced today`
        : counted(session.items.length, 'piece')
  const queueBody =
    session.items.length === 0 ? (
      <p className="px-5 pt-3 pb-5 text-sm text-ink-muted italic">
        {session.kind === 'list'
          ? 'Your Practice List is empty. Add pieces from a piece’s Play button: Add to Practice List.'
          : 'This setlist has nothing in it yet.'}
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
        {queueItems.map((q, i) => {
          const current = q.key === item?.key
          const index = session.items.indexOf(q)
          if (q.kind === 'custom')
            return (
              <li
                key={q.key}
                data-row
                className={`flex items-center rounded-[10px] ${current ? 'bg-accent-soft [--sv-hover:var(--color-accent-soft-hover)]' : ''}`}
              >
                <button
                  type="button"
                  data-hit
                  onClick={() => jump(index)}
                  className={`${HIT} min-w-0 flex-1 justify-start group/b`}
                >
                  <span
                    className={`${FACE} ${FACE_HOVER} h-11 w-full justify-start px-2 ${menu === 'queue' && queueCursor === i ? 'bg-(--sv-hover)' : ''}`}
                  >
                    <span className="flex min-w-0 -translate-y-[0.5px] flex-col text-left">
                      <span className="truncate font-display font-medium italic">{q.name}</span>
                      <span className="truncate text-xs text-ink-soft">
                        {current ? 'Now open' : q.role}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            )
          const mark = marks[q.id]
          const done = mark === true
          // Unmarked today: the automatic rule leaves it alone until tomorrow.
          const unmarked = mark === false
          return (
            <li
              key={q.key}
              data-row
              className={`flex items-center rounded-[10px] ${current ? 'bg-accent-soft [--sv-hover:var(--color-accent-soft-hover)]' : ''} ${dragIndex === i ? 'opacity-40' : ''}`}
            >
              {editableQueue && (
                <span
                  data-hit
                  aria-label={`Drag to reorder ${q.title}`}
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
                onClick={() => jump(index)}
                className={`${HIT} min-w-0 flex-1 justify-start group/b`}
              >
                {/* The same hover fill as the row's other buttons, 44px in
                    the 48pt row. The text sits half a pixel high: measured
                    by its ink, the title's leading otherwise leaves the top
                    ~1px roomier. */}
                <span
                  className={`${FACE} ${FACE_HOVER} h-11 w-full justify-start px-2 ${menu === 'queue' && queueCursor === i ? 'bg-(--sv-hover)' : ''}`}
                >
                  <span className="flex min-w-0 -translate-y-[0.5px] flex-col text-left">
                    <span
                      className={`truncate font-display font-medium ${done ? 'text-ink-faint' : ''}`}
                    >
                      {q.title}
                    </span>
                    <span
                      className={`truncate text-xs ${done ? 'text-ink-faint' : 'text-ink-soft'}`}
                    >
                      {current
                        ? 'Now open'
                        : [q.role, q.credit || `${q.pageCount} pp.`]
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
                  onClick={() => session.onMark?.(q.id, !done)}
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
                  label={`Remove ${q.title} from the Practice List`}
                  onClick={() => session.onRemove?.(q.id)}
                >
                  <IconX size={18} />
                </HitButton>
              )}
            </li>
          )
        })}
      </ul>
    )
  const queueStyle = useAnchoredPanel(
    queueAnchorRef,
    menu === 'queue' && tier !== 'phone',
    'below-center',
    { gap: 6, panelWidth: QUEUE_WIDTH },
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
      <span className="truncate font-display text-base font-medium">{session.title}</span>
      {session.items.length > 0 && (
        <span className="truncate text-xs text-ink-soft">{queueSub}</span>
      )}
    </span>
  )
  const dragged = dragIndex !== null ? queueItems[dragIndex] : undefined
  const ghostCard =
    dragGhost &&
    dragged?.kind === 'piece' &&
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
          <span className="truncate text-xs text-ink-soft">{dragged.credit}</span>
        </span>
      </div>,
      document.body,
    )
  const queuePanel =
    menu === 'queue' &&
    (tier === 'phone'
      ? createPortal(
          <div
            className={`fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl border-t border-border bg-paper pb-[env(safe-area-inset-bottom)] font-sans text-ink shadow-2xl select-none [--sv-hover:var(--color-paper-hover)] ${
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
            {ghostCard}
          </div>,
          document.body,
        )
      : queueStyle &&
        createPortal(
          <div
            style={{ ...queueStyle, width: QUEUE_WIDTH }}
            className="z-50 flex max-h-[calc(100dvh-5.5rem)] flex-col overflow-hidden rounded-xl border border-border bg-paper font-sans text-ink shadow-xl select-none [--sv-hover:var(--color-paper-hover)]"
          >
            {queueHeader(
              <div className="flex min-h-12 min-w-0 flex-1 items-center pl-5">
                {queueTitleBlock}
              </div>,
            )}
            <div className="min-h-0 overflow-y-auto overscroll-contain">{queueBody}</div>
            {ghostCard}
          </div>,
          document.body,
        ))
  // Only in a queue: the Practice List's playlist, a setlist's numbered list.
  const queueButton = session.kind !== 'piece' && !annotating && (
    <div ref={queueAnchorRef} className="relative">
      <HitButton
        label={session.kind === 'setlist' ? 'Setlist queue' : 'Practice List'}
        onClick={toggleQueue}
        faceClassName={menu === 'queue' ? 'bg-accent-soft text-accent' : ''}
      >
        {session.kind === 'setlist' ? <IconListNumbers size={22} /> : <IconPlaylist size={22} />}
      </HitButton>
    </div>
  )

  // A piece of one page, with no neighbor in a queue to move to (or in the
  // Trim mode, which stays on its piece), has nothing for the page cyclers
  // to do: they're left out, an empty placeholder keeping each layout's
  // columns, and in Play the title takes their room. Only once the piece
  // has loaded (its page count falls back to 1 until then), so a longer
  // piece's cyclers never blink out while it loads.
  const lonePage =
    !!item &&
    (!!custom || !!piece) &&
    shownCount <= 1 &&
    (preparing ||
      !(session.index > 0 || (session.index >= 0 && session.index < session.items.length - 1)))
  const cyclers = lonePage ? (
    <span aria-hidden="true" />
  ) : (
    <div data-cyclers className="flex items-center">
      <HitButton
        label="Previous page"
        onClick={() => turn(-1)}
        disabled={!item || (shown[0] <= range.first && !(session.index > 0 && !preparing))}
      >
        <IconChevronLeft size={22} />
      </HitButton>
      <span
        data-count
        className="w-[5.5em] shrink-0 whitespace-nowrap text-center text-sm text-ink-soft tabular-nums"
      >
        {item
          ? `${shown.length > 1 ? `${viewerNumber(shown[0])}\u2013${viewerNumber(shown[shown.length - 1])}` : viewerNumber(shown[0])} / ${shownCount}`
          : ''}
      </span>
      <HitButton
        label="Next page"
        onClick={() => turn(1)}
        disabled={
          !item ||
          (shown[shown.length - 1] >= range.last &&
            !(session.index >= 0 && session.index < session.items.length - 1 && !preparing))
        }
      >
        <IconChevronRight size={22} />
      </HitButton>
    </div>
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
    trimPage <= range.first,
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
      () => void autoTrimPages(Array.from({ length: shownCount }, (_, i) => range.first + i)),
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
        disabled={trimsMutation.isPending || !!autoTrimming}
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
          void autoMeasure(Array.from({ length: shownCount }, (_, i) => range.first + i))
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
        disabled={!!measuring || evenOutMutation.isPending}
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
      pageMm={Number(ready[pageUrl(evenPage)]?.dataset.mm) || LETTER_MM}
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

  let stage: ReactNode
  // The marks, in their own layer over the page (outside the filtered
  // stage, so an invert never recolors them), kept on the page's exact box
  // by ShownPage.
  let marksLayer: ReactNode = null
  if (!item) {
    // An empty Practice List explains itself in its queue, open from the
    // start; the page stays blank.
    stage =
      session.kind === 'setlist' ? (
        <StageMessage>
          <p>This setlist has nothing in it yet.</p>
        </StageMessage>
      ) : null
  } else if (custom) {
    stage = (
      <div
        className="flex h-full w-full items-center justify-center"
        style={{ containerType: 'size' }}
      >
        <PlaceholderPage entry={custom} wideColumn={tier !== 'phone'} />
      </div>
    )
  } else if (pieceError) {
    const missing = pieceError instanceof ApiError && pieceError.status === 404
    stage = (
      <StageMessage>
        <p>{missing ? 'That piece isn’t in the library.' : 'This piece couldn’t be opened.'}</p>
        {!missing && <RetryButton onClick={() => refetchPiece()} />}
      </StageMessage>
    )
  } else if (pageVersion) {
    const marksOf = (p: number) => (p === markPage ? pageMarks : (loadedPages?.[p] ?? []))
    const aspectOf = (p: number) => {
      const drawing = ready[pageUrl(p)]
      return drawing
        ? Number(drawing.dataset.cssWidth) / Number(drawing.dataset.cssHeight)
        : pageAspect
    }
    // One page's strokes in their layers (strokeLayers), and the layer the
    // live one goes in.
    const layersOf = (p: number) =>
      strokeLayers(marksOf(p), aspectOf(p), {
        hidden: hiddenLayers,
        ghosts: ghostsOn,
        selected: p === markPage ? selectedIds : [],
        shift: p === markPage ? selectDrag : null,
      })
    const liveAt = live
      ? strokeLayer(layersOf(markPage), live, aspectOf(markPage), hiddenLayers)
      : -1
    // Where a page's marks go in its cell: on the page exactly (ShownPage
    // sets these), and lifted with it.
    const marksPlace = (p: number): CSSProperties => ({
      left: `var(--marks-${p}-left)`,
      top: `var(--marks-${p}-top)`,
      width: `var(--marks-${p}-width)`,
      height: `var(--marks-${p}-height)`,
      transform: p === markPage && lift ? `translateY(${-lift}px)` : undefined,
    })
    // One page's marks, laid over it: its top layer of strokes, then its
    // text. The marked page (markPage) also takes the text box, dragging and
    // the keyboard's lift.
    const pageMarksBox = (p: number, items: LayerItem[], withLive: boolean) => {
      const key = `${pieceId}:${p}`
      const focused = p === markPage
      const marks = marksOf(p)
      const drawing = ready[pageUrl(p)]
      const drags = focused && textTool
      const rotation = rotationOf(p)
      const easeRotation = evening && p === shown[0]
      // Text and the selection rotate as a box; the strokes, within theirs.
      const rotating: CSSProperties | undefined = rotation
        ? {
            rotate: `${rotation.deg}deg`,
            transformOrigin: `${rotation.x * 100}% ${rotation.y * 100}%`,
          }
        : undefined
      return (
        <div
          key={p}
          ref={focused ? pageBoxRef : undefined}
          data-marks-for={key}
          className="absolute transition-transform duration-200 ease-out motion-reduce:transition-none"
          style={marksPlace(p)}
        >
          <PageMarks
            items={items}
            live={focused && withLive ? live : null}
            eraserAt={focused ? eraserAt : null}
            eraserRadius={eraserRadius}
            selected={focused ? selectedIds : []}
            shift={focused ? selectDrag : null}
            lasso={focused ? lasso : null}
            hidden={hiddenLayers}
            aspect={aspectOf(p)}
            look={pageLook}
            rotation={rotation}
            easeRotation={easeRotation}
            // In Annotate with no tool, a faint mark brings its layer
            // back; with a tool picked, a touch there marks.
          />
          <div
            className={`pointer-events-none absolute inset-0 ${easeRotation ? 'transition-[rotate] duration-200 ease-out motion-reduce:transition-none' : ''}`}
            style={rotating}
          >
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
              onDragStart={drags ? () => finishText() : undefined}
              onDragMove={drags ? (id, dx, dy) => setTextDrag({ id, dx, dy }) : undefined}
              onDragEnd={
                drags
                  ? (m, dx, dy, moved) => {
                      setTextDrag(null)
                      if (moved) moveText(m, dx, dy)
                      else editText(m)
                    }
                  : undefined
              }
              onDragCancel={drags ? () => setTextDrag(null) : undefined}
              rotation={rotation}
            >
              {/* The Trim mode's frame, on the page it shows. */}
              {trimming && p === trimPage && (
                <TrimFrame
                  box={trimBox}
                  onChange={setTrimBox}
                  onDrop={() => setTrimOffer(trimPage)}
                />
              )}
              {/* The text box: mounted while the Text tool is picked (see
                  openTextBox), shown while one is open. It sizes itself to
                  what's typed (the grid's ::after copy), up to the page's
                  right edge, where it wraps. */}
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
                      // finishes the box, keeping it, like a tap elsewhere;
                      // plain Enter starts a new line.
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
            {focused &&
              selectBox &&
              selectionMarks(selectBox, drawing ? Number(drawing.dataset.cssHeight) : 0)}
          </div>
          {/* Even Out Pages' level lines and ruler, on the page it shows:
              always level, the page rotating under them. The magnifier reads
              the sharp page. */}
          {evening && p === shown[0] && (
            <>
              <LevelLines show={leveling} />
              <StaffRulerOverlay
                ruler={shownRuler}
                onChange={changeRuler}
                src={pageUrl(p)}
                filter={scoreFilter}
                onDark={pageLook === 'dark'}
                rotation={rotation?.deg}
              />
            </>
          )}
        </div>
      )
    }
    if (cells) {
      const marked = onScreen
        .filter(([p]) => ready[pageUrl(p)] && !failed[pageUrl(p)])
        .map(([p, slot]) => ({ p, slot, layers: layersOf(p) }))
      // Every layer is a strip of its own, moving with the page's, and a
      // highlighter layer's strip carries its blending: that has to be on an
      // element beside the page, with nothing moved or faded around it
      // (strokeLayers). Sliding, the strips are the whole piece's, so a jump
      // to a page with highlights never adds one mid-slide.
      // The top one is always plain, so it's above a live highlight.
      const top = Math.max(
        slideLayers.length - 1,
        ...marked.map(({ layers }) => layers.length - 1),
        liveAt + (liveAt % 2 === 1 ? 1 : 0),
        0,
      )
      const strip = (
        key: string,
        blend: boolean,
        child: (m: (typeof marked)[number]) => ReactNode,
      ) => (
        <div
          key={key}
          data-slide-strip
          className={`absolute inset-0 ${sliding ? SLIDE_CLASS : ''}`}
          style={{
            transform: stripShift,
            mixBlendMode: blend ? highlighterBlend(pageLook) : undefined,
          }}
        >
          {marked.map((m) => {
            const drawn = child(m)
            return drawn ? (
              <div key={m.p} className="absolute" style={cellAt(m.slot)}>
                {inTrim(m.p, drawn)}
              </div>
            ) : null
          })}
        </div>
      )
      marksLayer = (
        <>
          {Array.from({ length: top }, (_, i) => i)
            .filter(
              (i) =>
                i === liveAt || slideLayers[i] || marked.some(({ layers }) => layers[i]?.length),
            )
            .map((i) =>
              strip(`strokes-${i}`, i % 2 === 1, ({ p, layers }) =>
                layers[i]?.length || (p === markPage && i === liveAt) ? (
                  <div
                    className="pointer-events-none absolute transition-transform duration-200 ease-out motion-reduce:transition-none"
                    style={marksPlace(p)}
                  >
                    <PageMarks
                      items={layers[i] ?? []}
                      live={p === markPage && i === liveAt ? live : null}
                      selected={p === markPage ? selectedIds : []}
                      shift={p === markPage ? selectDrag : null}
                      hidden={hiddenLayers}
                      aspect={aspectOf(p)}
                      look={pageLook}
                      rotation={rotationOf(p)}
                      easeRotation={evening && p === shown[0]}
                    />
                  </div>
                ) : null,
              ),
            )}
          {strip('top', false, ({ p, layers }) =>
            pageMarksBox(p, layers[top] ?? [], liveAt === top),
          )}
        </>
      )
    }
    stage = (
      <div ref={measureStage} className="relative h-full w-full">
        {cells &&
          windowPages.map((p) => {
            const url = pageUrl(p)
            if (failed[url]) return null
            const t = trimPlace(p)
            return (
              <PageDrawing
                key={`${url}#${attempt}`}
                src={url}
                width={t ? t.page.width : cells.width}
                height={t ? t.page.height : cells.height}
                rotated={
                  t && evenOut.rotations[p]
                    ? JSON.stringify({ deg: evenOut.rotations[p], frame: trims[p] ?? FULL_PAGE })
                    : ''
                }
                delay={sliding && !shown.includes(p) ? SLIDE_SETTLE_MS : 0}
                onReady={(drawing) => {
                  setReady((r) => ({ ...r, [url]: drawing }))
                  setFitAspect(Number(drawing.dataset.aspect) || 8.5 / 11)
                }}
                onError={() => setFailed((f) => ({ ...f, [url]: true }))}
              />
            )
          })}
        {cells && (
          <div
            data-slide-strip
            className={`absolute inset-0 ${sliding ? SLIDE_CLASS : ''}`}
            style={{ transform: stripShift }}
          >
            {onScreen.map(([p, slot]) => {
              const url = pageUrl(p)
              return ready[url] && !failed[url] ? (
                <div key={p} className="absolute" style={cellAt(slot)}>
                  {inTrim(
                    p,
                    <ShownPage
                      drawing={ready[url]}
                      src={url}
                      label={`Page ${p} of ${piece?.title ?? ''}`}
                      sharp={zoomed && shown.includes(p)}
                      lift={p === markPage ? lift : 0}
                      page={p}
                      rotation={rotationOf(p)?.deg ?? 0}
                      easeRotation={evening}
                    />,
                  )}
                </div>
              ) : null
            })}
          </div>
        )}
        {currentFailed ? (
          <StageMessage>
            <p>Page {page} couldn’t be prepared.</p>
            <RetryButton
              onClick={() => {
                setFailed((f) => ({ ...f, [currentUrl]: false }))
                setAttempt(attempt + 1)
              }}
            />
          </StageMessage>
        ) : (
          !currentReady &&
          slowUrl === currentUrl && (
            <StageMessage>
              <p>Preparing page {page}…</p>
            </StageMessage>
          )
        )}
      </div>
    )
  }

  // Keyboard shortcuts (approved on /mockup/sheet-viewer): letters through
  // the app's shortcut registry (lib/shortcuts.ts — the same rules as every
  // page, listed in the shortcut help, which the viewer renders for itself
  // outside AppShell); page turns, Home/End, [ ], Esc and undo/redo in the
  // viewer's own key handler, listed in the help as sections.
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
      if (!evenOutMutation.isPending) leaveEvenOut()
      return true
    }
    // In Annotate (a panel already closed above) Esc leaves it — a tool is
    // never put down any other way — and never arms Exit.
    if (annotating) {
      leaveAnnotate()
      return true
    }
    pressClose()
    return true
  }
  // Annotate's keys (approved on /mockup/sheet-viewer): D/H/T/E/S pick a
  // tool (a drawing tool's own key again opens its color and size), 1–6 the
  // picked tool's color (with Select, the selection's), - and = its size, L
  // the Layers menu, Delete or Backspace the selection. Returns whether the
  // key was one of them.
  function annotateKey(key: string): boolean {
    if (!annotating) return false
    const toolKeys: Record<string, Tool> = {
      d: 'pen',
      h: 'highlighter',
      t: 'text',
      e: 'eraser',
      s: 'select',
    }
    const label = (t: Tool) => TOOLS.find((x) => x.key === t)?.label ?? ''
    const picked = toolKeys[key]
    if (picked) {
      if (tool === picked) pickTool(picked)
      else {
        pickTool(picked)
        flash(label(picked))
      }
      return true
    }
    if (tool === 'select' && (key === 'delete' || key === 'backspace')) {
      if (selectedIds.length) deleteSelection()
      return true
    }
    if (/^[1-6]$/.test(key)) {
      const color = Number(key) - 1
      if (tool === 'select') {
        if (selectedIds.length) recolorSelection(color)
        return true
      }
      if (!tool || tool === 'eraser') return true
      setToolStyle({ ...toolStyle, [tool]: { ...toolStyle[tool], color } })
      if (tool === 'text' && textEdit) setTextEdit({ ...textEdit, layer: color })
      flash(`${label(tool)}: ${LAYER_COLORS[color].name}`)
      return true
    }
    if (key === '-' || key === '=') {
      if (!tool || tool === 'select') return true
      const order = sizesOf(tool)
      const current = tool === 'eraser' ? eraserSize : toolStyle[tool].size
      const at = order.indexOf(current) + (key === '=' ? 1 : -1)
      const size = order[Math.max(0, Math.min(order.length - 1, at))]
      if (tool === 'eraser') setEraserSize(size)
      else setToolStyle({ ...toolStyle, [tool]: { ...toolStyle[tool], size } })
      if (tool === 'text' && textEdit) setTextEdit({ ...textEdit, size: sizeValue('text', size) })
      flash(`${label(tool)}: ${SIZE_NAMES[size]}`)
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
    showPage(end === 'first' ? range.first : range.last)
  }
  function stepPiece(dir: -1 | 1) {
    finishText()
    if (preparing) return
    const neighbor = session.index >= 0 ? session.items[session.index + dir] : undefined
    if (!neighbor) {
      if (session.kind !== 'piece')
        flash(
          dir < 0
            ? session.kind === 'list'
              ? 'Start of the list'
              : 'Start of the setlist'
            : session.kind === 'list'
              ? 'End of the list'
              : 'End of the setlist',
        )
      return
    }
    const name = neighbor.kind === 'piece' ? neighbor.title : neighbor.name
    session.goTo(session.index + dir, 'first', `${dir > 0 ? 'Next' : 'Previous'}: ${name}`)
  }
  function toggleStopwatch() {
    if (!clockOn || clockMode !== 'stopwatch')
      setClock({ clockShown: true, clockMode: 'stopwatch' })
    if (swStart !== null) {
      setSwAcc(swAcc + Date.now() - swStart)
      setSwStart(null)
      flash('Stopwatch paused')
    } else {
      setSwStart(Date.now())
      flash('Stopwatch started')
    }
  }
  useEffect(() => {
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
  const inQueue = session.kind !== 'piece'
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
    ...(annotating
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
    ...(!custom && pieceId !== null
      ? [{ title: 'Metronome', rows: [{ keys: ['Shift', 'M'], label: 'Start or stop' }] }]
      : []),
    {
      title: annotating ? 'Undo and leave' : 'Undo and exit',
      rows: [
        { keys: [COMMAND_KEY, 'Z'], label: 'Undo' },
        { keys: ['Shift', COMMAND_KEY, 'Z'], or: [[COMMAND_KEY, 'Y']], label: 'Redo' },
        {
          keys: ['Esc'],
          label: annotating
            ? 'Close a panel or clear the selection, then leave Annotate'
            : 'Close a panel, or exit (twice)',
        },
      ],
    },
  ]

  return (
    <div className="group/sv fixed inset-0 flex flex-col bg-paper font-sans text-ink select-none">
      {/* The shortcut help (hold ? or /), which AppShell shows everywhere
          else, and the viewer's letter keys. */}
      <ShortcutHelp />
      {/* The Trim mode takes no letters: its bar has none of the buttons
          they'd open panels under. */}
      {!preparing && (
        <Shortcuts
          shortcuts={[
            {
              key: 'q',
              label: session.kind === 'setlist' ? 'Setlist queue' : 'Practice List',
              run: toggleQueue,
              enabled: inQueue && !annotating,
            },
            { key: 'c', label: 'Clock', run: () => setMenu(menu === 'clock' ? null : 'clock') },
            // In Annotate S is Select, so only outside it.
            {
              key: 's',
              label: 'Start or pause the stopwatch',
              run: toggleStopwatch,
              enabled: !annotating,
            },
            {
              key: 'n',
              label: 'Practice Notes',
              run: () => openNotes(!notesOpen),
              enabled: !custom,
            },
            {
              key: 'p',
              label: 'Display',
              run: () => openDisplay(menu !== 'photo'),
            },
            // V switches Pages between One and As many as fit ("view", as the
            // library pages' grid/list key).
            {
              key: 'v',
              label: 'Toggle one page / multiple pages',
              run: () => {
                const pages = layoutPages === 'one' ? 'auto' : 'one'
                setPractice({ pages })
                flash(pages === 'one' ? 'One page' : 'As many pages as fit')
              },
              enabled: !custom && pieceId !== null,
            },
            { key: 'i', label: 'Info', run: () => openInfo(!infoOpen), enabled: !custom },
            {
              key: 'a',
              label: 'Toggle Annotate',
              run: () => (annotating ? leaveAnnotate() : enterAnnotate()),
              enabled: !custom && pieceId !== null,
            },
            {
              key: 'm',
              label: 'Metronome',
              run: () => showMetronomePanel(menu !== 'metronome'),
              enabled: !custom && pieceId !== null,
            },
            // Edge margin. In Annotate E is the Eraser, so only outside it.
            // T stays free for the Theory reference.
            {
              key: 'e',
              label: 'Toggle edge margin',
              run: () => setPhoto({ edgeMargin: !photo.edgeMargin }),
              enabled: !annotating && !trimView,
            },
            {
              key: 'b',
              label: 'Toggle notes banner',
              run: () => setPractice({ notesBarShown: !notesBarShown }),
              enabled: !!notes && !custom,
            },
            {
              key: 'f',
              label: 'Toggle full screen',
              run: () =>
                void toggleFullscreen().catch(() => flash('Full screen isn’t available here')),
              enabled: canFullscreen(),
            },
            // Favorite, Piece Details' key. In Annotate L is Layers, so only
            // outside it; left out without `edit`, like the heart in Info.
            {
              key: 'l',
              label: 'Toggle favorite',
              run: () => favoriteMutation.mutate(!favorite),
              enabled:
                canFavorite && !annotating && !custom && !!piece && !favoriteMutation.isPending,
            },
          ]}
          options={{ title: 'Sheet Viewer', wide: true, sections: shortcutSections }}
        />
      )}
      <header
        className={`relative z-20 shrink-0 border-b pt-[max(env(safe-area-inset-top),var(--titlebar-inset))] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] ${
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
                  height to spare): exit, the title, Notes, ⋯ and Annotate,
                  then the clock and the page cyclers pinned to the right
                  edge, so they never move as the clock's width changes.
                  (Annotate has its own rows, above.) */}
              <div className="flex h-14 items-center px-1">
                {closeButton}
                {queueButton}
                {titleBlock}
                {pieceId !== null && notesButton}
                {moreButton}
                <span className="mx-1 h-7 w-px shrink-0 bg-border" />
                {!custom && annotateButton}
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
            /* Three columns, the outer two equal, so the cyclers sit dead
               center — and in the same spot once Annotate swaps in its own
               toolbar. With no cyclers (lonePage), Play's title takes all
               the room the tools on the right leave. */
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
                  ? // Inline but under 1100px: Layers, Undo and Redo on the
                    // left; the tools sit by Done on the right.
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
                    {pieceId !== null && notesInline && notesButton}
                    {metronomeInline && !custom && pieceId !== null && metronomeButton}
                    {theoryInline && theoryButton}
                    {photoInline && photoButton}
                    {moreNeeded && moreButton}
                    {!custom && (
                      <>
                        <span className="mx-1 h-7 w-px shrink-0 bg-border" />
                        {annotateButton}
                      </>
                    )}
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
              {/* On an iPad (from TOOLS_ROW_RIGHT_MIN_WIDTH), the row sits at
                  the right, under Done, where the hand already is. A spacer,
                  not justify-end, so a row that overflows still scrolls from
                  its start. */}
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
            {photoPanel}
            {infoPanel}
            {notesPanel}
            {metronomePanel}
            {queuePanel}
            {layersPanel}
            {sizePanel}
            {stylePanel}
            {menu === 'more' && (
              // The tools that didn't fit in the toolbar, in its own order.
              <div className="absolute top-full right-2 z-50 mt-1.5 w-72 rounded-xl border border-border bg-paper p-3 shadow-xl [--sv-hover:var(--color-paper-hover)]">
                {!notesInline && pieceId !== null && (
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
                {!metronomeInline && !custom && pieceId !== null && (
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
        className={`relative min-h-0 flex-1 cursor-default overflow-hidden ${zoomed && !drawingTool ? 'touch-manipulation' : 'touch-pinch-zoom'} ${drawingTool ? 'select-none [-webkit-touch-callout:none]' : ''}`}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerCancel}
        onLostPointerCapture={onStagePointerCancel}
      >
        {/* A plain white mat. Its filter is set here, not by index.css's
            score-page rules, so the theme's treatment and the photo filters
            compose in one list (scoreFilter). The edge margin keeps the page
            clear of the screen's edges. */}
        {/* The filter is on the mat and the stage, never the marks laid
            over the page (their own layer below): an invert mustn't recolor
            annotations. Measured on an iPad, a filter on the page's canvas
            itself made turns slower (25–60ms, spikes past 100) than on the
            stage around it (under 40ms). */}
        <div style={{ filter: scoreFilter }} className="absolute inset-0 bg-white" />
        <div style={{ filter: scoreFilter }} className={`absolute inset-0 ${stageInset}`}>
          {stage}
        </div>
        {/* The marks, laid over the page from outside the filtered stage
            (same inset, so the same box). Only their own controls take the
            pointer; everything else reaches the stage underneath. */}
        {marksLayer && (
          <div className={`pointer-events-none absolute inset-0 ${stageInset}`}>
            <div data-marks-root className="relative h-full w-full">
              {marksLayer}
            </div>
          </div>
        )}
        {/* The notes bar: your notes' first line over the top of the page;
            tap it for Info, ✕ hides it for this piece (Info's "Show as
            banner" brings it back). Its own taps never turn. */}
        {showBar && (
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
                    everywhere else, cut to one line. */}
                <MarkdownText className="min-w-0 truncate text-[15px] [&_p]:inline">
                  {firstLine(notes)}
                </MarkdownText>
              </span>
            </button>
            <HitButton
              label="Hide the banner for this piece"
              onClick={() => setPractice({ notesBarShown: false })}
            >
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
      {annotating && (
        <div ref={holdWhileZoomed} className="pointer-events-none invisible fixed inset-0 z-[45]">
          {zoomedBar}
        </div>
      )}
      {evenPanelCard}
      {canEdit && piece && pieceId !== null && (
        <ManagePagesModal
          open={managePagesOpen}
          onClose={() => setManagePagesOpen(false)}
          title={piece.title}
          credit={credit}
          pageCount={piece.pageCount}
          skipStart={piece.skipStart}
          skipEnd={piece.skipEnd}
          onSave={(start, end) => skippedPagesMutation.mutateAsync({ start, end })}
          renderPage={(n) => (
            <img
              ref={cancelImageOnUnmount}
              src={getPieceThumbnailUrl(pieceId, n, thumbVersion(piece.fileHash))}
              alt=""
              draggable={false}
              className="score-page block h-auto w-full"
            />
          )}
        />
      )}
    </div>
  )
}

// An annotation color's dot: filled, or (hidden) the crossed-out circle in
// its color; ringed when it's the picked tool's.
function ColorDot({
  layer,
  hidden,
  picked = false,
  look,
}: {
  layer: number
  hidden: boolean
  picked?: boolean
  look: PageLook
}) {
  return hidden ? (
    <IconCircleOff size={24} stroke={2.2} style={{ color: layerColor(layer, look) }} />
  ) : (
    <span
      className="size-[22px] shrink-0 rounded-full"
      style={{
        background: layerColor(layer, look),
        boxShadow: picked
          ? '0 0 0 2px var(--color-paper), 0 0 0 4px var(--color-ink)'
          : 'inset 0 0 0 1px rgb(0 0 0 / 0.08)',
      }}
    />
  )
}

// One page of the preload window, drawn at the screen's own size when it
// loads, into a canvas kept off screen; the page on screen is a copy of it
// (ShownPage). A turn then only copies a finished drawing: measured on an
// iPad, showing a hidden 300ppi <img> cost 230–290ms a turn (WebKit draws an
// opacity-0 image only once it's shown, scaling the full page down then); a
// copy, 12–46ms.
//
// Why off screen rather than stacked canvases hidden at opacity 0 (14–33ms):
// on the iPad a canvas drawn while hidden could show softer than a
// half-resolution copy once revealed, though it held the full drawing
// (measured from device screenshots), until something made Safari redraw it,
// like a pinch-zoom. The visible canvas is drawn while it shows, every turn.
//
// The page is decoded from its downloaded file (createImageBitmap) and let
// go once drawn. A resize draws it again from the browser's cache.
function PageDrawing({
  src,
  width,
  height,
  rotated = '',
  delay = 0,
  onReady,
  onError,
}: {
  src: string
  width: number
  height: number
  // Drawn rotated (Even Out Pages): a RotatedPage as JSON, so it only redraws
  // when it really changes; empty for a page that isn't.
  rotated?: string
  // Waits this long before starting (ms): sliding, a page joining the
  // window is drawn after the slide, never during it.
  delay?: number
  onReady: (drawing: HTMLCanvasElement) => void
  onError: () => void
}) {
  const callbacks = useRef({ onReady, onError })
  useEffect(() => {
    callbacks.current = { onReady, onError }
  })
  // Only the first drawing waits; a redraw (a resize) starts at once.
  const startDelay = useRef(delay)
  useEffect(() => {
    if (!width || !height) return
    const delay = startDelay.current
    startDelay.current = 0
    let cancelled = false
    let drawn: HTMLCanvasElement | null = null
    const wait = new Promise<void>((resolve) => window.setTimeout(resolve, delay))
    wait
      .then(() => {
        if (cancelled) throw new Error('cancelled')
        return fetch(src)
      })
      .then((response) => {
        if (!response.ok) throw new Error(`page ${response.status}`)
        return response.blob()
      })
      .then((blob) => createImageBitmap(blob))
      .then((img) => {
        if (cancelled) {
          img.close()
          return
        }
        const dpr = window.devicePixelRatio || 1
        // Fit the score area in whole CSS pixels, never past the page's own
        // 300ppi pixels.
        const scale = Math.min(width / img.width, height / img.height, 1 / dpr)
        const cssWidth = Math.floor(img.width * scale)
        const cssHeight = Math.floor(img.height * scale)
        const canvas = document.createElement('canvas')
        const margin = drawPage(
          canvas,
          img,
          Math.round(cssWidth * dpr),
          Math.round(cssHeight * dpr),
          rotated ? (JSON.parse(rotated) as RotatedPage) : null,
        )
        canvas.dataset.rotated = rotated
        canvas.dataset.marginX = String(margin.x / dpr)
        canvas.dataset.marginY = String(margin.y / dpr)
        canvas.dataset.cssWidth = String(cssWidth)
        canvas.dataset.cssHeight = String(cssHeight)
        canvas.dataset.areaWidth = String(width)
        canvas.dataset.areaHeight = String(height)
        canvas.dataset.aspect = String(img.width / img.height)
        // Pages are 300ppi, so the paper's height in millimeters.
        canvas.dataset.mm = String((img.height / 300) * 25.4)
        img.close()
        drawn = canvas
        callbacks.current.onReady(canvas)
      })
      .catch(() => {
        if (!cancelled) callbacks.current.onError()
      })
    return () => {
      cancelled = true
      // Free its memory at once (iPad Safari caps what all canvases may
      // hold); the screen keeps its own copy.
      if (drawn) {
        drawn.width = 0
        drawn.height = 0
      }
    }
  }, [src, width, height, rotated])
  return null
}

// The page on screen: the current page's drawing copied onto the one
// visible canvas, before the frame is painted.
//
// It's shown at exactly its own pixel size, or the screen resamples it and
// fine detail goes soft: so its size is a whole number of CSS pixels (iPad
// Safari rounds a 689.5pt-wide canvas up to 690pt — stretching a 1379px
// drawing over 1380 screen pixels, measured from barline positions in an
// iPad screenshot), and it's placed on whole device pixels rather than
// centered with CSS.
//
// Pinch-zoomed in, the drawing alone would only magnify screen pixels, so
// the page's full 300ppi image is laid over it in the same spot (`sharp`) —
// transparent until loaded — and let go on zooming out, keeping memory and
// turns as they are unzoomed.
function ShownPage({
  drawing,
  src,
  label,
  sharp,
  lift,
  page,
  rotation,
  easeRotation,
}: {
  drawing: HTMLCanvasElement
  src: string
  label: string
  sharp: boolean
  // How far the page lifts to keep an open text box above the keyboard.
  lift: number
  // Its page number: the marks laid over it (marksPlace) are kept on exactly
  // its size and place, through variables on the marks' root.
  page: number
  // How far the page is rotated (Even Out Pages), in degrees. The drawing is
  // usually drawn that way; what it lacks (while the rotation is being set, or
  // until a new drawing lands) is made up by rotating it on screen.
  rotation: number
  easeRotation: boolean
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const ref = useRef<HTMLCanvasElement>(null)
  // The drawing's pixels, copied in. A drawing freed by a resize, its
  // replacement still on the way, is skipped: what's showing stays.
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || !drawing.width) return
    canvas.width = drawing.width
    canvas.height = drawing.height
    canvas.getContext('2d')?.drawImage(drawing, 0, 0)
  }, [drawing])
  // Its size and place. Drawn for this score area, at exactly its own size;
  // after a resize (rotation, the edge margin), the drawing it has is
  // stretched to fit the new area, centered, until the new one lands a
  // moment later — softer for that moment, but never out of place. Placed
  // from the score area's own resize observer, in the same frame as the
  // resize, never a frame behind it.
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const parent = wrap?.parentElement
    if (!wrap || !parent) return
    const place = () => {
      const area = parent.getBoundingClientRect()
      if (!area.width || !area.height) return
      const dpr = window.devicePixelRatio || 1
      let width = Number(drawing.dataset.cssWidth)
      let height = Number(drawing.dataset.cssHeight)
      const drawnFor =
        Number(drawing.dataset.areaWidth) === Math.round(area.width) &&
        Number(drawing.dataset.areaHeight) === Math.round(area.height)
      if (!drawnFor) {
        const scale = Math.min(area.width / width, area.height / height)
        width = Math.floor(width * scale)
        height = Math.floor(height * scale)
      }
      // Centered, then rounded to a device pixel on the screen itself (the
      // score area may start between pixels too).
      const snap = (start: number, room: number, size: number) =>
        Math.round((start + (room - size) / 2) * dpr) / dpr - start
      const marks = document.querySelector<HTMLElement>('[data-marks-root]')
      const box = {
        width: `${width}px`,
        height: `${height}px`,
        left: `${snap(area.left, area.width, width)}px`,
        top: `${snap(area.top, area.height, height)}px`,
      }
      for (const [side, value] of Object.entries(box)) {
        wrap.style.setProperty(side, value)
        marks?.style.setProperty(`--marks-${page}-${side}`, value)
      }
      // A rotated drawing can reach past the page's edges.
      const canvas = ref.current
      if (canvas) {
        const k = width / Number(drawing.dataset.cssWidth)
        const x = Number(drawing.dataset.marginX) * k
        const y = Number(drawing.dataset.marginY) * k
        canvas.style.left = `${-x}px`
        canvas.style.top = `${-y}px`
        canvas.style.width = `${width + 2 * x}px`
        canvas.style.height = `${height + 2 * y}px`
      }
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [drawing, page])
  const drawnRotated = drawing.dataset.rotated
    ? (JSON.parse(drawing.dataset.rotated) as RotatedPage)
    : null
  const about = drawnRotated && rotationAbout(drawnRotated.frame, drawnRotated.deg)
  const lacks = rotation - (drawnRotated?.deg ?? 0)
  return (
    <div
      ref={wrapRef}
      className={`absolute duration-200 ease-out motion-reduce:transition-none ${easeRotation ? 'transition-[transform,rotate]' : 'transition-transform'}`}
      style={{
        transform: lift ? `translateY(${-lift}px)` : undefined,
        rotate: lacks ? `${lacks}deg` : undefined,
      }}
    >
      <canvas ref={ref} role="img" aria-label={label} className="absolute block" />
      {/* Transparent until it loads, so the drawing shows meanwhile. */}
      {sharp && (
        <img
          src={src}
          alt=""
          aria-hidden
          draggable={false}
          className="absolute inset-0 block h-full w-full"
          style={
            about && drawnRotated
              ? {
                  clipPath: `inset(${drawnRotated.frame.top * 100}% ${(1 - drawnRotated.frame.right) * 100}% ${(1 - drawnRotated.frame.bottom) * 100}% ${drawnRotated.frame.left * 100}%)`,
                  rotate: `${about.deg}deg`,
                  transformOrigin: `${about.x * 100}% ${about.y * 100}%`,
                }
              : undefined
          }
        />
      )}
    </div>
  )
}

// A custom setlist entry's stand-in page in a setlist session: the Setlist
// PDF's Generated Program Page (drawProgramPage, internal/setlistpdf),
// drawn the same way at a Letter page's proportions — sized in real points
// against the page's width (1pt = PAGE_WIDTH / 612). From the mockup.
const PRINT_INK = '#1c1815'
const PRINT_FAINT = '#5c5349'
const PRINT_FAINTER = '#b3a99e'
const LETTER = { w: 612, h: 792 }
// The page's width, from the viewer area around it (its size container),
// not the page's own: the page isn't a container, so cqw units inside it
// are shares of the viewer's width.
const PAGE_WIDTH = `min(100cqw, calc(100cqh * ${LETTER.w} / ${LETTER.h}))`
const pt = (n: number) => `calc(${n} * ${PAGE_WIDTH} / ${LETTER.w})`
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
function PlaceholderPage({
  entry,
  wideColumn,
}: {
  entry: Extract<QueueItem, { kind: 'custom' }>
  wideColumn: boolean
}) {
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
          {entry.role && (
            <span className="font-sans uppercase" style={smallCaps}>
              {entry.role}
            </span>
          )}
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
              <div
                className="font-sans"
                style={{
                  fontSize: ps(12 * 1.08),
                  letterSpacing: '0.02em',
                  lineHeight: 1.4,
                  color: PRINT_FAINT,
                  width: column,
                }}
              >
                <MarkdownText>{entry.notes}</MarkdownText>
              </div>
            </>
          )}
          {entry.durationSeconds != null && (
            <span className="font-sans uppercase tabular-nums" style={smallCaps}>
              {formatDuration(entry.durationSeconds)}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

// A line on the mat (loading, or an error with its way out), drawn in print
// colors, since the mat is white in every theme and carries the theme's
// filter.
function StageMessage({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-[#5c5349] italic">
      {children}
    </div>
  )
}

// Its own taps never reach the stage, so trying again doesn't also turn.
function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={onClick}
      className="cursor-pointer font-medium text-[#3f5c3f] not-italic underline underline-offset-2"
    >
      Try again
    </button>
  )
}
