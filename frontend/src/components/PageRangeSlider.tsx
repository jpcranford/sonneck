import {
  PAGES_TOP,
  fromCountRange,
  isAnyPages,
  pageRangeText,
  toCountRange,
  type PageRange,
} from '../lib/pageRange'
import { nounFor } from '../lib/localeFormat'
import { RangeSlider } from './RangeSlider'

// The piece libraries' Pages filter (design A of a side-by-side): two knobs on
// one track from 1 to "12+", a page a step.

const STOPS = Array.from({ length: PAGES_TOP }, (_, i) => i + 1)
const TICKS = [1, 4, 8, PAGES_TOP]

export function PageRangeSlider({
  value,
  onChange,
  count,
}: {
  value: PageRange
  onChange: (next: PageRange) => void
  /** How many pieces the range holds, for the line under it; left out
   * while unknown. */
  count?: number
}) {
  return (
    <RangeSlider
      stops={STOPS}
      ticks={TICKS}
      value={toCountRange(value)}
      onChange={(next) => onChange(fromCountRange(next))}
      noun="pages"
    >
      {count !== undefined && (
        <p className="mt-2 text-xs text-ink-soft tabular-nums">
          {isAnyPages(value) ? 'Any length' : pageRangeText(value)} •{' '}
          <span className="font-semibold text-ink">{count.toLocaleString()}</span>{' '}
          {nounFor(count, 'piece')}
        </p>
      )}
    </RangeSlider>
  )
}
