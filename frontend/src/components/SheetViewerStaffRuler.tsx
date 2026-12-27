import { useRef, useState } from 'react'
import { moveRuler, stretchRuler, type StaffRuler } from '../lib/sheetViewerStaffRuler'

// Even Out Pages' ruler on the page (design B of
// https://claude.ai/artifact/BT3V2BWfST5zgu3aEczUu8): five green lines to
// lay on a staff. Drag it by its lines to move it; drag the handle on its
// left end (the top line) or its right end (the bottom line) to stretch it
// until its lines sit on the staff's. While dragging, a magnifier above the
// finger shows the lines on the page at three times the size. Its touches
// never turn the page.

/** The ruler's width on screen, whatever the page's size. */
export const RULER_WIDTH = 168
const LOUPE = 150
const LOUPE_ZOOM = 3

type Part = 'body' | 'top' | 'bottom'

export function StaffRulerOverlay({
  ruler,
  onChange,
  src,
  filter,
  onDark,
  rotation = 0,
}: {
  ruler: StaffRuler
  onChange: (ruler: StaffRuler) => void
  /** The page's image, for the magnifier. */
  src: string
  /** The page's look (theme and photo filters), for the magnifier too. */
  filter: string
  /** The page is inverted (light notes on black): the lines take a lighter green. */
  onDark: boolean
  /** How far the page under it is rotated (Even Out Pages), in degrees. */
  rotation?: number
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    id: number
    part: Part
    x: number
    y: number
    start: StaffRuler
    width: number
    height: number
  } | null>(null)
  // The magnifier: the point it centers on and the page's size, in the
  // page's pixels.
  const [loupe, setLoupe] = useState<{
    x: number
    y: number
    width: number
    height: number
    ruler: StaffRuler
  } | null>(null)
  const pct = (v: number) => `${v * 100}%`

  function focus(part: Part, r: StaffRuler, width: number, height: number) {
    const y = part === 'top' ? r.top : part === 'bottom' ? r.top + r.height : r.top + r.height / 2
    const x = part === 'top' ? r.left * width + 24 : r.left * width + RULER_WIDTH - 24
    return {
      x: part === 'body' ? r.left * width + RULER_WIDTH / 2 : x,
      y: y * height,
      width,
      height,
      ruler: r,
    }
  }

  function down(part: Part, event: React.PointerEvent<HTMLElement>) {
    event.stopPropagation()
    const r = rootRef.current?.getBoundingClientRect()
    if (!r?.width) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId,
      part,
      x: event.clientX,
      y: event.clientY,
      start: ruler,
      width: r.width,
      height: r.height,
    }
    setLoupe(focus(part, ruler, r.width, r.height))
  }
  function move(event: React.PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    event.stopPropagation()
    const dx = (event.clientX - d.x) / d.width
    const dy = (event.clientY - d.y) / d.height
    const next =
      d.part === 'body'
        ? moveRuler(d.start, dx, dy, RULER_WIDTH / d.width)
        : stretchRuler(d.start, d.part, dy)
    onChange(next)
    setLoupe(focus(d.part, next, d.width, d.height))
  }
  function up(event: React.PointerEvent<HTMLElement>) {
    event.stopPropagation()
    drag.current = null
    setLoupe(null)
  }

  const lines = [0, 1, 2, 3, 4]
  // The handles' and the magnifier's shadows are fixed on purpose, not the
  // theme's: over a white page its light shadows are too faint to show where
  // a white circle ends.
  const handle = (part: 'top' | 'bottom') => (
    <span
      data-hit
      aria-label={part === 'top' ? 'Stretch from the top line' : 'Stretch from the bottom line'}
      className="pointer-events-auto absolute flex size-12 -translate-1/2 cursor-ns-resize touch-none items-center justify-center"
      style={part === 'top' ? { left: -14, top: 0 } : { left: RULER_WIDTH + 14, top: '100%' }}
      onPointerDown={(event) => down(part, event)}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <span className="size-4 rounded-full border-2 border-white bg-accent-fill shadow-[0_1px_3px_rgb(0_0_0/0.4)]" />
    </span>
  )

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0">
      <div
        className="absolute"
        style={{
          left: pct(ruler.left),
          top: pct(ruler.top),
          width: RULER_WIDTH,
          height: pct(ruler.height),
        }}
      >
        <span
          className={`absolute inset-0 ${onDark ? 'bg-accent-on-dark/10' : 'bg-accent-fill/10'}`}
        />
        {lines.map((i) => (
          <span
            key={i}
            className={`absolute inset-x-0 h-0.5 -translate-y-1/2 ${onDark ? 'bg-accent-on-dark/85' : 'bg-accent-fill/85'}`}
            style={{ top: pct(i / 4) }}
          />
        ))}
        {/* Grabbed anywhere along its lines, 48pt tall however small. */}
        <span
          data-hit
          aria-label="Move the ruler"
          className="pointer-events-auto absolute inset-x-0 top-1/2 h-[max(100%,48px)] -translate-y-1/2 cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={(event) => down('body', event)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {handle('top')}
        {handle('bottom')}
      </div>
      {loupe && (
        <div
          className="absolute overflow-hidden rounded-full border-[3px] border-white shadow-[0_4px_14px_rgb(0_0_0/0.35)]"
          style={{
            width: LOUPE,
            height: LOUPE,
            left: loupe.x - LOUPE / 2,
            top: loupe.y - LOUPE / 2 - (loupe.y > LOUPE + 40 ? 110 : -110),
          }}
        >
          {/* The whole page at the magnifier's size, rotated as the page is,
              on white as the page is, with the page's own look. The clip is
              on the filtered element, so only what shows is filtered. */}
          <span className="absolute inset-0 overflow-hidden bg-white" style={{ filter }}>
            <span
              className="absolute bg-size-[100%_100%] bg-no-repeat"
              style={{
                width: loupe.width * LOUPE_ZOOM,
                height: loupe.height * LOUPE_ZOOM,
                left: LOUPE / 2 - loupe.x * LOUPE_ZOOM,
                top: LOUPE / 2 - loupe.y * LOUPE_ZOOM,
                backgroundImage: `url(${src})`,
                rotate: rotation ? `${rotation}deg` : undefined,
              }}
            />
          </span>
          <svg width={LOUPE} height={LOUPE} className="absolute inset-0" aria-hidden="true">
            {lines.map((i) => {
              const y =
                LOUPE / 2 +
                ((loupe.ruler.top + (i * loupe.ruler.height) / 4) * loupe.height - loupe.y) *
                  LOUPE_ZOOM
              return (
                <line
                  key={i}
                  x1={0}
                  x2={LOUPE}
                  y1={y}
                  y2={y}
                  className={onDark ? 'stroke-accent-on-dark' : 'stroke-accent-fill'}
                  strokeWidth={1.5}
                  opacity={0.8}
                />
              )
            })}
          </svg>
        </div>
      )}
    </div>
  )
}
