import { describe, expect, it } from 'vitest'
import {
  ANY_PIECE_COUNT,
  PEOPLE_AT_REST,
  booksInRange,
  peopleResting,
  pieceCountParams,
  pieceCountPick,
  pieceCountText,
} from './pieceCount'

describe('pieceCountText', () => {
  it('words every kind of range', () => {
    const text = (min: number, max: number | null) => pieceCountText({ min, max }, 'Everyone')
    expect(text(0, null)).toBe('Everyone')
    expect(text(1, null)).toBe('1+ pieces')
    expect(text(50, null)).toBe('50+ pieces')
    expect(text(0, 0)).toBe('No pieces')
    expect(text(1, 1)).toBe('1 piece')
    expect(text(10, 10)).toBe('10 pieces')
    expect(text(0, 1)).toBe('Up to 1 piece')
    expect(text(0, 5)).toBe('Up to 5 pieces')
    expect(text(3, 10)).toBe('3–10 pieces')
  })
})

describe('People’s slider', () => {
  it('rests on 3 or more until something narrows the list, then on everyone', () => {
    expect(peopleResting(false)).toEqual(PEOPLE_AT_REST)
    expect(peopleResting(true)).toEqual(ANY_PIECE_COUNT)
  })
  it('is a filter only away from where it rests', () => {
    expect(pieceCountPick({ min: 3, max: null }, peopleResting(false))).toBeNull()
    expect(pieceCountPick({ min: 3, max: null }, peopleResting(true))).toEqual({
      min: 3,
      max: null,
    })
    expect(pieceCountPick(ANY_PIECE_COUNT, peopleResting(false))).toEqual(ANY_PIECE_COUNT)
    expect(pieceCountPick(ANY_PIECE_COUNT, peopleResting(true))).toBeNull()
  })
})

describe('the Books filter', () => {
  it('sends only the ends that limit, zero included as a most', () => {
    expect(pieceCountParams(null)).toEqual({})
    expect(pieceCountParams({ min: 3, max: null })).toEqual({ minPieces: 3, maxPieces: undefined })
    expect(pieceCountParams({ min: 0, max: 0 })).toEqual({ minPieces: undefined, maxPieces: 0 })
  })
  it('counts the books in a range', () => {
    const counts = [
      { pieces: 0, count: 1 },
      { pieces: 3, count: 2 },
      { pieces: 446, count: 1 },
    ]
    expect(booksInRange(counts, ANY_PIECE_COUNT)).toBe(4)
    expect(booksInRange(counts, { min: 1, max: 3 })).toBe(2)
    expect(booksInRange(counts, { min: 200, max: null })).toBe(1)
  })
})
