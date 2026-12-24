// The staff ruler (Even Out Pages; design B of
// https://claude.ai/artifact/BT3V2BWfST5zgu3aEczUu8): a five-line ruler laid
// on a staff and stretched to fit, which measures how far apart the page's
// staff lines are printed. Its math, for
// components/SheetViewerStaffRuler.tsx.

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
