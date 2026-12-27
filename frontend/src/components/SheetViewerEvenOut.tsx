import type { ReactNode } from 'react'
import { IconMinus, IconPlus, IconWand, IconX } from '@tabler/icons-react'
import { Slider } from './Slider'
import { RULER_MAX, RULER_MIN } from '../lib/sheetViewerStaffRuler'
import { ROTATION_MAX, ROTATION_STEP, rotationLabel } from '../lib/sheetViewerEvenOut'
import { layerColor, type PageLook } from '../lib/sheetViewerTools'

// Even Out Pages' by-hand panel and level lines (M3 of a side-by-side), shared
// by the viewer and its mockup. The panel adjusts the page on screen: how far
// it's rotated, and how large its staves are (the ruler on the page does the
// same). It stays open while you turn pages and while the ruler is dragged.

const HIT =
  'group/b relative flex h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center disabled:opacity-50'
const FACE =
  'flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-[10px] whitespace-nowrap'
const HOVER = 'group-hover/b:bg-paper-hover'

// The staff sizes the slider reaches, as shares of the page's height; the
// ruler itself goes further.
const STAFF_MIN = 0.01
const STAFF_MAX = 0.06
/** One press of − or +, in millimeters of staff. */
const STAFF_STEP_MM = 0.1

function Row({
  label,
  value,
  sliderValue,
  min,
  max,
  step,
  less,
  more,
  onSlide,
  onStep,
}: {
  label: string
  value: ReactNode
  sliderValue: number
  min: number
  max: number
  step: number
  less: string
  more: string
  onSlide: (value: number) => void
  onStep: (dir: -1 | 1) => void
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between px-1 text-sm">
        <span>{label}</span>
        <span className="text-ink-soft tabular-nums">{value}</span>
      </div>
      <div className="flex items-center">
        <button
          type="button"
          data-hit
          aria-label={less}
          onClick={() => onStep(-1)}
          className={`${HIT} -ml-1`}
        >
          <span className={`${FACE} ${HOVER}`}>
            <IconMinus size={18} />
          </span>
        </button>
        <Slider
          value={sliderValue}
          min={min}
          max={max}
          step={step}
          onChange={onSlide}
          aria-label={label}
          data-hit
          className="min-w-0 flex-1"
          style={{ height: 48 }}
        />
        <button
          type="button"
          data-hit
          aria-label={more}
          onClick={() => onStep(1)}
          className={`${HIT} -mr-1`}
        >
          <span className={`${FACE} ${HOVER}`}>
            <IconPlus size={18} />
          </span>
        </button>
      </div>
    </div>
  )
}

export function EvenOutPanel({
  title,
  rotation,
  onRotate,
  staff,
  onStaff,
  pageMm,
  unread,
  busy,
  onAuto,
  onReset,
  resetDisabled,
  onAllPages,
  onClose,
}: {
  title: string
  /** The page's rotation, in degrees. */
  rotation: number
  onRotate: (deg: number) => void
  /** The height of the page's staves as a share of its own, or null. */
  staff: number | null
  /** The ruler's height, for the slider while nothing is measured. */
  onStaff: (staff: number) => void
  /** The page's height in millimeters. */
  pageMm: number
  /** The automatic button found no staves on this page. */
  unread: boolean
  busy: boolean
  onAuto: () => void
  onReset: () => void
  resetDisabled: boolean
  /** Offered after the size was changed by hand. */
  onAllPages?: () => void
  onClose: () => void
}) {
  const now = staff ?? 0.026
  const clamp = (v: number) => Math.min(RULER_MAX, Math.max(RULER_MIN, v))
  return (
    <>
      <span className="absolute top-0 right-1">
        <button type="button" data-hit aria-label="Close" onClick={onClose} className={HIT}>
          <span className={`${FACE} ${HOVER}`}>
            <IconX size={18} />
          </span>
        </button>
      </span>
      <p className="px-1 pt-1 pb-3 text-xs font-semibold tracking-wider text-ink-muted uppercase">
        {title}
      </p>
      <Row
        label="Straighten"
        value={rotationLabel(rotation)}
        sliderValue={rotation}
        min={-ROTATION_MAX}
        max={ROTATION_MAX}
        step={ROTATION_STEP}
        less="Rotate left a little"
        more="Rotate right a little"
        onSlide={onRotate}
        onStep={(dir) => onRotate(rotation + dir * ROTATION_STEP)}
      />
      <Row
        label="Note size"
        value={staff === null ? 'Not set' : `${(staff * pageMm).toFixed(1)} mm staff`}
        sliderValue={now}
        min={STAFF_MIN}
        max={STAFF_MAX}
        step={0.0002}
        less="A little smaller"
        more="A little larger"
        onSlide={onStaff}
        onStep={(dir) => onStaff(clamp(now + (dir * STAFF_STEP_MM) / pageMm))}
      />
      {unread && (
        <p className="px-1 pb-1 text-xs text-ink-muted italic">
          No staves were found on this page, so it was left as it is.
        </p>
      )}
      <div className="-mx-1 flex flex-wrap items-center">
        <button type="button" data-hit onClick={onAuto} disabled={busy} className={`${HIT} px-1`}>
          <span
            className={`${FACE} border border-border bg-paper-raised px-3 text-sm group-hover/b:border-accent`}
          >
            <IconWand size={18} />
            Auto this page
          </span>
        </button>
        {onAllPages ? (
          <button type="button" data-hit onClick={onAllPages} className={`${HIT} ml-auto px-1`}>
            <span className={`${FACE} ${HOVER} px-2 text-sm font-medium text-accent`}>
              Use on all pages
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-hit
            onClick={onReset}
            disabled={resetDisabled}
            className={`${HIT} ml-auto px-1`}
          >
            <span className={`${FACE} ${HOVER} px-2 text-sm text-ink-soft`}>Reset page</span>
          </button>
        )}
      </div>
    </>
  )
}

/** Level lines across the page, shown while it's being rotated: in the pen's
 *  red for how the page looks, since the theme's red goes pale on a dimmed page
 *  and dark on an inverted one. */
export function LevelLines({ show, look }: { show: boolean; look: PageLook }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${show ? 'opacity-80' : 'opacity-0'}`}
      style={{
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 calc(5% - 1px), ${layerColor(0, look)} calc(5% - 1px) 5%)`,
      }}
    />
  )
}
