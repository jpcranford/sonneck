import { describe, expect, it } from 'vitest'
import {
  NO_NOTE_SIZES,
  RULER_MAX,
  RULER_MIN,
  moveRuler,
  noteScales,
  noteSizeFor,
  ownSizeCount,
  rulerFor,
  rulerSpace,
  stretchRuler,
} from './sheetViewerNoteSize'
import { placeTrimmed, trimExtent } from './sheetViewerTrim'

const ruler = { left: 0.3, top: 0.3, height: 0.04 }

describe('ruler', () => {
  it('measures a quarter of its height, five lines making four gaps', () => {
    expect(rulerSpace(ruler)).toBeCloseTo(0.01)
  })
  it('stretches from the bottom with the top line fixed, and from the top with the bottom fixed', () => {
    expect(stretchRuler(ruler, 'bottom', 0.01)).toEqual({ left: 0.3, top: 0.3, height: 0.05 })
    const up = stretchRuler(ruler, 'top', -0.01)
    expect(up.top).toBeCloseTo(0.29)
    expect(up.top + up.height).toBeCloseTo(0.34)
  })
  it('never shrinks or grows past its limits, nor off the page', () => {
    expect(stretchRuler(ruler, 'bottom', -1).height).toBe(RULER_MIN)
    expect(stretchRuler(ruler, 'bottom', 2).height).toBeLessThanOrEqual(RULER_MAX)
    const low = { left: 0, top: 0.97, height: 0.02 }
    expect(stretchRuler(low, 'bottom', 0.1).height).toBeCloseTo(0.03)
  })
  it('moves within the page', () => {
    expect(moveRuler(ruler, -1, -1, 0.2)).toEqual({ left: 0, top: 0, height: 0.04 })
    expect(moveRuler(ruler, 1, 1, 0.2)).toEqual({ left: 0.8, top: 0.96, height: 0.04 })
  })
  it('takes a measured size, keeping its place', () => {
    expect(rulerFor(ruler, 0.0125)).toEqual({ left: 0.3, top: 0.3, height: 0.05 })
    expect(rulerFor(ruler, null)).toBe(ruler)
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
  it('counts the pages measured on their own', () => {
    expect(ownSizeCount({ all: 0.01, pages: { 2: 0.009, 7: 0.01 } }, 1, 5)).toBe(1)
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
