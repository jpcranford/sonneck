import { describe, expect, it } from 'vitest'
import { bioFromDescription, personAutofill } from './personAutofill'

// Descriptions as Wikipedia really returns them.
describe('bioFromDescription', () => {
  it.each([
    [
      'Alexandre Pierre-François Boëly (19 April 1785 – 27 December 1858) was a French composer, organist, pianist, and violist.',
      'Alexandre Pierre-François Boëly was a French composer, organist, pianist, and violist.',
    ],
    [
      'Clara Josephine Schumann (; German: [ˈklaːʁa jozəˈfiːnə ˈʃuːman]; née Wieck; 13 September 1819 – 20 May 1896) was a German virtuoso pianist, composer, and piano teacher.',
      'Clara Josephine Schumann was a German virtuoso pianist, composer, and piano teacher.',
    ],
    [
      'Johann Sebastian Bach (31 March [O.S. 21 March] 1685 – 28 July 1750) was a German composer.',
      'Johann Sebastian Bach was a German composer.',
    ],
    [
      'Hildegard of Bingen (German: Hildegard von Bingen, pronounced [ˈbɪŋən]; c.\u20091098 – 17 September 1179), also known as the "Sibyl of the Rhine", was a German Benedictine abbess.',
      'Hildegard of Bingen, also known as the "Sibyl of the Rhine", was a German Benedictine abbess.',
    ],
    [
      'John Towner Williams (born \nFebruary 8, 1932) is an American composer and conductor.  He has composed film scores.',
      'John Towner Williams is an American composer and conductor. He has composed film scores.',
    ],
    ['Dvorak ( ) is a keyboard layout.', 'Dvorak is a keyboard layout.'],
  ])('drops the dates and pronunciation after the name', (from, to) => {
    expect(bioFromDescription(from)).toBe(to)
  })

  it.each([
    'Randy Hall is an American singer, guitarist, and record producer.',
    'The three-hand effect (or three-hand technique) is a means of playing on the piano.',
    'He was a composer, best known for Stoner (1965) and Augustus (1972).',
    'An unfinished bracket (born 1900 was a composer.',
    '',
  ])('leaves other text alone: %s', (text) => {
    expect(bioFromDescription(text)).toBe(text)
  })

  it('keeps a nickname in brackets while dropping the dates', () => {
    expect(
      bioFromDescription('Edward (Duke) Ellington (April 29, 1899 – May 24, 1974) was a pianist.'),
    ).toBe('Edward (Duke) Ellington was a pianist.')
  })
})

describe('personAutofill', () => {
  const blank = { bio: '', birthYear: '', deathYear: '' }
  const composer = { description: 'John Williams is a composer.', birthYear: 1932, deathYear: null }
  const author = { description: 'John Williams was an author.', birthYear: 1922, deathYear: 1994 }

  it('fills only the blank fields', () => {
    expect(personAutofill(blank, {}, author)).toEqual({
      bio: 'John Williams was an author.',
      birthYear: '1922',
      deathYear: '1994',
    })
    expect(personAutofill({ ...blank, bio: 'Mine', birthYear: '1900' }, {}, author)).toEqual({
      deathYear: '1994',
    })
  })

  it('a second pick replaces what the first filled in, clearing what it lacks', () => {
    const first = personAutofill(blank, {}, author)
    expect(personAutofill({ ...blank, ...first }, first, composer)).toEqual({
      bio: 'John Williams is a composer.',
      birthYear: '1932',
      deathYear: '',
    })
  })

  it('never replaces a filled field changed since', () => {
    const first = personAutofill(blank, {}, author)
    const edited = { ...blank, ...first, bio: 'John Williams was an author. I met him once.' }
    expect(personAutofill(edited, first, composer)).not.toHaveProperty('bio')
  })

  it('changes nothing when the same result is picked again', () => {
    const first = personAutofill(blank, {}, author)
    expect(personAutofill({ ...blank, ...first }, first, author)).toEqual({})
  })
})
