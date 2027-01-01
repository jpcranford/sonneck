import type { Tag } from '../api/types'

// What the book upload's naming step holds for each piece.
export type PieceFields = { title: string; composer: Tag[]; arranger: Tag[] }

type PageRange = { start: number; end: number }

const blankFields = (): PieceFields => ({ title: '', composer: [], arranger: [] })

// One set of fields per piece, blank where a draft has none. A draft can hold
// fewer than its pieces (left on the split step before any were named, or
// saved by a version that could drop them), and the naming step can't draw a
// piece without fields.
export function fieldsForPieces(pieces: PageRange[], fields: PieceFields[]): PieceFields[] {
  return pieces.map((_, i) => fields[i] ?? blankFields())
}

// Carries a piece's already-typed fields across a Split-step revision —
// matched by (start, end) against oldPieces, not by array position, so a
// piece that's genuinely unchanged (same page range, just shifted to a
// different index because a split elsewhere added/removed a piece) keeps
// what was already typed for it. Only a piece whose own range doesn't
// exist in oldPieces at all (new, or its own boundary actually moved)
// starts blank.
export function reconcilePieceFields(
  newPieces: PageRange[],
  oldPieces: PageRange[],
  oldFields: PieceFields[],
): PieceFields[] {
  return newPieces.map((piece) => {
    const oldIndex = oldPieces.findIndex((p) => p.start === piece.start && p.end === piece.end)
    return oldFields[oldIndex] ?? blankFields()
  })
}
