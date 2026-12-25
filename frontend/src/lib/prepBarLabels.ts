// What the Piece Preparation modes' buttons say as their bars get tighter
// (the Trim mode's and Even Out Pages'; hooks/useLabelsThatFit.ts), barest
// first: the bar takes the last of these that fits, so a name is shortened
// only when its full one doesn't fit, and gives way to its icon only when the
// short one doesn't either. An empty name is the icon alone.

export const TRIM_LABELS = [
  { same: '', all: '', reset: '', auto: '' },
  { same: '', all: '', reset: '', auto: 'Auto trim' },
  { same: '', all: '', reset: 'Reset page', auto: 'Auto trim' },
  { same: '', all: 'Auto all', reset: 'Reset page', auto: 'Auto trim' },
  { same: '', all: 'Auto all pages', reset: 'Reset page', auto: 'Auto trim' },
  { same: 'Same as previous', all: 'Auto all', reset: 'Reset page', auto: 'Auto trim' },
  { same: 'Same as previous', all: 'Auto all pages', reset: 'Reset page', auto: 'Auto trim' },
] as const

/** `tight` draws the two buttons' own padding in. */
export const EVEN_OUT_LABELS = [
  { auto: '', adjust: 'Adjust', tight: true },
  { auto: 'Auto all', adjust: 'Adjust', tight: true },
  { auto: 'Auto all', adjust: 'Adjust page', tight: false },
  { auto: 'Auto all pages', adjust: 'Adjust page', tight: false },
] as const
