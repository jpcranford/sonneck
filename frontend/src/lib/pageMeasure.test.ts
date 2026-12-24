import { describe, expect, it } from 'vitest'
import { commonSize, measurePage } from './pageMeasure'

const W = 850
const H = 1100

/** A page of staves drawn tilted (down to the right when positive) about
 * its middle, with soft edges, as a scan's lines have. */
function page(tilt: number, tops: number[], space: number, lines = 5) {
  const ink = new Uint8Array(W * H)
  const slope = Math.tan((tilt * Math.PI) / 180)
  for (const top of tops)
    for (let k = 0; k < lines; k++)
      for (let x = 60; x < W - 60; x++) {
        const y = top + k * space + (x - W / 2) * slope
        for (let r = Math.floor(y) - 2; r <= y + 3; r++) {
          const cover = Math.max(0, 1 - Math.abs(r - y))
          if (r >= 0 && r < H) ink[r * W + x] = Math.max(ink[r * W + x], cover * 220)
        }
      }
  return ink
}
const TOPS = [150, 230, 380, 460, 610, 690, 840, 920]

describe('measurePage', () => {
  it.each([0, 0.07, -0.3, 0.68, 1.25, -3])('finds a tilt of %d°', (tilt) => {
    const m = measurePage(page(tilt, TOPS, 7), W, H)
    expect(m?.tilt).toBeCloseTo(tilt, 1)
    expect(Math.abs((m?.tilt ?? 9) - tilt)).toBeLessThan(0.03)
  })

  it('measures the space between staff lines and finds the first staff', () => {
    for (const space of [4.6, 7, 9.3]) {
      const m = measurePage(page(0.4, TOPS, space), W, H)
      expect(Math.abs((m?.space ?? 0) * H - space)).toBeLessThan(space * 0.015)
      expect(Math.abs((m?.staffTop ?? 0) * H - 150)).toBeLessThan(2)
    }
  })

  it('goes by the staves, not the wider lines of guitar tablature', () => {
    const staves = page(0.2, [150, 400, 650], 6.5)
    const tab = page(0.2, [230, 480, 730], 9, 6)
    const m = measurePage(
      staves.map((v, i) => Math.max(v, tab[i])),
      W,
      H,
    )
    expect(Math.abs((m?.space ?? 0) * H - 6.5)).toBeLessThan(0.1)
  })

  it('leaves a page without staves alone', () => {
    expect(measurePage(new Uint8Array(W * H), W, H)).toBeNull()
    // Uneven grey, and a printed photograph's dot screen over shapes.
    let seed = 7
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const noise = new Uint8Array(W * H).map(() => random() * 200)
    expect(measurePage(noise, W, H)).toBeNull()
    const cover = new Uint8Array(W * H).map((_, i) => {
      const x = i % W
      const y = Math.floor(i / W)
      const shade = 0.5 + 0.4 * Math.sin(x / 70) * Math.cos(y / 90)
      return Math.sin((x + y) * 0.9) * Math.sin((x - y) * 0.9) > 1 - 2 * shade ? 210 : 20
    })
    expect(measurePage(cover, W, H)).toBeNull()
  })
})

describe('commonSize', () => {
  it('takes the size most share, and how many do', () => {
    expect(commonSize([7, 7.05, 7.1, 9])).toEqual({ size: 7.05, count: 3 })
    expect(commonSize([])).toEqual({ size: 0, count: 0 })
  })
})
