import { describe, expect, it } from 'vitest'
import { fieldsForPieces, reconcilePieceFields } from './pieceFields'

const blank = { title: '', composer: [], arranger: [] }
const named = (title: string) => ({ title, composer: [{ id: 1, name: 'Bach' }], arranger: [] })
const pieces = [
  { start: 1, end: 2 },
  { start: 3, end: 3 },
]

describe('fieldsForPieces', () => {
  it('fills in blank fields for a draft that has too few', () => {
    expect(fieldsForPieces(pieces, [])).toEqual([blank, blank])
    expect(fieldsForPieces(pieces, [named('Trio')])).toEqual([named('Trio'), blank])
  })

  it('keeps the ones it has', () => {
    const fields = [named('Trio'), named('Duo')]
    expect(fieldsForPieces(pieces, fields)).toEqual(fields)
  })
})

describe('reconcilePieceFields', () => {
  it('keeps what was typed for a piece whose pages did not change', () => {
    const revised = [{ start: 1, end: 1 }, { start: 2, end: 2 }, pieces[1]]
    expect(reconcilePieceFields(revised, pieces, [named('Trio'), named('Duo')])).toEqual([
      blank,
      blank,
      named('Duo'),
    ])
  })

  it('starts blank when the pieces were never named', () => {
    expect(reconcilePieceFields(pieces, pieces, [])).toEqual([blank, blank])
  })
})
