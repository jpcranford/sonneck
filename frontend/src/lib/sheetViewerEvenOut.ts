import type { EvenOut, NoteSizes } from '../api/types'
import type { PageMeasure } from './pageMeasure'
import { commonSize } from './pageMeasure'
import { counted } from './localeFormat'

// Even Out Pages (Piece Preparation's third step; S1 and M3 of
// https://claude.ai/artifact/8Y17Ajmff4JToSMJCPzgFc): each page rotated level
// and its notes measured, by the automatic buttons (lib/pageMeasure.ts) or
// by hand (the sliders, or lib/sheetViewerStaffRuler.ts' ruler). Until Slice
// & Reflow, measuring only evens out note sizes across pages (a scan whose
// pages came out at different sizes). No markup, so the viewer and its
// mockup share it.

/** Each rotated page's rotation in degrees, clockwise when positive, as in
 * CSS; a page that isn't rotated has none. */
export type PageRotations = EvenOut['rotations']

/** A piece that hasn't been measured. */
export const NO_NOTE_SIZES: NoteSizes = { all: null, pages: {} }

/** The furthest a page is rotated by hand, either way, and by how much at a
 * time. */
export const ROTATION_MAX = 3
export const ROTATION_STEP = 0.05
/** A page tilted less than this is left as it is. */
export const ROTATION_LEAST = 0.1
/** Pages whose notes are within this of each other count as one size. */
export const SAME_SIZE = 0.02

const hundredths = (deg: number) => Math.round(deg * 100) / 100

/** "0.68° left", or "0°". */
export function rotationLabel(deg: number): string {
  const d = hundredths(deg)
  return d === 0 ? '0°' : `${Math.abs(d).toFixed(2)}° ${d < 0 ? 'left' : 'right'}`
}

/** The rotations with one page's set (none at 0). */
export function withRotation(rotations: PageRotations, page: number, deg: number): PageRotations {
  const d = hundredths(Math.min(ROTATION_MAX, Math.max(-ROTATION_MAX, deg)))
  const { [page]: _, ...rest } = rotations
  void _
  return d === 0 ? rest : { ...rest, [page]: d }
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

/** The sizes with one page measured by hand. The first page measured also
 * stands for the rest, and keeps doing so while it's still the only one. */
export function withSize(sizes: NoteSizes, page: number, space: number): NoteSizes {
  const own = Object.keys(sizes.pages)
  const alone = own.length === 1 && page in sizes.pages && sizes.pages[page] === sizes.all
  if (sizes.all === null || alone) return { all: space, pages: { [page]: space } }
  return { all: sizes.all, pages: { ...sizes.pages, [page]: space } }
}

/** One size for every page. */
export const sameSize = (space: number): NoteSizes => ({ all: space, pages: {} })

/** Whether a page's size differs from the piece's enough to say so. */
export function differsInSize(sizes: NoteSizes, page: number): boolean {
  const own = noteSizeFor(sizes, page)
  return own !== null && sizes.all !== null && Math.abs(own / sizes.all - 1) >= SAME_SIZE
}

/** Whether a page has been rotated, or given a size unlike the rest. */
export function isAdjusted({ rotations, sizes }: EvenOut, page: number): boolean {
  return !!rotations[page] || differsInSize(sizes, page)
}

/** What the automatic buttons found: a page they couldn't read is null. */
export type Measured = Record<number, PageMeasure | null>

/** The settings after the automatic buttons measured these pages: each
 * rotated level, and given its own size where it differs from the others.
 * Pages they couldn't read, and pages not measured, stay as they were.
 * `everyPage`: these are all the piece's pages, so their common size
 * becomes the piece's. */
export function applyMeasured(now: EvenOut, measured: Measured, everyPage: boolean): EvenOut {
  let { rotations } = now
  const read = Object.entries(measured).filter((e): e is [string, PageMeasure] => e[1] !== null)
  if (!read.length) return now
  for (const [page, m] of read)
    rotations = withRotation(
      rotations,
      Number(page),
      Math.abs(m.tilt) < ROTATION_LEAST ? 0 : -m.tilt,
    )
  const common = commonSize(
    read.map(([, m]) => m.space),
    SAME_SIZE,
  ).size
  const all = everyPage || now.sizes.all === null ? common : now.sizes.all
  const pages = { ...now.sizes.pages }
  for (const [page, m] of read) {
    if (Math.abs(m.space / all - 1) < SAME_SIZE) delete pages[Number(page)]
    else pages[Number(page)] = m.space
  }
  return { rotations, sizes: { all, pages } }
}

/** The settings as saved: no page keeps a size of its own that's the
 * piece's anyway. */
export function tidyEvenOut({ rotations, sizes }: EvenOut): EvenOut {
  const pages = Object.fromEntries(
    Object.entries(sizes.pages).filter(([, space]) => space !== sizes.all),
  )
  return { rotations, sizes: { all: sizes.all, pages } }
}

/** How many of the pages from `first` to `last` are rotated, and how many
 * differ in size from the rest. */
export function evenOutCounts({ rotations, sizes }: EvenOut, first: number, last: number) {
  let rotated = 0
  let resized = 0
  for (let p = first; p <= last; p++) {
    if (rotations[p]) rotated++
    if (differsInSize(sizes, p)) resized++
  }
  return { rotated, resized }
}

/** The step's status in Piece Preparation, once done. */
export function evenOutStatus(counts: { rotated: number; resized: number }): string {
  const parts = []
  if (counts.rotated) parts.push(`${counts.rotated} straightened`)
  if (counts.resized) parts.push(`${counts.resized} resized`)
  return parts.join(', ') || 'Already even'
}

// "page 6", "pages 1 and 2", or just how many when they'd run on.
export const pageList = (pages: number[]) =>
  pages.length === 1
    ? `page ${pages[0]}`
    : pages.length > 4
      ? counted(pages.length, 'page')
      : `pages ${pages.slice(0, -1).join(', ')} and ${pages[pages.length - 1]}`

/** What Auto all pages did, for its message. `number` names a page as the
 * viewer counts it. */
export function measuredMessage(
  settings: EvenOut,
  measured: Measured,
  number: (page: number) => number,
): string {
  const pages = Object.keys(measured).map(Number)
  const unread = pages.filter((p) => measured[p] === null)
  if (unread.length === pages.length)
    return pages.length === 1
      ? "Couldn't find the staves on this page"
      : "Couldn't find the staves on any page"
  const rotated = pages.filter((p) => settings.rotations[p])
  const resized = pages.filter((p) => measured[p] && differsInSize(settings.sizes, p))
  const said = [
    rotated.length === 0
      ? pages.length === 1
        ? 'Already straight'
        : 'The pages are already straight'
      : pages.length === 1
        ? `Straightened by ${Math.abs(settings.rotations[pages[0]]).toFixed(2)}°`
        : `Straightened ${rotated.length} of ${pages.length} pages`,
  ]
  if (pages.length > 1 && resized.length)
    said.push(`Evened out the notes on ${pageList(resized.map(number))}`)
  if (unread.length) said.push(`Couldn't find the staves on ${pageList(unread.map(number))}`)
  return said.join(' • ')
}

/** The settings with a page put back: not rotated, and the piece's size. */
export function resetPage({ rotations, sizes }: EvenOut, page: number): EvenOut {
  const { [page]: own, ...pages } = sizes.pages
  // The only page measured, so its size was all there was.
  const nothingElse = own === sizes.all && !Object.keys(pages).length
  return {
    rotations: withRotation(rotations, page, 0),
    sizes: { all: nothingElse ? null : sizes.all, pages },
  }
}
