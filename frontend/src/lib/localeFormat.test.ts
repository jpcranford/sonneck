import { describe, expect, it } from 'vitest'
import { counted, formatDateRange, NOUNS, nounFor, plural, relativeDays } from './localeFormat'

// Intl separates range parts with thin or narrow spaces; compare on plain ones.
const plain = (s: string) => s.replace(/[\u2009\u202f]/g, ' ')

describe('plural', () => {
  it('picks the English form', () => {
    expect(plural(1, { one: 'day', other: 'days' })).toBe('day')
    expect(plural(0, { one: 'day', other: 'days' })).toBe('days')
    expect(plural(21, { one: 'day', other: 'days' })).toBe('days')
  })
  it("follows a language's own categories, falling back to other", () => {
    const forms = { one: 'dzień', few: 'dni', many: 'dni', other: 'dnia' }
    expect(plural(1, forms, 'pl')).toBe('dzień')
    expect(plural(3, forms, 'pl')).toBe('dni')
    expect(plural(3, { other: 'x' }, 'pl')).toBe('x')
  })
})

describe('counted words', () => {
  it('put the number with the form it takes', () => {
    expect(counted(1, 'piece')).toBe('1 piece')
    expect(counted(0, 'piece')).toBe('0 pieces')
    expect(counted(2, 'entry')).toBe('2 entries')
    expect(counted(1, 'weekShort')).toBe('1 wk')
  })
  it('come alone too', () => {
    expect(nounFor(1, 'person')).toBe('person')
    expect(nounFor(3, 'person')).toBe('people')
  })
  it('each have two different forms', () => {
    for (const [name, forms] of Object.entries(NOUNS)) expect(forms.one, name).not.toBe(forms.other)
  })
})

describe('relativeDays', () => {
  it('reads naturally', () => {
    expect(relativeDays(0, 'en')).toBe('today')
    expect(relativeDays(1, 'en')).toBe('yesterday')
    expect(relativeDays(9, 'en')).toBe('9 days ago')
    expect(relativeDays(21, 'en')).toBe('3 weeks ago')
    expect(relativeDays(90, 'en')).toBe('3 months ago')
  })
  it('in other languages', () => {
    expect(relativeDays(1, 'fr')).toBe('hier')
    expect(relativeDays(9, 'de')).toBe('vor 9 Tagen')
  })
})

describe('formatDateRange', () => {
  it('shares the month within one', () => {
    expect(plain(formatDateRange('2026-12-13', '2026-12-19', undefined, 'en-US'))).toBe(
      'Dec 13 – 19',
    )
  })
  it('names both months across two', () => {
    expect(plain(formatDateRange('2026-11-29', '2026-12-05', undefined, 'en-US'))).toBe(
      'Nov 29 – Dec 5',
    )
  })
  it('in other languages', () => {
    expect(plain(formatDateRange('2026-12-13', '2026-12-19', undefined, 'fr'))).toBe('13–19 déc.')
  })
})
