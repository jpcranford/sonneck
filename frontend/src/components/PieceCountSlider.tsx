import { nounFor } from '../lib/localeFormat'
import { PIECE_COUNT_STOPS, pieceCountText } from '../lib/pieceCount'
import type { CountRange } from '../lib/rangeStops'
import { RangeSlider } from './RangeSlider'

// The Books and People libraries' Piece count filter, with how many books or
// people the range holds under every other filter.
export function PieceCountSlider({
  value,
  onChange,
  count,
  of,
}: {
  value: CountRange
  onChange: (next: CountRange) => void
  /** Left out while unknown. */
  count?: number
  of: 'book' | 'person'
}) {
  return (
    <RangeSlider stops={PIECE_COUNT_STOPS} value={value} onChange={onChange} noun="pieces">
      {count !== undefined && (
        <p className="mt-2 text-xs text-ink-soft tabular-nums">
          {pieceCountText(value, 'Any number')} •{' '}
          <span className="font-semibold text-ink">{count.toLocaleString()}</span>{' '}
          {nounFor(count, of)}
        </p>
      )}
    </RangeSlider>
  )
}
