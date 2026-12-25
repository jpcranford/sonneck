import type { ReactNode } from 'react'
import { memo, useRef } from 'react'
import { MarkdownText } from './MarkdownText'
import {
  highlighterBlend,
  strokePath,
  TEXT_LINE_HEIGHT,
  type LayerItem,
  type StrokeMark,
  type TextMark,
} from '../lib/sheetViewerMarks'
import { rotatedBack, type DrawnRotation } from '../lib/sheetViewerRotation'
import { layerColor, textBoxStyle, type PageLook } from '../lib/sheetViewerTools'

// The Sheet Viewer's annotation layer (routes/SheetViewerPage.tsx): the
// marks drawn over a page — strokes, and text as real text. Ported from
// /mockup/sheet-viewer (SheetViewerMockup.tsx keeps its own copies, as the
// design's frozen reference); the mark logic is lib/sheetViewerMarks.ts, the
// tools lib/sheetViewerTools.ts.

// The page's text marks, as real text over it (plan: DOM elements, through
// MarkdownText with the :shortcode: symbols), in Lexend Medium. Hidden
// colors' text shows as a ghost like any mark. With the Text tool picked
// (onDragEnd and the rest), a text mark takes the pointer: a tap edits it, a drag moves it.
// Children (the open text box) share its page-wide container.
export function TextMarks({
  marks,
  hidden,
  ghosts,
  look,
  drag,
  selected = [],
  shift = null,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  rotation = null,
  children,
}: {
  marks: TextMark[]
  hidden: number[]
  ghosts: boolean
  look: PageLook
  drag: { id: string; dx: number; dy: number } | null
  // Select: the selected marks glow, and move by `shift` (shares of the
  // page) mid-drag.
  selected?: string[]
  shift?: [number, number] | null
  // With the Text tool picked: a press on a text mark, its drag, its lift
  // (moved, or a tap) and a cancel. Without them, text marks ignore the
  // pointer.
  onDragStart?: () => void
  onDragMove?: (id: string, dx: number, dy: number) => void
  onDragEnd?: (m: TextMark, dx: number, dy: number, moved: boolean) => void
  onDragCancel?: () => void
  // How far the page is rotated, for a drag across it (the caller rotates this
  // container).
  rotation?: DrawnRotation | null
  children?: ReactNode
}) {
  const press = useRef<{ x: number; y: number; moved: boolean; dx: number; dy: number } | null>(
    null,
  )
  const shown = ghosts ? marks : marks.filter((m) => !hidden.includes(m.layer))
  return (
    <div className="pointer-events-none absolute inset-0" style={{ containerType: 'inline-size' }}>
      {shown.map((m) => {
        const ghost = hidden.includes(m.layer)
        const live = !!onDragEnd && !ghost
        const picked = selected.includes(m.id)
        const at =
          drag?.id === m.id
            ? { ...m, x: m.x + drag.dx, y: m.y + drag.dy }
            : picked && shift
              ? { ...m, x: m.x + shift[0], y: m.y + shift[1] }
              : m
        return (
          <div
            key={m.id}
            data-text-mark={m.id}
            className={`absolute w-max [overflow-wrap:anywhere] ${
              live ? 'pointer-events-auto cursor-move touch-none' : ''
            }`}
            style={{
              ...textBoxStyle(at),
              lineHeight: TEXT_LINE_HEIGHT,
              color: ghost ? '#7a746e' : layerColor(m.layer, look),
              opacity: ghost ? GHOST_OPACITY : 1,
              fontStyle: m.italic ? 'italic' : undefined,
              textShadow: picked ? SELECTED_TEXT_GLOW : undefined,
            }}
            onPointerDown={
              live
                ? (event) => {
                    event.stopPropagation()
                    if (event.button !== 0) return
                    onDragStart?.()
                    event.currentTarget.setPointerCapture(event.pointerId)
                    press.current = {
                      x: event.clientX,
                      y: event.clientY,
                      moved: false,
                      dx: 0,
                      dy: 0,
                    }
                  }
                : undefined
            }
            onPointerMove={
              live
                ? (event) => {
                    const p = press.current
                    const page = event.currentTarget.parentElement
                    if (!p || !page?.offsetWidth) return
                    const mx = event.clientX - p.x
                    const my = event.clientY - p.y
                    if (!p.moved && Math.hypot(mx, my) < 8) return
                    p.moved = true
                    const [dx, dy] = rotatedBack(rotation, mx, my)
                    p.dx = dx / page.offsetWidth
                    p.dy = dy / page.offsetHeight
                    onDragMove?.(m.id, p.dx, p.dy)
                  }
                : undefined
            }
            onPointerUp={
              live
                ? (event) => {
                    event.stopPropagation()
                    const p = press.current
                    press.current = null
                    if (p) onDragEnd?.(m, p.dx, p.dy, p.moved)
                  }
                : undefined
            }
            onPointerCancel={
              live
                ? () => {
                    press.current = null
                    onDragCancel?.()
                  }
                : undefined
            }
          >
            {/* Paragraphs (a blank line) sit 0.5em apart — MarkdownText's
                0.5rem, at the mark's own size, so the gap scales with the
                text on every screen, as annotated PDFs draw it. */}
            <MarkText text={m.text} />
          </div>
        )
      })}
      {children}
    </div>
  )
}

// Select's look (2 of https://claude.ai/artifact/JY84LH3NnTLwv3T7MKYcZh): a
// soft accent glow on each selected mark.
const SELECTED_TEXT_GLOW =
  '0 0 0.15em color-mix(in srgb, var(--color-accent) 60%, transparent), 0 0 0.35em color-mix(in srgb, var(--color-accent) 45%, transparent)'

// A text mark's words, remembered like a stroke's outline (MarkShape).
const MarkText = memo(function MarkText({ text }: { text: string }) {
  return <MarkdownText className="font-hand! [&_:is(p,ul,ol)]:mb-[0.5em]">{text}</MarkdownText>
})

// One layer of the page's strokes (strokeLayers) over it, in each color for
// the page's look. The caller blends a highlighter layer with the page, on an
// element beside the page. A hidden color's marks stay as a faint gray ghost
// (H2) in Play and Annotate, so hiding never reads as "nothing here" (the
// Layers menu shows them again). The eraser's reach while it's down and
// Select's loop draw on top, in the last layer.
export function PageMarks({
  items,
  live = null,
  eraserAt = null,
  eraserRadius = 0,
  selected = [],
  shift = null,
  lasso = null,
  hidden,
  aspect,
  look,
  rotation = null,
  easeRotation = false,
}: {
  items: LayerItem[]
  // The stroke being drawn, over the items.
  live?: StrokeMark | null
  eraserAt?: [number, number] | null
  eraserRadius?: number
  // Select: the selected marks (moved by `shift` mid-drag, as shares of the
  // page) and the loop being drawn.
  selected?: string[]
  shift?: [number, number] | null
  lasso?: [number, number][] | null
  hidden: number[]
  aspect: number
  look: PageLook
  // Rotated with the page (Even Out Pages), eased while it's being adjusted.
  rotation?: DrawnRotation | null
  easeRotation?: boolean
}) {
  const w = MARKS_W
  const h = w / aspect
  // Rotated inside the drawing. Unclipped, since a rotated mark can pass the
  // page's edge.
  const rotating =
    rotation || easeRotation
      ? {
          transform: `rotate(${rotation?.deg ?? 0}deg)`,
          transformBox: 'view-box' as const,
          transformOrigin: `${(rotation?.x ?? 0.5) * 100}% ${(rotation?.y ?? 0.5) * 100}%`,
        }
      : undefined
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className={`pointer-events-none absolute inset-0 h-full w-full ${rotating ? 'overflow-visible' : ''}`}
      aria-hidden="true"
    >
      <g
        style={rotating}
        className={
          easeRotation
            ? 'transition-transform duration-200 ease-out motion-reduce:transition-none'
            : undefined
        }
      >
        {items.map(({ mark, part }) => (
          <g
            key={`${mark.id}-${part}`}
            transform={
              shift && selected.includes(mark.id)
                ? `translate(${shift[0] * w} ${shift[1] * h})`
                : undefined
            }
          >
            <MarkShape
              mark={mark}
              part={part}
              ghost={hidden.includes(mark.layer)}
              look={look}
              aspect={aspect}
            />
          </g>
        ))}
        {lasso && lasso.length > 1 && (
          <path
            d={`M${lasso.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join(' L')}`}
            style={{ fill: 'var(--color-accent)', stroke: 'var(--color-accent)' }}
            fillOpacity={0.06}
            strokeWidth={2}
            strokeDasharray="7 5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {live && (
          <MarkShape
            mark={live}
            ghost={hidden.includes(live.layer)}
            look={look}
            aspect={aspect}
            live
          />
        )}
        {eraserAt && (
          <circle
            cx={eraserAt[0] * w}
            cy={eraserAt[1] * h}
            r={eraserRadius * w}
            fill="rgb(122 116 110 / 0.12)"
            stroke="#7a746e"
            strokeWidth={1.5}
          />
        )}
      </g>
    </svg>
  )
}

// One mark, remembered (memo) until something about it changes, so a finished
// stroke's outline is worked out once rather than on every move of the pointer:
// drawing, erasing and dragging all redraw the page's list of marks. A mark is
// never edited in place, so the same mark always looks the same.
const MARKS_W = 1000
// Ghost marks: warm grey at 12% on every page look (tuned in the ghost
// playground, https://claude.ai/artifact/Sjh9udhJz2mLTLuZf2CrSS).
const GHOST_OPACITY = 0.12
const MarkShape = memo(function MarkShape({
  mark: m,
  ghost,
  look,
  aspect,
  live = false,
  part = 'stroke',
}: {
  mark: StrokeMark
  ghost: boolean
  look: PageLook
  aspect: number
  live?: boolean
  // Selected (Select's look 2): a soft accent glow under it.
  part?: LayerItem['part']
}) {
  const w = MARKS_W
  const color = ghost ? '#7a746e' : layerColor(m.layer, look)
  const highlight = m.tool === 'highlighter'
  const d = strokePath(m, w, aspect, !live)
  if (part === 'glow')
    return (
      <path
        d={d}
        style={{ fill: 'var(--color-accent)', stroke: 'var(--color-accent)' }}
        opacity={0.35}
        strokeWidth={10}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    )
  return (
    <path
      d={d}
      fill={color}
      opacity={ghost ? GHOST_OPACITY : highlight ? (look === 'dark' ? 0.55 : 0.42) : 1}
      // Highlighter: multiplied on light pages, screened on dark ones, here
      // with the other highlights in its layer; the layer then blends with
      // the page (strokeLayers).
      style={highlight && !ghost ? { mixBlendMode: highlighterBlend(look) } : undefined}
    />
  )
})
