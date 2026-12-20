import { describe, expect, it } from 'vitest'
import { pickerOpeningList } from './setlistPickerList'

interface S {
  id: number
  name: string
  gigDate?: string | null
  archived?: boolean
}

const sets: S[] = [
  { id: 1, name: 'Idea XIV' },
  { id: 2, name: 'Test III', gigDate: '2027-05-10' },
  { id: 3, name: 'Test II', gigDate: '2026-12-31' },
  { id: 6, name: 'Prologue', gigDate: '2026-08-29', archived: true },
  { id: 7, name: 'Later', gigDate: '2027-09-01' },
]
const archived = (s: S) => !!s.archived
const ids = (list: S[]) => list.map((s) => s.id)

describe('pickerOpeningList', () => {
  it('lists the piece’s own live sets first, undated after dated, then upcoming', () => {
    expect(ids(pickerOpeningList(sets, new Set([1, 2, 6]), archived))).toEqual([2, 1, 3, 7])
  })

  it('fills up to the limit with upcoming sets only', () => {
    expect(ids(pickerOpeningList(sets, new Set([1, 2]), archived, 3))).toEqual([2, 1, 3])
  })

  it('never cuts the piece’s own sets at the limit', () => {
    expect(ids(pickerOpeningList(sets, new Set([1, 2, 3, 7]), archived, 2))).toEqual([3, 2, 7, 1])
  })

  it('with no memberships it is the soonest dated upcoming sets', () => {
    expect(ids(pickerOpeningList(sets, new Set(), archived))).toEqual([3, 2, 7])
  })
})
