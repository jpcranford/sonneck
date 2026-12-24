import { describe, expect, it } from 'vitest'
import {
  RULER_MAX,
  RULER_MIN,
  moveRuler,
  rulerFor,
  rulerSpace,
  stretchRuler,
} from './sheetViewerStaffRuler'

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
