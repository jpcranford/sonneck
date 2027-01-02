import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { nextStop, stopPosition, withKnob, withTyped, type CountRange } from '../lib/rangeStops'

// Two knobs on one track over a list of stops (lib/rangeStops.ts), the last
// meaning "or more", with the two ends as fields under it that take any
// number. Two real range inputs share the drawn track (index.css's
// .range-slider), so the keyboard and screen readers work as usual; only
// their knobs take the pointer, each with a 48pt grab area on touch.

export function RangeSlider({
  stops,
  ticks = stops,
  value,
  onChange,
  noun,
  children,
}: {
  stops: readonly number[]
  /** The stops labeled under the track, when not all of them. */
  ticks?: readonly number[]
  value: CountRange
  onChange: (next: CountRange) => void
  /** What's counted, in the plural: "pieces". */
  noun: string
  /** The line under the fields: the range in words and how many it holds. */
  children?: ReactNode
}) {
  const id = useId()
  const top = stops.length - 1
  const low = stopPosition(stops, value.min)
  const high = stopPosition(stops, value.max)
  const text = {
    min: String(value.min),
    max: value.max === null ? `${stops[top]}+` : `${value.max}`,
  }
  // A field being typed in keeps its own text until Enter or leaving it.
  const [draft, setDraft] = useState<{ end: 'min' | 'max'; text: string } | null>(null)
  function commit(end: 'min' | 'max', typed: string) {
    setDraft(null)
    const next = withTyped(value, end, typed)
    if (next) onChange(next)
  }

  const field = (end: 'min' | 'max', label: string) => (
    <input
      id={`${id}-${end}`}
      aria-label={label}
      inputMode="numeric"
      value={draft?.end === end ? draft.text : text[end]}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft({ end, text: event.target.value })}
      onBlur={(event) => commit(end, event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit(end, event.currentTarget.value)
        if (event.key === 'Escape' && draft) {
          event.stopPropagation()
          setDraft(null)
        }
      }}
      className="h-9 w-14 rounded-md border border-border bg-paper-raised text-center text-sm text-ink tabular-nums outline-none focus:border-accent"
    />
  )
  const knob = (end: 'min' | 'max', label: string) => (
    <input
      type="range"
      min={0}
      max={top}
      // A typed number can sit between two stops; a drag always lands on one.
      step="any"
      value={end === 'min' ? low : high}
      aria-label={label}
      aria-valuetext={text[end]}
      onChange={(event) =>
        onChange(withKnob(stops, value, end, stops[Math.round(Number(event.target.value))]))
      }
      onKeyDown={(event) => {
        const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
        if (!dir) return
        event.preventDefault()
        onChange(withKnob(stops, value, end, nextStop(stops, value[end], dir as 1 | -1)))
      }}
      // On the last stop the low knob sits over the high one, so it can still
      // be dragged back down.
      style={{ zIndex: end === 'max' ? 2 : low === top ? 3 : 1 }}
    />
  )

  return (
    <div className="range-slider-root flex flex-col">
      <div
        className="range-slider"
        style={
          {
            '--range-from': `${(low / top) * 100}%`,
            '--range-to': `${(high / top) * 100}%`,
          } as CSSProperties
        }
      >
        <div className="range-slider-track">
          <div className="range-slider-fill" />
        </div>
        {knob('min', `Fewest ${noun}`)}
        {knob('max', `Most ${noun}`)}
      </div>
      <div
        className="range-slider-ticks text-[11px] text-ink-faint tabular-nums"
        aria-hidden="true"
      >
        {ticks.map((t) => (
          <span key={t} style={{ left: `${(stopPosition(stops, t) / top) * 100}%` }}>
            {t === stops[top] ? `${t}+` : t}
          </span>
        ))}
      </div>
      <div className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
        {field('min', `Fewest ${noun}`)}
        <span>to</span>
        {field('max', `Most ${noun}`)}
        <span>{noun}</span>
      </div>
      {children}
    </div>
  )
}
