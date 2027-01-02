// A two-knob slider whose stops needn't be evenly spaced in value
// (components/RangeSlider.tsx): each stop sits one even step from the next on
// the track, and a typed value between two stops sits between them. No
// markup, so it's tested here.

/** A range of whole numbers; a null `max` has no upper limit. */
export interface CountRange {
  min: number
  max: number | null
}

export function sameRange(a: CountRange, b: CountRange): boolean {
  return a.min === b.min && a.max === b.max
}

export function inRange(n: number, r: CountRange): boolean {
  return n >= r.min && (r.max === null || n <= r.max)
}

/** Where a value sits on the track, counted in stops: 0 at the first, and the
 * last stop's place for it, anything past it and "no limit". */
export function stopPosition(stops: readonly number[], value: number | null): number {
  const last = stops.length - 1
  if (value === null || value >= stops[last]) return last
  if (value <= stops[0]) return 0
  const i = stops.findLastIndex((s) => s <= value)
  return i + (value - stops[i]) / (stops[i + 1] - stops[i])
}

/** The next stop above a value (1) or below it (-1), for the arrow keys;
 * the end stop when there's none. */
export function nextStop(stops: readonly number[], value: number | null, dir: 1 | -1): number {
  const last = stops[stops.length - 1]
  const from = value ?? last
  if (dir === 1) return stops.find((s) => s > from) ?? last
  return stops.findLast((s) => s < from) ?? stops[0]
}

/** The range with one knob moved to a stop. A knob stops at the other one,
 * and the high knob on the last stop means no upper limit. */
export function withKnob(
  stops: readonly number[],
  r: CountRange,
  end: 'min' | 'max',
  stop: number,
): CountRange {
  const last = stops[stops.length - 1]
  if (end === 'min') return { ...r, min: Math.min(stop, r.max ?? last) }
  return { ...r, max: stop >= last ? null : Math.max(stop, r.min) }
}

/** The range with one end typed in, which pushes the other end along rather
 * than crossing it. "100+" as the high end is no upper limit; any other
 * number is taken exactly. Null when the text isn't a number. */
export function withTyped(r: CountRange, end: 'min' | 'max', text: string): CountRange | null {
  const m = /^\s*(\d+)\s*(\+?)\s*$/.exec(text)
  if (!m) return null
  const n = Number(m[1])
  if (end === 'min') return { min: n, max: r.max === null ? null : Math.max(n, r.max) }
  return m[2] ? { ...r, max: null } : { min: Math.min(n, r.min), max: n }
}
