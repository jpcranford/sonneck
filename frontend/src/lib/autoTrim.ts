import { pageInk } from './pageMeasure'
import { pageList } from './sheetViewerEvenOut'
import { FULL_PAGE, sameFrame, TRIM_MIN, type TrimBox } from './sheetViewerTrim'
import { plural } from './localeFormat'

// Trim margins' Auto trim: draws a page's frame in to the ink inside it,
// from the page's 100ppi thumbnail (pageInk, lib/pageMeasure.ts). It only ever
// takes blank paper away: an edge never moves out, and one already on ink
// stays, so dragging an edge past something unwanted and then trimming leaves
// that thing out.

// Lengths in inches, at the thumbnail's own resolution.
/** Smaller than this in both directions, a lone mark is dust on the glass. */
const SPECK = 0.06
/** Unless it's this close to a larger mark: a staccato dot, a full stop. */
const NEAR = 0.15
/** A dark strip lying against the page's own edge, up to this share of the page
 * deep, is the scanner's shadow. */
const SHADOW = 0.1
/** So is a line running along that edge, this near it, longer than LINE, at
 * least four times as long as it's thick, and standing alone: a system's brace
 * is that shape too, but sits right beside its staff. */
const EDGE = 0.05
const LINE = 0.2
/** Specks this close together in a row at least WORD long and no taller than
 * TINY are small print (a plate number). */
const LETTERS = 0.08
const WORD = 0.25
const TINY = 0.12
/** With more of the frame than this in ink, it's a picture (a cover), with no
 * paper to take away. */
const PICTURE = 0.4
/** How much darker than the paper around it ink is (of 255). */
const CONTRAST = 56

interface Blob {
  left: number
  top: number
  right: number
  bottom: number
}
/** A patch of ink, and how much of it touches the frame's left, top, right and
 * bottom edges, in pixels. */
interface Patch extends Blob {
  touches: [number, number, number, number]
  /** How many pixels it has. */
  size: number
}

/** Whether two boxes are within `near` of each other. */
const beside = (a: Blob, b: Blob, near: number) =>
  a.right > b.left - near &&
  a.left < b.right + near &&
  a.bottom > b.top - near &&
  a.top < b.bottom + near

/** The paper's own shade inside the frame: the commonest of its lighter ones,
 * so a grey scan's paper isn't taken for ink. */
function paperShade(ink: Uint8Array, width: number, f: Blob) {
  const count = new Uint32Array(256)
  for (let y = f.top; y <= f.bottom; y++)
    for (let x = f.left, o = y * width; x <= f.right; x++) count[ink[o + x]]++
  let shade = 0
  for (let v = 1; v < 160; v++) if (count[v] > count[shade]) shade = v
  return shade
}

/** Each connected patch of ink in the frame, as the box around it. */
function blobs(ink: Uint8Array, width: number, f: Blob, least: number): Patch[] {
  const w = f.right - f.left + 1
  const h = f.bottom - f.top + 1
  const seen = new Uint8Array(w * h)
  const stack: number[] = []
  const found: Patch[] = []
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) continue
    seen[i] = 1
    if (ink[(f.top + Math.floor(i / w)) * width + f.left + (i % w)] < least) continue
    const b = { left: w, top: h, right: -1, bottom: -1 }
    const touches: Patch['touches'] = [0, 0, 0, 0]
    let size = 0
    stack.push(i)
    while (stack.length) {
      const j = stack.pop()!
      size++
      const x = j % w
      const y = (j - x) / w
      if (x < b.left) b.left = x
      if (x > b.right) b.right = x
      if (y < b.top) b.top = y
      if (y > b.bottom) b.bottom = y
      if (x === 0) touches[0]++
      if (y === 0) touches[1]++
      if (x === w - 1) touches[2]++
      if (y === h - 1) touches[3]++
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const n = ny * w + nx
          if (seen[n]) continue
          seen[n] = 1
          if (ink[(f.top + ny) * width + f.left + nx] >= least) stack.push(n)
        }
    }
    found.push({
      left: b.left + f.left,
      right: b.right + f.left,
      top: b.top + f.top,
      bottom: b.bottom + f.top,
      touches,
      size,
    })
  }
  return found
}

/** A frame drawn in to the ink inside it (0 is paper, 255 black), or null when
 * there's nothing in it but paper and dust. */
export function autoTrim(
  ink: Uint8Array,
  width: number,
  height: number,
  frame: TrimBox,
): TrimBox | null {
  const inch = Math.max(width, height) / 11
  const f = {
    left: Math.max(0, Math.floor(frame.left * width + 1e-6)),
    top: Math.max(0, Math.floor(frame.top * height + 1e-6)),
    right: Math.min(width, Math.ceil(frame.right * width - 1e-6)) - 1,
    bottom: Math.min(height, Math.ceil(frame.bottom * height - 1e-6)) - 1,
  }
  const all = blobs(ink, width, f, paperShade(ink, width, f) + CONTRAST)
  const area = (f.right - f.left + 1) * (f.bottom - f.top + 1)
  if (all.reduce((n, b) => n + b.size, 0) > area * PICTURE) return frame

  // The scanner's marks are looked for only along the page's own edges, where
  // the frame still reaches them.
  const across = [width, height, width, height]
  const reaches = [f.left === 0, f.top === 0, f.right === width - 1, f.bottom === height - 1]
  const along = (b: Blob, side: number) => {
    const w = b.right - b.left + 1
    const h = b.bottom - b.top + 1
    return side % 2 ? { deep: h, long: w } : { deep: w, long: h }
  }
  const shadow = (b: Patch) =>
    reaches.some((reached, side) => {
      const { deep, long } = along(b, side)
      return reached && b.touches[side] > long * 0.4 && deep < across[side] * SHADOW
    })
  const line = (b: Blob) =>
    reaches.some((reached, side) => {
      const { deep, long } = along(b, side)
      const far = [b.right + 1, b.bottom + 1, width - b.left, height - b.top][side]
      return reached && far < across[side] * EDGE && long > inch * LINE && long >= deep * 4
    })
  const small = (b: Blob) => Math.max(b.right - b.left, b.bottom - b.top) + 1 < inch * SPECK
  const near = inch * NEAR
  const marks = all.filter((b) => !shadow(b))
  const specks = marks.filter(small)
  const sure = marks.filter((b) => !small(b) && !line(b))
  const solid: Blob[] = [
    ...sure,
    ...marks.filter((b) => !small(b) && line(b) && sure.some((s) => beside(b, s, near))),
    // Bits of a shadow touch the page's edge; print doesn't.
    ...words(
      specks.filter((b) => !b.touches.some((n, side) => n > 0 && reaches[side])),
      inch,
    ),
  ]
  if (!solid.length) return null
  const box = { ...solid[0] }
  const take = (b: Blob) => {
    box.left = Math.min(box.left, b.left)
    box.top = Math.min(box.top, b.top)
    box.right = Math.max(box.right, b.right)
    box.bottom = Math.max(box.bottom, b.bottom)
  }
  solid.forEach(take)
  const edge = { ...box }
  for (const b of specks)
    if (
      (b.left < edge.left || b.right > edge.right || b.top < edge.top || b.bottom > edge.bottom) &&
      solid.some((s) => beside(b, s, near))
    )
      take(b)
  // A pixel around it for the ink's soft edge, never past the frame.
  const out = {
    left: Math.max(frame.left, (box.left - 1) / width),
    top: Math.max(frame.top, (box.top - 1) / height),
    right: Math.min(frame.right, (box.right + 2) / width),
    bottom: Math.min(frame.bottom, (box.bottom + 2) / height),
  }
  return {
    ...atLeast(out.left, out.right, frame.left, frame.right, 'left', 'right'),
    ...atLeast(out.top, out.bottom, frame.top, frame.bottom, 'top', 'bottom'),
  } as TrimBox
}

/** Rows of specks close enough together to be small print, each as one box. A
 * dirty photocopy has thousands of specks and no way to tell: none, then. */
function words(specks: Blob[], inch: number): Blob[] {
  if (specks.length > 2000) return []
  const left = new Set(specks)
  const found: Blob[] = []
  for (const first of specks) {
    if (!left.delete(first)) continue
    const row = [first]
    const box = { left: first.left, top: first.top, right: first.right, bottom: first.bottom }
    for (let i = 0; i < row.length; i++)
      for (const b of left)
        if (beside(row[i], b, inch * LETTERS)) {
          left.delete(b)
          row.push(b)
          box.left = Math.min(box.left, b.left)
          box.top = Math.min(box.top, b.top)
          box.right = Math.max(box.right, b.right)
          box.bottom = Math.max(box.bottom, b.bottom)
        }
    if (row.length > 4 && box.right - box.left > inch * WORD && box.bottom - box.top < inch * TINY)
      found.push(box)
  }
  return found
}

/** Widened about its middle to the least a frame may measure (TRIM_MIN), inside
 * the old one. */
function atLeast(a: number, b: number, min: number, max: number, from: string, to: string) {
  const need = Math.min(TRIM_MIN, max - min)
  if (b - a >= need) return { [from]: a, [to]: b }
  const start = Math.min(Math.max(min, (a + b - need) / 2), max - need)
  return { [from]: start, [to]: start + need }
}

/** autoTrim on a page's image, by its address, in the browser. */
export async function autoTrimImage(url: string, frame: TrimBox): Promise<TrimBox | null> {
  const { ink, width, height } = await pageInk(url)
  return autoTrim(ink, width, height, frame)
}

/** What Auto trim or Auto all pages did, for its message: the pages' frames
 * before, and the ones found (null for a page with no ink). `number` names a
 * page as the viewer counts it. */
export function autoTrimMessage(
  before: Record<number, TrimBox>,
  found: Record<number, TrimBox | null>,
  number: (page: number) => number,
): string {
  const pages = Object.keys(found).map(Number)
  const blank = pages.filter((p) => found[p] === null)
  const trimmed = pages.filter((p) => {
    const box = found[p]
    return box && !sameFrame(box, before[p] ?? FULL_PAGE)
  })
  if (blank.length === pages.length)
    return pages.length === 1 ? 'This page looks blank' : 'Every page looks blank'
  if (pages.length === 1) return trimmed.length ? 'Trimmed' : 'Nothing left to take off'
  const said = [
    trimmed.length === 0
      ? 'Nothing left to take off'
      : trimmed.length === pages.length
        ? `Trimmed all ${pages.length} pages`
        : `Trimmed ${trimmed.length} of ${pages.length} pages`,
  ]
  if (blank.length) {
    const list = pageList(blank.map(number))
    said.push(
      `${list[0].toUpperCase()}${list.slice(1)} ${plural(blank.length, { one: 'looks', other: 'look' })} blank`,
    )
  }
  return said.join(' • ')
}
