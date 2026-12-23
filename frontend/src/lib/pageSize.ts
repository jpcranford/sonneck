// Pages of different shapes at one visual size: every page gets the same
// diagonal, so a landscape page is wider and shorter than a portrait one
// rather than bigger or smaller (the Setlists library's cards,
// lib/runningOrder.ts; Practice History's piece rows).

/** A letter page's shape (width ÷ height), assumed until a thumbnail loads. */
export const LETTER = 8.5 / 11

/** The size of a page of shape `aspect` (width ÷ height) whose diagonal is
 * `diagonal`, in the same unit. */
export function pageAtDiagonal(
  diagonal: number,
  aspect: number,
): { width: number; height: number } {
  const height = diagonal / Math.hypot(1, aspect)
  return { width: height * aspect, height }
}

/** The diagonal of a letter page this tall. */
export const letterDiagonal = (height: number) => height * Math.hypot(1, LETTER)
