import { describe, expect, it } from 'vitest'
import { personInitials } from './personInitials'

describe('personInitials', () => {
  it('takes the first and last words', () => {
    expect(personInitials('Johann Sebastian Bach')).toBe('JB')
  })
  it('gives one letter for a one-word name', () => {
    expect(personInitials('Traditional')).toBe('T')
  })
  it('drops punctuation', () => {
    expect(personInitials('C. P. E. Bach')).toBe('CB')
    expect(personInitials('(Anonymous)')).toBe('A')
  })
  it('falls back to ? for no letters', () => {
    expect(personInitials('  ')).toBe('?')
  })
})
