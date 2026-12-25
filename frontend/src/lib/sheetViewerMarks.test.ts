import { describe, expect, it } from 'vitest'
import {
  applyChange,
  clampMove,
  easeMousePoint,
  lassoTouches,
  markAt,
  marksBounds,
  offsetMark,
  MOUSE_PRESSURE_SWING,
  eraserTouches,
  removedSince,
  strokeLayer,
  strokeLayers,
  strokePath,
  strokeTouchesPage,
  type Mark,
  type StrokeMark,
  type TextMark,
} from './sheetViewerMarks'

const stroke = (id: string, points: [number, number][], size = 0.25): StrokeMark => ({
  id,
  kind: 'stroke',
  tool: 'pen',
  layer: 0,
  size,
  pressure: false,
  points: points.map(([x, y]) => [x, y, 0.5]),
})
const text: TextMark = {
  id: 't',
  kind: 'text',
  layer: 2,
  x: 0.5,
  y: 0.5,
  size: 2.4,
  text: 'cresc.',
}
const ASPECT = 8.5 / 11

describe('eraserTouches', () => {
  const line = stroke('a', [
    [0.2, 0.5],
    [0.8, 0.5],
  ])
  it('touches a stroke it crosses', () => {
    expect(eraserTouches(line, [0.5, 0.4], [0.5, 0.6], 0.01, ASPECT)).toBe(true)
  })
  it('touches a stroke within its radius plus the stroke width', () => {
    // 0.005 of the height is 0.0065 of the width on a Letter page.
    expect(eraserTouches(line, [0.5, 0.505], [0.5, 0.505], 0.01, ASPECT)).toBe(true)
    expect(eraserTouches(line, [0.5, 0.51], [0.5, 0.51], 0.01, ASPECT)).toBe(false)
  })
  it('misses a stroke out of reach', () => {
    expect(eraserTouches(line, [0.5, 0.6], [0.6, 0.6], 0.01, ASPECT)).toBe(false)
    expect(eraserTouches(line, [0.85, 0.5], [0.9, 0.5], 0.01, ASPECT)).toBe(false)
  })
  it('catches a fast swipe that jumps clean over a stroke between two moves', () => {
    expect(eraserTouches(line, [0.5, 0.3], [0.5, 0.7], 0.005, ASPECT)).toBe(true)
  })
  it('touches a single-point dot', () => {
    expect(
      eraserTouches(stroke('d', [[0.3, 0.3]]), [0.302, 0.3], [0.302, 0.3], 0.001, ASPECT),
    ).toBe(true)
  })
  it('touches text inside or near its box, not far from it', () => {
    expect(eraserTouches(text, [0.52, 0.49], [0.52, 0.49], 0.005, ASPECT)).toBe(true)
    expect(eraserTouches(text, [0.52, 0.7], [0.52, 0.7], 0.005, ASPECT)).toBe(false)
  })
  it("reaches a text's second line", () => {
    const twoLines: TextMark = { ...text, text: 'Gt. to Ped.\noff at bar 12' }
    // The second line sits 1.25 sizes below the first: about 0.023 of the
    // height on a Letter page at size 2.4.
    expect(eraserTouches(twoLines, [0.52, 0.515], [0.52, 0.515], 0.002, ASPECT)).toBe(true)
    expect(eraserTouches(text, [0.52, 0.515], [0.52, 0.515], 0.002, ASPECT)).toBe(false)
  })
  it("uses a text's drawn box when it's known", () => {
    const box = { left: 0.5, top: 0.48, right: 0.6, bottom: 0.56 }
    expect(eraserTouches(text, [0.58, 0.55], [0.58, 0.55], 0.002, ASPECT, box)).toBe(true)
    expect(eraserTouches(text, [0.58, 0.55], [0.58, 0.55], 0.002, ASPECT)).toBe(false)
  })
})

describe('applyChange', () => {
  const a = stroke('a', [[0.1, 0.1]])
  const b = stroke('b', [[0.2, 0.2]])
  const c = stroke('c', [[0.3, 0.3]])
  it('undoes and redoes an added stroke', () => {
    const change = { key: '1:1', added: [c], removed: [] }
    expect(applyChange([a, b, c], change, 'undo')).toEqual([a, b])
    expect(applyChange([a, b], change, 'redo')).toEqual([a, b, c])
  })
  it('puts erased marks back at their own depth', () => {
    const before: Mark[] = [a, b, c, text]
    const removed = removedSince(before, new Set(['a', 'c']))
    expect(removed.map((r) => r.index)).toEqual([0, 2])
    const change = { key: '1:1', added: [], removed }
    const after = applyChange(before, change, 'redo')
    expect(after).toEqual([b, text])
    expect(applyChange(after, change, 'undo')).toEqual(before)
  })
})

describe('strokePath', () => {
  it('draws a closed outline, and a dot for a tap', () => {
    const path = strokePath(
      stroke('a', [
        [0.2, 0.5],
        [0.4, 0.52],
        [0.6, 0.5],
      ]),
      1000,
      ASPECT,
    )
    expect(path.startsWith('M')).toBe(true)
    expect(path.endsWith('Z')).toBe(true)
    expect(strokePath(stroke('d', [[0.3, 0.3]]), 1000, ASPECT)).not.toBe('')
  })
})

describe('strokePath on a short stroke', () => {
  // The x-extent of a path's points.
  const extent = (d: string) => {
    const xs = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => Number(m[1]))
    return [Math.min(...xs), Math.max(...xs)]
  }
  it('keeps a tick its full length, with round ends and no taper', () => {
    // A 6-unit tick (about 1.5 pen widths at M) across a 1000-unit page.
    const tick = stroke(
      't',
      Array.from({ length: 7 }, (_, i) => [0.5 + i * 0.001, 0.5] as [number, number]),
    )
    const [left, right] = extent(strokePath(tick, 1000, ASPECT))
    const radius = (tick.size / 100) * 1000 * 0.5
    // The outline reaches past both ends by about the pen's radius (round
    // caps), so its length is the tick plus most of a pen width.
    expect(left).toBeLessThan(500 - radius * 0.5)
    expect(right).toBeGreaterThan(506 + radius * 0.5)
  })
})

describe('strokeTouchesPage', () => {
  it('keeps a stroke with any point on the page, even one running off an edge', () => {
    expect(strokeTouchesPage(stroke('a', [[0.5, 0.5]]))).toBe(true)
    expect(
      strokeTouchesPage(
        stroke('b', [
          [-0.2, 0.5],
          [0.1, 0.5],
        ]),
      ),
    ).toBe(true)
  })
  it('drops a stroke wholly off the page', () => {
    expect(
      strokeTouchesPage(
        stroke('c', [
          [1.2, 0.5],
          [1.4, 0.6],
        ]),
      ),
    ).toBe(false)
    expect(strokeTouchesPage(stroke('d', [[0.5, -0.1]]))).toBe(false)
  })
})

describe('easeMousePoint', () => {
  const size = 0.58 // the pen's XL
  const w = size / 100
  it('lags a slow step strongly and keeps up with a fast one', () => {
    const slow = easeMousePoint([0.5, 0.5, 0.5], [0.5 + w * 0.05, 0.5], size, 1)
    expect(slow[0] - 0.5).toBeCloseTo(w * 0.05 * 0.2, 10)
    const fast = easeMousePoint([0.5, 0.5, 0.5], [0.5 + w * 2, 0.5], size, 1)
    expect(fast[0] - 0.5).toBeCloseTo(w * 2 * 0.8, 10)
  })
  it('keeps pressure within the gentle swing, a little higher when slow', () => {
    let slow: [number, number, number] = [0.5, 0.5, 0.5]
    let fast: [number, number, number] = [0.5, 0.5, 0.5]
    for (let i = 0; i < 50; i++) {
      slow = easeMousePoint(slow, [slow[0] + w * 0.02, 0.5], size, 1)
      fast = easeMousePoint(fast, [fast[0] + w * 3, 0.5], size, 1)
    }
    expect(slow[2]).toBeGreaterThan(0.5)
    expect(slow[2]).toBeLessThanOrEqual(0.5 + MOUSE_PRESSURE_SWING)
    expect(fast[2]).toBeLessThan(0.5)
    expect(fast[2]).toBeGreaterThanOrEqual(0.5 - MOUSE_PRESSURE_SWING)
  })
  it('measures a vertical step in page widths', () => {
    // On a page twice as tall as it's wide, a step of 0.01 of its height is
    // 0.02 of its width: past a pen width, so it's barely lagged.
    const p = easeMousePoint([0.5, 0.5, 0.5], [0.5, 0.5 + 0.01], size, 0.5)
    expect(p[1] - 0.5).toBeCloseTo(0.01 * 0.8, 10)
  })
})

describe('lassoTouches', () => {
  // A loop round the middle of the page.
  const loop: [number, number][] = [
    [0.4, 0.4],
    [0.6, 0.4],
    [0.6, 0.6],
    [0.4, 0.6],
  ]
  it('takes a stroke it encloses', () => {
    const inside = stroke('a', [
      [0.45, 0.5],
      [0.55, 0.5],
    ])
    expect(lassoTouches(inside, loop, ASPECT)).toBe(true)
  })
  it('takes a stroke it crosses, though no point is inside', () => {
    const across = stroke('a', [
      [0.1, 0.5],
      [0.9, 0.5],
    ])
    expect(lassoTouches(across, loop, ASPECT)).toBe(true)
  })
  it('counts the closing edge, last point back to the first', () => {
    // Crosses only the left edge, which the loop never drew.
    const left = stroke('a', [
      [0.3, 0.5],
      [0.42, 0.5],
    ])
    expect(lassoTouches(left, loop.slice(1).concat([loop[0]]), ASPECT)).toBe(true)
  })
  it('leaves a stroke outside it', () => {
    const away = stroke('a', [
      [0.1, 0.1],
      [0.2, 0.2],
    ])
    expect(lassoTouches(away, loop, ASPECT)).toBe(false)
  })
  it('takes a text mark it crosses or encloses', () => {
    const box = { left: 0.55, right: 0.7, top: 0.45, bottom: 0.5 }
    expect(lassoTouches(text, loop, ASPECT, box)).toBe(true)
    const far = { left: 0.75, right: 0.9, top: 0.8, bottom: 0.85 }
    expect(lassoTouches(text, loop, ASPECT, far)).toBe(false)
  })
  it('needs a loop, not a line', () => {
    expect(lassoTouches(stroke('a', [[0.5, 0.5]]), loop.slice(0, 2), ASPECT)).toBe(false)
  })
})

describe('markAt', () => {
  const low = stroke('low', [
    [0.2, 0.5],
    [0.8, 0.5],
  ])
  const high = stroke('high', [
    [0.5, 0.2],
    [0.5, 0.8],
  ])
  it('finds the topmost mark at the point', () => {
    expect(markAt([low, high], [0.5, 0.5], 0.01, ASPECT)?.id).toBe('high')
  })
  it('skips marks the filter leaves out', () => {
    expect(
      markAt([low, high], [0.5, 0.5], 0.01, ASPECT, undefined, (m) => m.id !== 'high')?.id,
    ).toBe('low')
  })
  it('finds nothing on blank paper', () => {
    expect(markAt([low, high], [0.1, 0.1], 0.01, ASPECT)).toBeNull()
  })
})

describe('marksBounds', () => {
  it('reaches a stroke’s edges, its width included', () => {
    const box = marksBounds(
      [
        stroke(
          'a',
          [
            [0.2, 0.3],
            [0.4, 0.5],
          ],
          2,
        ),
      ],
      ASPECT,
    )!
    expect(box.left).toBeCloseTo(0.19)
    expect(box.right).toBeCloseTo(0.41)
    expect(box.top).toBeCloseTo(0.3 - 0.01 * ASPECT)
    expect(box.bottom).toBeCloseTo(0.5 + 0.01 * ASPECT)
  })
  it('takes a text mark’s drawn box', () => {
    const drawn = { left: 0.5, right: 0.6, top: 0.48, bottom: 0.51 }
    expect(marksBounds([text], ASPECT, new Map([['t', drawn]]))).toEqual(drawn)
  })
  it('is null for no marks', () => {
    expect(marksBounds([], ASPECT)).toBeNull()
  })
})

describe('offsetMark and clampMove', () => {
  it('moves a stroke’s points, keeping their pressure', () => {
    const moved = offsetMark(stroke('a', [[0.2, 0.3]]), 0.1, -0.1) as StrokeMark
    expect(moved.points[0][0]).toBeCloseTo(0.3)
    expect(moved.points[0][1]).toBeCloseTo(0.2)
    expect(moved.points[0][2]).toBe(0.5)
  })
  it('moves a text mark’s place', () => {
    expect(offsetMark(text, 0.1, 0.1)).toMatchObject({ x: 0.6, y: 0.6 })
  })
  it('stops a box at the page’s edges', () => {
    const box = { left: 0.1, right: 0.3, top: 0.8, bottom: 0.9 }
    const [dx, dy] = clampMove(box, -0.5, 0.5)
    expect(dx).toBeCloseTo(-0.1)
    expect(dy).toBeCloseTo(0.1)
  })
  it('lets a box already past an edge stay, not go further', () => {
    const box = { left: -0.05, right: 0.2, top: 0.4, bottom: 0.5 }
    const [dx] = clampMove(box, -0.1, 0)
    expect(dx).toBe(0)
  })
})

describe('strokeLayers', () => {
  const across = (id: string, y: number, tool: StrokeMark['tool'], layer = 0): StrokeMark => ({
    ...stroke(
      id,
      [
        [0.2, y],
        [0.6, y],
      ],
      2,
    ),
    tool,
    layer,
  })
  const ids = (marks: Mark[], options?: Parameters<typeof strokeLayers>[2]) =>
    strokeLayers(marks, ASPECT, options).map((items) =>
      items.map((i) => (i.part === 'glow' ? `glow ${i.mark.id}` : i.mark.id)),
    )

  it('is one plain layer without highlighter marks, text left out', () => {
    expect(ids([across('a', 0.2, 'pen'), text, across('b', 0.2, 'pen')])).toEqual([['a', 'b']])
    expect(ids([])).toEqual([[]])
  })
  it('puts highlights in one layer of their own, with a plain one last', () => {
    expect(
      ids([
        across('h1', 0.2, 'highlighter'),
        across('p1', 0.5, 'pen'),
        across('h2', 0.21, 'highlighter'),
        across('p2', 0.8, 'pen'),
      ]),
    ).toEqual([['p1', 'p2'], ['h1', 'h2'], []])
  })
  it('keeps the saved order where marks touch', () => {
    expect(
      ids([
        across('under', 0.2, 'pen'),
        across('h1', 0.2, 'highlighter'),
        across('over', 0.2, 'pen'),
        across('h2', 0.2, 'highlighter'),
      ]),
    ).toEqual([['under'], ['h1'], ['over'], ['h2'], []])
  })
  it('draws a hidden color’s highlight as a plain ghost', () => {
    const marks = [across('h', 0.2, 'highlighter', 3), across('p', 0.2, 'pen')]
    expect(ids(marks, { hidden: [3] })).toEqual([['h', 'p']])
    expect(ids(marks, { hidden: [3], ghosts: false })).toEqual([['p']])
  })
  it('glows a selected mark under itself, wherever it’s dragged', () => {
    const marks = [across('h1', 0.2, 'highlighter'), across('h2', 0.7, 'highlighter')]
    expect(ids(marks, { selected: ['h2'] })).toEqual([['glow h2'], ['h1', 'h2'], []])
    expect(ids(marks, { selected: ['h2'], shift: [0, -0.5] })).toEqual([
      [],
      ['h1'],
      ['glow h2'],
      ['h2'],
      [],
    ])
  })
  it('gives the same layers back for the same marks', () => {
    const marks = [across('h', 0.2, 'highlighter'), across('p', 0.2, 'pen')]
    expect(strokeLayers(marks, ASPECT, { hidden: [2] })).toBe(
      strokeLayers(marks, ASPECT, { hidden: [2] }),
    )
    expect(strokeLayers(marks, ASPECT, { hidden: [0] })).not.toBe(
      strokeLayers(marks, ASPECT, { hidden: [2] }),
    )
  })
  it('puts a stroke being drawn where it stays once finished', () => {
    const page = [
      across('p1', 0.2, 'pen'),
      across('h1', 0.2, 'highlighter'),
      across('p2', 0.2, 'pen'),
      across('h2', 0.6, 'highlighter'),
    ]
    for (const saved of [[], page.slice(0, 1), page.slice(0, 2), page])
      for (const tool of ['pen', 'highlighter'] as const)
        for (const y of [0.2, 0.6, 0.9]) {
          const live = across('live', y, tool)
          const finished = strokeLayers([...saved, live], ASPECT)
          expect(strokeLayer(strokeLayers(saved, ASPECT), live, ASPECT)).toBe(
            finished.findIndex((items) => items.some((i) => i.mark.id === 'live')),
          )
        }
  })
  it('always gives touching marks layers that rise in saved order', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const marks = Array.from({ length: 80 }, (_, i) => ({
      ...stroke(`m${i}`, [
        [random(), random()],
        [random(), random()],
      ]),
      tool: random() < 0.5 ? ('pen' as const) : ('highlighter' as const),
    }))
    const layers = strokeLayers(marks, ASPECT)
    const at = new Map(
      layers.flatMap((items, l) => items.map(({ mark }, i) => [mark.id, l * 1000 + i])),
    )
    expect(at.size).toBe(80)
    const box = (m: StrokeMark) => marksBounds([m], ASPECT)!
    marks.forEach((b, j) => {
      expect(Math.floor(at.get(b.id)! / 1000) % 2).toBe(b.tool === 'highlighter' ? 1 : 0)
      for (const a of marks.slice(0, j)) {
        const [p, q] = [box(a), box(b)]
        if (p.left <= q.right && q.left <= p.right && p.top <= q.bottom && q.top <= p.bottom)
          expect(at.get(a.id)!).toBeLessThan(at.get(b.id)!)
      }
    })
  })
})
