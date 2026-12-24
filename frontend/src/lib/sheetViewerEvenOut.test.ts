import { describe, expect, it } from 'vitest'
import type { EvenOut } from '../api/types'
import { placeTrimmed, trimExtent } from './sheetViewerTrim'
import {
  NO_NOTE_SIZES,
  applyMeasured,
  differsInSize,
  evenOutCounts,
  evenOutStatus,
  isAdjusted,
  measuredMessage,
  noteScales,
  noteSizeFor,
  tidyEvenOut,
  rotationLabel,
  withSize,
  withRotation,
} from './sheetViewerEvenOut'

const NONE: EvenOut = { rotations: {}, sizes: NO_NOTE_SIZES }
const m = (tilt: number, space: number) => ({ tilt, space, staffTop: 0.2 })
// Allegro's seven pages, as measured.
const ALLEGRO = {
  1: m(-0.34, 0.0072),
  2: m(0.54, 0.0072),
  3: m(0, 0.00715),
  4: m(0.33, 0.00725),
  5: m(0.68, 0.00725),
  6: m(-0.29, 0.00822),
  7: m(-0.07, 0.00717),
}

describe('rotations', () => {
  it('names a rotation by its side', () => {
    expect(rotationLabel(-0.68)).toBe('0.68° left')
    expect(rotationLabel(0.3)).toBe('0.30° right')
    expect(rotationLabel(0.001)).toBe('0°')
  })

  it('keeps only rotated pages, within reach', () => {
    expect(withRotation({}, 2, 0.1 + 0.2)).toEqual({ 2: 0.3 })
    expect(withRotation({ 2: 0.3 }, 2, 0)).toEqual({})
    expect(withRotation({}, 2, -9)).toEqual({ 2: -3 })
  })
})

describe('note size by hand', () => {
  it('lets the first page measured stand for the rest while it is the only one', () => {
    let sizes = withSize(NO_NOTE_SIZES, 1, 0.006)
    sizes = withSize(sizes, 1, 0.007)
    expect(sizes).toEqual({ all: 0.007, pages: { 1: 0.007 } })
    sizes = withSize(sizes, 6, 0.008)
    expect(sizes).toEqual({ all: 0.007, pages: { 1: 0.007, 6: 0.008 } })
    // Now page 1's is its own.
    expect(withSize(sizes, 1, 0.0075).all).toBe(0.007)
  })

  it('saves no size of its own for a page that has the piece’s', () => {
    expect(
      tidyEvenOut({ rotations: {}, sizes: { all: 0.007, pages: { 1: 0.007, 6: 0.008 } } }),
    ).toEqual({ rotations: {}, sizes: { all: 0.007, pages: { 6: 0.008 } } })
  })
})

describe('the automatic buttons', () => {
  it('levels the crooked pages and tells apart only a real difference in size', () => {
    const done = applyMeasured(NONE, ALLEGRO, true)
    expect(done.rotations).toEqual({ 1: 0.34, 2: -0.54, 4: -0.33, 5: -0.68, 6: 0.29 })
    expect(Object.keys(done.sizes.pages)).toEqual(['6'])
    expect(differsInSize(done.sizes, 6)).toBe(true)
    expect(differsInSize(done.sizes, 5)).toBe(false)
    // Every page but the two that were straight and the common size.
    expect([1, 2, 3, 4, 5, 6, 7].filter((p) => isAdjusted(done, p))).toEqual([1, 2, 4, 5, 6])
    const counts = evenOutCounts(done, 1, 7)
    expect(counts).toEqual({ rotated: 5, resized: 1 })
    expect(evenOutStatus(counts)).toBe('5 straightened, 1 resized')
    expect(measuredMessage(done, ALLEGRO, (p) => p)).toBe(
      'Straightened 5 of 7 pages • Evened out the notes on page 6',
    )
  })

  it('leaves a page it cannot read, and pages it did not measure, as they were', () => {
    const before = applyMeasured(NONE, ALLEGRO, true)
    const after = applyMeasured(before, { 5: null, 6: m(0.5, 0.0072) }, false)
    expect(after.rotations).toEqual({ ...before.rotations, 6: -0.5 })
    expect(after.sizes).toEqual({ all: before.sizes.all, pages: {} })
    expect(applyMeasured(before, { 5: null }, false)).toBe(before)
  })

  it('names the pages it cannot read as the viewer counts them', () => {
    const read = { 3: null, 4: null, 5: m(0, 0.007), 6: m(0, 0.007) }
    const done = applyMeasured(NONE, read, true)
    expect(measuredMessage(done, read, (p) => p - 2)).toBe(
      "The pages are already straight • Couldn't find the staves on pages 1 and 2",
    )
    expect(measuredMessage(NONE, { 3: null }, (p) => p)).toBe(
      "Couldn't find the staves on this page",
    )
  })
})

describe('noteScales', () => {
  it('is all 1 until the piece is measured, and with one size for all pages', () => {
    expect(noteScales(NO_NOTE_SIZES, [1, 2, 3])).toEqual([1, 1, 1])
    expect(noteScales({ all: 0.01, pages: {} }, [1, 2, 3])).toEqual([1, 1, 1])
  })
  it('draws a page with smaller notes larger, so every page matches the largest', () => {
    const sizes = { all: 0.01, pages: { 3: 0.008 } }
    const scales = noteScales(sizes, [1, 2, 3])
    expect(scales[0]).toBe(1)
    expect(scales[2]).toBeCloseTo(1.25)
    // Each page's notes come out one size on screen.
    const spaces = [1, 2, 3].map((p, i) => noteSizeFor(sizes, p)! * scales[i])
    expect(spaces[2]).toBeCloseTo(spaces[0])
  })
})

describe('trim layout with note scales', () => {
  it('lets the enlarged page set the extent, and draws it that much larger', () => {
    const box = { left: 0.1, top: 0.1, right: 0.9, bottom: 0.9 }
    const extent = trimExtent([box, box], [1, 1.25])
    expect(extent.width).toBeCloseTo(1)
    const slot = { width: 1000, height: 1000 }
    const a = placeTrimmed(slot, box, extent, 1)
    const b = placeTrimmed(slot, box, extent, 1.25)
    expect(b.page.width / a.page.width).toBeCloseTo(1.25)
    expect(b.clip.width).toBeCloseTo(1000)
  })
})
