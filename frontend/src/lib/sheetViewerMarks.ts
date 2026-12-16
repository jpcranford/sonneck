import { getStrokeOutlinePoints, getStrokePoints } from 'perfect-freehand'

// The Sheet Viewer's annotation marks, shared by the mockup and (from Phase
// 18) the real viewer. Every position is a share of the page — x of its
// width, y of its height, both 0–1 — so a mark lands in the same place at
// any render size; sizes are a percent of the page's width.

export type MarkPoint = [x: number, y: number, pressure: number]
export type StrokeMark = {
  id: string
  kind: 'stroke'
  tool: 'pen' | 'highlighter'
  layer: number
  size: number
  points: MarkPoint[]
  // Drawn with a stylus: its pressure shapes the line. Otherwise the
  // pressure is simulated from speed.
  pressure: boolean
}
export type TextMark = {
  id: string
  kind: 'text'
  layer: number
  x: number
  // The first line's baseline. Lines are 1.25 of the size apart, and the
  // first line's box starts one size above its baseline.
  y: number
  size: number
  // Markdown and :shortcodes:; a newline starts a new line.
  text: string
  italic?: boolean
}

// A box as shares of the page: x of its width, y of its height.
export type PageBox = { left: number; top: number; right: number; bottom: number }
export const TEXT_LINE_HEIGHT = 1.25
export type Mark = StrokeMark | TextMark

// How a stroke is traced and outlined (perfect-freehand's options, plus the
// two worked around below). The pen follows the Pencil closely, so short
// strokes (ticks, commas, fingering numbers) keep their shape; the
// highlighter keeps one width, like a chisel tip, and smooths more. Neither
// tapers; both ends are round. Tuned in the pen playground
// (/mockup/pen-playground). The PDF export draws the same outline
// (internal/annotpdf's strokeTunings, strokeScale and viewerStroke): keep
// them in step, and regenerate its fixtures (testdata/freehand-fixtures.mjs).
export type StrokeTuning = {
  /** 0–1: how far each drawn point lags toward the pen. Lower traces closer. */
  streamline: number
  /** 0–1: how far apart the outline's nodes must be, as a share of the size. */
  smoothing: number
  /** 0–1: how much pressure (real or simulated) thins the line. */
  thinning: number
  /** Taper at each end, as a share of the page's width (0: none). */
  taperStart: number
  taperEnd: number
  /** Round ends (false: flat). */
  capStart: boolean
  capEnd: boolean
}
export const STROKE_TUNING: Record<StrokeMark['tool'], StrokeTuning> = {
  pen: {
    streamline: 0.2,
    smoothing: 0.25,
    thinning: 0.5,
    taperStart: 0,
    taperEnd: 0,
    capStart: true,
    capEnd: true,
  },
  highlighter: {
    streamline: 0.5,
    smoothing: 0.5,
    thinning: 0,
    taperStart: 0,
    taperEnd: 0,
    capStart: true,
    capEnd: true,
  },
}

// perfect-freehand works in its own units and has two fixed thresholds that
// eat short strokes: it skips outline points within 3 units of the end, and
// skips input points until the stroke has run one pen width. Strokes are
// worked out 10× larger, so the first is a tenth of a unit of the page;
// the second is skipped by tracing the points with no size of their own.
const STROKE_SCALE = 10

// The stroke's outline as an SVG path, in a box `width` units wide and
// `width / aspect` tall. `last`: the stroke is finished, so its final
// point is drawn exactly where the pen lifted.
export function strokePath(
  mark: StrokeMark,
  width: number,
  aspect: number,
  last = true,
  tuning: StrokeTuning = STROKE_TUNING[mark.tool],
) {
  const scale = width * STROKE_SCALE
  const h = scale / aspect
  const size = (mark.size / 100) * scale
  const traced = getStrokePoints(
    mark.points.map(([x, y, p]) => [x * scale, y * h, p]),
    { size: Number.EPSILON, streamline: tuning.streamline, last },
  )
  const outline = getStrokeOutlinePoints(traced, {
    size,
    thinning: tuning.thinning,
    smoothing: tuning.smoothing,
    simulatePressure: !mark.pressure,
    start: { taper: tuning.taperStart * scale, cap: tuning.capStart },
    end: { taper: tuning.taperEnd * scale, cap: tuning.capEnd },
    last,
  })
  return pathFromOutline(outline, 1 / STROKE_SCALE)
}

// perfect-freehand's own outline-to-path helper (its README): quadratic
// curves through the midpoints, closed. `k` scales the points back down.
function pathFromOutline(outline: number[][], k = 1) {
  if (outline.length < 4) return ''
  const points = outline.map(([x, y]) => [x * k, y * k])
  const mid = (a: number, b: number) => ((a + b) / 2).toFixed(2)
  let [a, b] = points
  const c = points[2]
  let d = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${mid(b[0], c[0])},${mid(b[1], c[1])} T`
  for (let i = 2; i < points.length - 1; i++) {
    a = points[i]
    b = points[i + 1]
    d += `${mid(a[0], b[0])},${mid(a[1], b[1])} `
  }
  return `${d}Z`
}

// Marks wholly off the page are never kept (the server drops them too,
// repo.StrokeTouchesPage): a stroke may run off an edge as long as one of
// its points is on the page.
// A pen stroke drawn without a stylus (mouse, trackpad, finger) is eased as
// it's drawn (option A of https://claude.ai/artifact/LTu1bg5gS9B5FJYzTwY96L):
// a slow mouse reports whole-pixel steps, and the library's own speed
// pressure swelled the line there until it traced the staircase. Each point
// lags toward the pointer — strongly for steps under a tenth of the pen's
// width, lightly from a whole width on, so a fast line keeps up — and takes
// a pressure of its own, a little over 0.5 when slow and under when fast
// (MOUSE_PRESSURE_SWING), eased between points. The stroke is then saved
// with `pressure: true`, so it draws from these points; a stroke saved
// before (`pressure: false`) still draws as it always did.
export const MOUSE_PRESSURE_SWING = 0.08
const MOUSE_EASE_SLOW = 0.8
const MOUSE_EASE_FAST = 0.2
const MOUSE_PRESSURE_EASE = 0.3

/** The next point of a pen stroke drawn without a stylus: `last` is the
 * stroke's last (eased) point, `raw` where the pointer is, `size` the pen's
 * size (percent of the page's width), `aspect` the page's width over its
 * height (points are shares of width and of height). */
export function easeMousePoint(
  last: MarkPoint,
  raw: [number, number],
  size: number,
  aspect: number,
): MarkPoint {
  const width = size / 100
  const dx = raw[0] - last[0]
  const dy = (raw[1] - last[1]) / aspect
  const d = Math.hypot(dx, dy)
  const t = Math.min(1, Math.max(0, (d / width - 0.1) / 0.9))
  const lag = MOUSE_EASE_SLOW + (MOUSE_EASE_FAST - MOUSE_EASE_SLOW) * t
  const step = d * (1 - lag)
  const target = 0.5 + MOUSE_PRESSURE_SWING * (1 - 2 * Math.min(1, step / width))
  return [
    last[0] + (raw[0] - last[0]) * (1 - lag),
    last[1] + (raw[1] - last[1]) * (1 - lag),
    last[2] + (target - last[2]) * MOUSE_PRESSURE_EASE,
  ]
}

export function strokeTouchesPage(mark: StrokeMark) {
  return mark.points.some(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1)
}

// A text's rough width, as a share of the page width (about half an em a
// character, its longest line), for when its drawn box isn't known.
const textLines = (mark: TextMark) => mark.text.split('\n')
const textWidth = (mark: TextMark) =>
  (mark.size / 100) * 0.5 * Math.max(...textLines(mark).map((l) => l.length))

// Does an eraser moved from a to b (page shares) with the given radius (a
// share of the page width) touch the mark? Measured in page-width units, so
// a circle stays round on any page shape. A text's drawn box, when known
// (it wraps at the page's edge), stands in for its estimated one.
export function eraserTouches(
  mark: Mark,
  a: [number, number],
  b: [number, number],
  radius: number,
  aspect: number,
  textBox?: PageBox,
) {
  const u = (p: readonly number[]): Vec => [p[0], p[1] / aspect]
  const ea = u(a)
  const eb = u(b)
  if (mark.kind === 'text')
    return segmentBoxDistance(ea, eb, textBoxUnits(mark, aspect, textBox)) <= radius
  const reach = radius + mark.size / 200
  const pts = mark.points.map(u)
  if (pts.length === 1) return pointSegmentDistance(pts[0], ea, eb) <= reach
  for (let i = 0; i < pts.length - 1; i++) {
    if (segmentDistance(ea, eb, pts[i], pts[i + 1]) <= reach) return true
  }
  return false
}

// A text mark's box in page-width units (y divided by the aspect): its
// drawn box when known, else the estimate.
function textBoxUnits(mark: TextMark, aspect: number, textBox?: PageBox) {
  if (textBox)
    return {
      left: textBox.left,
      right: textBox.right,
      top: textBox.top / aspect,
      bottom: textBox.bottom / aspect,
    }
  const s = mark.size / 100
  const top = mark.y / aspect - s
  return {
    left: mark.x,
    right: mark.x + textWidth(mark),
    top,
    bottom: top + s * TEXT_LINE_HEIGHT * textLines(mark).length,
  }
}

type Vec = [number, number]
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1]
const cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0]

function pointSegmentDistance(p: Vec, a: Vec, b: Vec) {
  const ab = sub(b, a)
  const len = dot(ab, ab)
  const t = len ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / len)) : 0
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t)
}

function segmentDistance(a: Vec, b: Vec, c: Vec, d: Vec) {
  const ab = sub(b, a)
  const cd = sub(d, c)
  const denom = cross(ab, cd)
  if (denom !== 0) {
    const t = cross(sub(c, a), cd) / denom
    const s = cross(sub(c, a), ab) / denom
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return 0
  }
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  )
}

function segmentBoxDistance(
  a: Vec,
  b: Vec,
  box: { left: number; right: number; top: number; bottom: number },
) {
  const inside = (p: Vec) =>
    p[0] >= box.left && p[0] <= box.right && p[1] >= box.top && p[1] <= box.bottom
  if (inside(a) || inside(b)) return 0
  const tl: Vec = [box.left, box.top]
  const tr: Vec = [box.right, box.top]
  const br: Vec = [box.right, box.bottom]
  const bl: Vec = [box.left, box.bottom]
  return Math.min(
    segmentDistance(a, b, tl, tr),
    segmentDistance(a, b, tr, br),
    segmentDistance(a, b, br, bl),
    segmentDistance(a, b, bl, tl),
  )
}

// One step of the undo history: the marks a stroke added, or the marks an
// eraser gesture removed (a selection moved or recolored is both: the old
// marks removed, the new ones, with the same ids, added on top) with where each sat in the page's list (so an undo
// puts it back at the same depth). `key` names the page it happened on.
export type MarkChange = {
  key: string
  added: Mark[]
  removed: { mark: Mark; index: number }[]
  // What it was, for the Undo/Redo pill, when the marks alone don't say
  // (a selection moved, recolored, duplicated or deleted).
  what?: string
}

// The page's marks with a change undone or redone.
export function applyChange(marks: Mark[], change: MarkChange, direction: 'undo' | 'redo') {
  if (direction === 'redo') {
    const gone = new Set(change.removed.map((r) => r.mark.id))
    return [...marks.filter((m) => !gone.has(m.id)), ...change.added]
  }
  const added = new Set(change.added.map((m) => m.id))
  const out = marks.filter((m) => !added.has(m.id))
  for (const { mark, index } of [...change.removed].sort((x, y) => x.index - y.index)) {
    out.splice(Math.min(index, out.length), 0, mark)
  }
  return out
}

// What an eraser gesture took: the marks in the page's list as the gesture
// began (`before`) that are no longer there, with their places in it.
export function removedSince(before: Mark[], removedIds: ReadonlySet<string>) {
  return before.map((mark, index) => ({ mark, index })).filter((r) => removedIds.has(r.mark.id))
}

// Select (the lasso). A loop is the points the finger or pen went through,
// as shares of the page, closed from its last point back to its first.

function insideLoop(p: Vec, loop: Vec[]) {
  let inside = false
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = loop[i]
    const [xj, yj] = loop[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
      inside = !inside
  }
  return inside
}

/** Does the loop touch the mark: enclose any part of it, or cross it? A
 * text mark goes by its box (its drawn one when known). */
export function lassoTouches(
  mark: Mark,
  loop: [number, number][],
  aspect: number,
  textBox?: PageBox,
) {
  if (loop.length < 3) return false
  const u = (p: readonly number[]): Vec => [p[0], p[1] / aspect]
  const poly = loop.map(u)
  const edges = poly.map((p, i) => [p, poly[(i + 1) % poly.length]] as const)
  if (mark.kind === 'text') {
    const box = textBoxUnits(mark, aspect, textBox)
    const corners: Vec[] = [
      [box.left, box.top],
      [box.right, box.top],
      [box.right, box.bottom],
      [box.left, box.bottom],
    ]
    if (corners.some((c) => insideLoop(c, poly))) return true
    return edges.some(([a, b]) => segmentBoxDistance(a, b, box) === 0)
  }
  const pts = mark.points.map(u)
  if (pts.some((p) => insideLoop(p, poly))) return true
  const reach = mark.size / 200
  return edges.some(([a, b]) =>
    pts.length === 1
      ? pointSegmentDistance(pts[0], a, b) <= reach
      : pts.some((p, i) => i > 0 && segmentDistance(a, b, pts[i - 1], p) <= reach),
  )
}

/** The topmost mark at a point (page shares) within `reach` (a share of
 * the page's width), skipping any the filter leaves out. */
export function markAt(
  marks: Mark[],
  p: [number, number],
  reach: number,
  aspect: number,
  textBoxes?: ReadonlyMap<string, PageBox>,
  include: (m: Mark) => boolean = () => true,
) {
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i]
    if (include(m) && eraserTouches(m, p, p, reach, aspect, textBoxes?.get(m.id))) return m
  }
  return null
}

/** The box around marks, as shares of the page (a stroke's width included;
 * a text mark's drawn box when known). Null for no marks. */
export function marksBounds(
  marks: Mark[],
  aspect: number,
  textBoxes?: ReadonlyMap<string, PageBox>,
): PageBox | null {
  let box: PageBox | null = null
  const grow = (b: PageBox) => {
    box = box
      ? {
          left: Math.min(box.left, b.left),
          top: Math.min(box.top, b.top),
          right: Math.max(box.right, b.right),
          bottom: Math.max(box.bottom, b.bottom),
        }
      : b
  }
  for (const m of marks) {
    if (m.kind === 'text') {
      const drawn = textBoxes?.get(m.id)
      const t = textBoxUnits(m, aspect)
      grow(
        drawn ?? { left: t.left, right: t.right, top: t.top * aspect, bottom: t.bottom * aspect },
      )
      continue
    }
    const half = m.size / 200
    for (const [x, y] of m.points)
      grow({
        left: x - half,
        right: x + half,
        top: y - half * aspect,
        bottom: y + half * aspect,
      })
  }
  return box
}

/** A mark moved by dx, dy (shares of the page). */
export function offsetMark(mark: Mark, dx: number, dy: number): Mark {
  if (mark.kind === 'text') return { ...mark, x: mark.x + dx, y: mark.y + dy }
  return { ...mark, points: mark.points.map(([x, y, p]): MarkPoint => [x + dx, y + dy, p]) }
}

/** A move kept on the page: the box may go up to each edge, never past it
 * (a box already past an edge may stay there, not go further). */
export function clampMove(box: PageBox, dx: number, dy: number): [number, number] {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
  return [
    clamp(dx, Math.min(0, -box.left), Math.max(0, 1 - box.right)),
    clamp(dy, Math.min(0, -box.top), Math.max(0, 1 - box.bottom)),
  ]
}
