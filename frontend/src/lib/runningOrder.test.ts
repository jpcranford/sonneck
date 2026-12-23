import { describe, expect, it } from 'vitest'
import { LETTER } from './pageSize'
import { runningOrderLayout } from './runningOrder'

const diag = (w: number, a: number) => Math.hypot(w * 3, ((w * 3) / a) * (100 / 100)) // box units ×100

describe('runningOrderLayout', () => {
  it('gives every page the same diagonal', () => {
    const aspects = [LETTER, 11 / 8.5, 1, 0.5]
    const { widths } = runningOrderLayout(aspects)
    const d = widths.map((w, i) => diag(w, aspects[i]))
    for (const x of d) expect(x).toBeCloseTo(d[0], 6)
  })

  it('makes a landscape page wider than a letter one', () => {
    const { widths } = runningOrderLayout([LETTER, 11 / 8.5])
    expect(widths[1]).toBeGreaterThan(widths[0])
  })

  it('keeps the row inside 92% of the box, centered', () => {
    const { widths, lefts } = runningOrderLayout(Array(7).fill(11 / 8.5))
    const right = lefts[6] + widths[6]
    expect(right - lefts[0]).toBeLessThanOrEqual(92 + 1e-9)
    expect(lefts[0]).toBeCloseTo(100 - right, 6)
  })

  it('centers a lone page', () => {
    const { widths, lefts } = runningOrderLayout([LETTER])
    expect(lefts[0]).toBeCloseTo((100 - widths[0]) / 2, 6)
  })

  it('spaces the right edges evenly and never starts a page left of the one in front', () => {
    const aspects = [LETTER, LETTER, 11 / 8.5, LETTER, 11 / 8.5, LETTER, LETTER]
    const { widths, lefts } = runningOrderLayout(aspects)
    const rights = lefts.map((l, i) => l + widths[i])
    for (let i = 1; i < lefts.length; i++)
      expect(lefts[i]).toBeGreaterThanOrEqual(lefts[i - 1] - 1e-9)
    // Behind a letter page, a letter page's right edge is one step on.
    const step = rights[1] - rights[0]
    expect(rights[6] - rights[5]).toBeCloseTo(step, 6)
    expect(rights[6] - lefts[0]).toBeLessThanOrEqual(92 + 1e-6)
  })
})
