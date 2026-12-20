import { describe, expect, it } from 'vitest'
import { parseSavedQuery, savedQueryFrom } from './savedQuery'
import { EMPTY_PIECE_FILTERS } from './pieceFilterState'

describe('savedQuery', () => {
  it('round-trips a search and every kind of filter', () => {
    const filters = {
      ...EMPTY_PIECE_FILTERS,
      keyId: { '3': 'include' as const },
      userTagId: { '7': 'include' as const, '9': 'exclude' as const },
      practiceStatus: { Learned: 'exclude' as const },
      favorite: 'include' as const,
      bookless: 'exclude' as const,
      pages: { min: 3, max: 8 },
    }
    const raw = savedQueryFrom(' fake book ', filters)
    expect(new URLSearchParams(raw).get('query')).toBe('fake book')
    expect(parseSavedQuery(raw)).toEqual({ query: 'fake book', filters })
  })

  it('reads an empty or missing search as no filters', () => {
    expect(parseSavedQuery('')).toEqual({ query: '', filters: EMPTY_PIECE_FILTERS })
    expect(parseSavedQuery(null)).toEqual({ query: '', filters: EMPTY_PIECE_FILTERS })
    expect(savedQueryFrom('', EMPTY_PIECE_FILTERS)).toBe('')
  })
})
