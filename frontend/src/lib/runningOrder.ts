// Layout of a Setlists library card's running order (shared by
// components/SetlistRunningOrder.tsx and its mockup). Every page has the
// same diagonal, a letter page's at PAGE_HEIGHT of the card's 3:2 box, so
// each keeps its own shape at one size: a landscape page wider and shorter.
// The pages behind show past the one in front by their right edges, so
// those are spaced evenly (one step, as long as the row fits in 92% of the
// box, never more than side by side with a small gap), and no page starts
// further left than the one in front of it, so none peeks out on the wrong
// side; a wider page behind just shows a little more. Centered.

export const PAGE_HEIGHT = 66 // % of the box, for a letter page
export const LETTER = 8.5 / 11

// In box units where the box is 3 wide and 2 tall.
const BOX_W = 3
const BOX_H = 2
const DIAGONAL = Math.hypot((PAGE_HEIGHT / 100) * BOX_H, (PAGE_HEIGHT / 100) * BOX_H * LETTER)

/** Widths and left edges, in % of the box's width, for pages of these
 * shapes (width ÷ height). */
export function runningOrderLayout(aspects: number[]): { widths: number[]; lefts: number[] } {
  const widths = aspects.map((a) => ((DIAGONAL / Math.hypot(1, a)) * a * 100) / BOX_W)
  if (widths.length === 0) return { widths, lefts: [] }
  const place = (step: number) => {
    const lefts = [0]
    let right = widths[0]
    for (let i = 1; i < widths.length; i++) {
      right = Math.max(right + step, lefts[i - 1] + widths[i])
      lefts.push(right - widths[i])
    }
    return { lefts, span: right }
  }
  // The longest step that fits, found by halving (the span grows with it).
  let lo = 0
  let hi = Math.max(...widths) * 1.06
  if (place(hi).span <= 92) lo = hi
  else
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2
      if (place(mid).span <= 92) lo = mid
      else hi = mid
    }
  const { lefts, span } = place(lo)
  const start = (100 - span) / 2
  return { widths, lefts: lefts.map((l) => l + start) }
}
