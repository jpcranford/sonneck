import { describe, expect, it } from 'vitest'
import { autoTrim, autoTrimMessage } from './autoTrim'
import { FULL_PAGE, type TrimBox } from './sheetViewerTrim'

const W = 850
const H = 1100

/** A letter page at 100ppi: `paper` everywhere, and black boxes in pixels
 * (left, top, right, bottom, the last two past the end), a large one as staves
 * (lines joined at each end), not a solid block. */
const page = (boxes: [number, number, number, number][], paper = 0) => {
  const ink = new Uint8Array(W * H).fill(paper)
  for (const [l, t, r, b] of boxes)
    for (let y = t; y < b; y++)
      for (let x = l; x < r; x++)
        if (r - l < 400 || (y - t) % 10 < 2 || y >= b - 2 || x < l + 2 || x >= r - 2)
          ink[y * W + x] = 230
  return ink
}
/** The trimmed frame in whole pixels, its soft-edge pixel taken off again. */
const trim = (ink: Uint8Array, frame: TrimBox = FULL_PAGE) => {
  const b = autoTrim(ink, W, H, frame)
  return (
    b &&
    [b.left * W + 1, b.top * H + 1, b.right * W - 1, b.bottom * H - 1].map((n) => Math.round(n))
  )
}
const MUSIC: [number, number, number, number] = [100, 150, 750, 900]
/** The frame whose edges are at these pixels. */
const at = (l: number, t: number, r: number, b: number): TrimBox => ({
  left: l / W,
  top: t / H,
  right: r / W,
  bottom: b / H,
})

describe('autoTrim', () => {
  it('draws the frame in to the ink, on white or grey paper', () => {
    expect(trim(page([MUSIC]))).toEqual([100, 150, 750, 900])
    expect(trim(page([MUSIC], 34))).toEqual([100, 150, 750, 900])
  })
  it('never moves an edge out, and leaves one that is already on ink', () => {
    const frame = at(300, 50, 800, 600)
    const b = autoTrim(page([MUSIC]), W, H, frame)!
    expect(b.left).toBe(frame.left)
    expect(b.bottom).toBe(frame.bottom)
    expect(Math.round(b.top * H)).toBe(149)
    expect(Math.round(b.right * W)).toBe(751)
  })
  it('leaves out what an edge was dragged past', () => {
    // A page number under the music: kept, until the bottom edge passes it.
    const ink = page([MUSIC, [420, 1040, 430, 1052]])
    expect(trim(ink)).toEqual([100, 150, 750, 1052])
    expect(trim(ink, at(0, 0, W, 1000))).toEqual([100, 150, 750, 900])
  })
  it('changes nothing the second time', () => {
    const ink = page([MUSIC, [420, 1040, 430, 1052]])
    const once = autoTrim(ink, W, H, FULL_PAGE)!
    expect(autoTrim(ink, W, H, once)).toEqual(once)
  })
  it('leaves out dust, but keeps a dot beside a note', () => {
    expect(trim(page([MUSIC, [40, 60, 43, 63], [800, 1000, 802, 1003]]))).toEqual([
      100, 150, 750, 900,
    ])
    expect(trim(page([MUSIC, [400, 140, 404, 144]]))).toEqual([100, 140, 750, 900])
  })
  it('keeps small print, a row of specks', () => {
    const print = Array.from({ length: 12 }, (_, i): [number, number, number, number] => [
      380 + i * 6,
      1020,
      383 + i * 6,
      1025,
    ])
    expect(trim(page([MUSIC, ...print]))).toEqual([100, 150, 750, 1025])
  })
  it('leaves out a scanner’s shadow and edge line, but not a brace', () => {
    expect(trim(page([MUSIC, [0, 0, 30, H]]))).toEqual([100, 150, 750, 900])
    expect(trim(page([MUSIC, [12, 100, 14, 900]]))).toEqual([100, 150, 750, 900])
    // Close to the page's edge, but right beside its staff.
    expect(
      trim(
        page([
          [30, 150, 750, 900],
          [16, 200, 24, 400],
        ]),
      ),
    ).toEqual([16, 150, 750, 900])
  })
  it('leaves a blank page and a picture alone', () => {
    expect(trim(page([]))).toBeNull()
    expect(trim(page([[40, 60, 43, 63]]))).toBeNull()
    const cover = page([
      [20, 20, 415, 1080],
      [435, 20, 830, 1080],
    ])
    expect(autoTrim(cover, W, H, FULL_PAGE)).toEqual(FULL_PAGE)
  })
  it('never makes a frame smaller than the least one', () => {
    const b = autoTrim(page([[400, 500, 440, 520]]), W, H, FULL_PAGE)!
    expect(b.right - b.left).toBeCloseTo(0.1)
    expect(b.bottom - b.top).toBeCloseTo(0.1)
    expect((b.left + b.right) / 2).toBeCloseTo(420 / W, 2)
  })
})

describe('autoTrimMessage', () => {
  const box = at(100, 150, 750, 900)
  const count = (p: number) => p - 1
  it('says what one page did', () => {
    expect(autoTrimMessage({}, { 2: box }, count)).toBe('Trimmed')
    expect(autoTrimMessage({ 2: box }, { 2: box }, count)).toBe('Nothing left to take off')
    expect(autoTrimMessage({}, { 2: null }, count)).toBe('This page looks blank')
  })
  it('counts the pages, naming blank ones as the viewer counts them', () => {
    expect(autoTrimMessage({}, { 2: box, 3: box }, count)).toBe('Trimmed all 2 pages')
    expect(autoTrimMessage({ 2: box }, { 2: box, 3: box, 4: null }, count)).toBe(
      'Trimmed 1 of 3 pages • Page 3 looks blank',
    )
    expect(autoTrimMessage({ 2: box }, { 2: box, 3: null, 4: null }, count)).toBe(
      'Nothing left to take off • Pages 2 and 3 look blank',
    )
    expect(autoTrimMessage({}, { 2: null, 3: null }, count)).toBe('Every page looks blank')
  })
})
