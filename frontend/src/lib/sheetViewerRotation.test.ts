import { describe, expect, it } from 'vitest'
import { pointOnRotated, roomForRotation, rotationAbout } from './sheetViewerRotation'

describe('a rotated page', () => {
  const box = { left: 0.1, top: 0.2, right: 0.9, bottom: 0.8 }

  it('takes just enough more room, around the same center', () => {
    expect(roomForRotation(box, 0, 0.77)).toBe(box)
    const r = roomForRotation(box, 1, 0.77)
    expect((r.left + r.right) / 2).toBeCloseTo(0.5)
    expect((r.top + r.bottom) / 2).toBeCloseTo(0.5)
    expect(r.right - r.left).toBeCloseTo(0.8 + (0.6 / 0.77) * Math.sin(Math.PI / 180), 3)
    expect(r.bottom - r.top).toBeCloseTo(0.6 + 0.8 * 0.77 * Math.sin(Math.PI / 180), 3)
  })

  it('finds a touch on the page as drawn', () => {
    // A 400×600 page rotated 2° clockwise about its frame's middle, (0.5,
    // 0.6): where its point (0.9, 0.1) is drawn, and back.
    const rotation = rotationAbout({ left: 0.2, right: 0.8, top: 0.3, bottom: 0.9 }, 2)
    expect(rotation).toMatchObject({ deg: 2, x: 0.5, y: 0.6 })
    const page = { left: 100, top: 50, width: 400, height: 600 }
    const a = (2 * Math.PI) / 180
    const dx = (0.9 - 0.5) * 400
    const dy = (0.1 - 0.6) * 600
    const x = 100 + 0.5 * 400 + dx * Math.cos(a) - dy * Math.sin(a)
    const y = 50 + 0.6 * 600 + dx * Math.sin(a) + dy * Math.cos(a)
    const [px, py] = pointOnRotated(page, rotation, x, y)
    expect(px).toBeCloseTo(0.9)
    expect(py).toBeCloseTo(0.1)
    expect(rotationAbout({ left: 0, right: 1, top: 0, bottom: 1 }, 0)).toBeNull()
    expect(pointOnRotated(page, null, 300, 200)).toEqual([0.5, 0.25])
  })
})
