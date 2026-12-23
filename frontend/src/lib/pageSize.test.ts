import { describe, expect, it } from 'vitest'
import { LETTER, letterDiagonal, pageAtDiagonal } from './pageSize'

describe('pageAtDiagonal', () => {
  const d = letterDiagonal(44)
  it('keeps a letter page at its own height', () => {
    const p = pageAtDiagonal(d, LETTER)
    expect(p.height).toBeCloseTo(44)
    expect(p.width).toBeCloseTo(34)
  })
  it('turns a landscape letter page on its side at the same size', () => {
    const p = pageAtDiagonal(d, 1 / LETTER)
    expect(p.width).toBeCloseTo(44)
    expect(p.height).toBeCloseTo(34)
  })
  it('gives every shape the same diagonal', () => {
    for (const aspect of [0.5, 210 / 297, 1, 1.6, 3]) {
      const p = pageAtDiagonal(d, aspect)
      expect(Math.hypot(p.width, p.height)).toBeCloseTo(d)
      expect(p.width / p.height).toBeCloseTo(aspect)
    }
  })
})
