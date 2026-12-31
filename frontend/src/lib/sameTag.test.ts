import { describe, expect, it } from 'vitest'
import { sameTag, withNewTags } from './sameTag'

const anna = { id: -1, name: 'Anna Alpha' }
const boris = { id: -1, name: 'Boris Beta' } // the first one typed into another field
const bach = { id: 7, name: 'J. S. Bach' }

describe('sameTag', () => {
  it('tells two new people apart though they share a placeholder id', () => {
    expect(sameTag(anna, boris)).toBe(false)
  })

  it('knows a new person by name, whatever placeholder each field gave them', () => {
    expect(sameTag(anna, { id: -4, name: 'anna  alpha' })).toBe(true)
    expect(sameTag(bach, { id: -1, name: 'J. S. Bach' })).toBe(true)
  })

  it('goes by id for real ones, even with the same name', () => {
    expect(sameTag(bach, { id: 7, name: 'Bach' })).toBe(true)
    expect(sameTag(bach, { id: 8, name: 'J. S. Bach' })).toBe(false)
  })
})

describe('withNewTags', () => {
  it('collects the new ones once each', () => {
    expect(withNewTags([], [anna, bach, boris, { id: -2, name: 'Anna Alpha' }])).toEqual([
      anna,
      boris,
    ])
  })

  it('returns the same list when there is nothing new', () => {
    const known = [anna]
    expect(withNewTags(known, [bach, { id: -3, name: 'Anna Alpha' }])).toBe(known)
  })
})
