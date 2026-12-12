// Adjust Note Size (Piece Preparation's third step; design B of
// https://claude.ai/artifact/BT3V2BWfST5zgu3aEczUu8): how far apart each
// page's staff lines are printed, measured with a five-line ruler laid on
// a staff. Until Slice & Reflow, it only evens out note sizes across pages
// (a scan whose pages came out at different sizes). No markup, so the
// viewer and its mockup share it.

/** A piece's measurements, each the space between two staff lines as a
 * share of the page's height: one for all pages, and any page measured on
 * its own. */
export interface NoteSizes {
  all: number | null
  pages: Record<number, number>
}

export const NO_NOTE_SIZES: NoteSizes = { all: null, pages: {} }

/** The ruler on the page: its top-left corner and its height (top line to
 * bottom line), as shares of the page. Its width is fixed on screen. */
export interface StaffRuler {
  left: number
  top: number
  height: number
}

/** The ruler's height, as a share of the page: from a very small staff
 * to a very large one. */
export const RULER_MIN = 0.008
export const RULER_MAX = 0.25

/** Where a new ruler starts: a little left of center and above the
 * middle, sized like a common engraved staff. */
export const RULER_START: StaffRuler = { left: 0.3, top: 0.3, height: 0.026 }

/** The space between staff lines a ruler measures: five lines, four gaps. */
export function rulerSpace(ruler: StaffRuler): number {
  return ruler.height / 4
}

/** A ruler of the same place, sized to a measured space. */
export function rulerFor(ruler: StaffRuler, space: number | null): StaffRuler {
  return space === null ? ruler : { ...ruler, height: clampHeight(space * 4) }
}

const clampHeight = (h: number) => Math.min(RULER_MAX, Math.max(RULER_MIN, h))

/** The ruler moved by (dx, dy) shares of the page, kept on it.
 * `widthShare` is its width as a share of the page's. */
export function moveRuler(ruler: StaffRuler, dx: number, dy: number, widthShare: number) {
  return {
    ...ruler,
    left: Math.min(Math.max(0, ruler.left + dx), Math.max(0, 1 - widthShare)),
    top: Math.min(Math.max(0, ruler.top + dy), 1 - ruler.height),
  }
}

/** The ruler with its top or bottom line dragged by dy shares of the page;
 * the other line stays put. */
export function stretchRuler(ruler: StaffRuler, edge: 'top' | 'bottom', dy: number): StaffRuler {
  if (edge === 'bottom') {
    const height = clampHeight(Math.min(ruler.height + dy, 1 - ruler.top))
    return { ...ruler, height }
  }
  const bottom = ruler.top + ruler.height
  const height = clampHeight(Math.min(ruler.height - dy, bottom))
  return { ...ruler, top: bottom - height, height }
}

/** A page's measurement: its own, else the piece's, else none. */
export function noteSizeFor(sizes: NoteSizes, page: number): number | null {
  return sizes.pages[page] ?? sizes.all
}

/** How much larger to draw each page so their notes come out one size:
 * the page with the largest notes at 1, a page with notes half as large at
 * 2. All 1 until the piece has been measured. */
export function noteScales(sizes: NoteSizes, pages: readonly number[]): number[] {
  const spaces = pages.map((p) => noteSizeFor(sizes, p))
  if (spaces.some((s) => s === null || s <= 0)) return pages.map(() => 1)
  const largest = Math.max(...(spaces as number[]))
  return (spaces as number[]).map((s) => largest / s)
}

/** How many of the pages from `first` to `last` have a measurement of
 * their own. */
export function ownSizeCount(sizes: NoteSizes, first: number, last: number): number {
  let n = 0
  for (let p = first; p <= last; p++) if (p in sizes.pages) n++
  return n
}
