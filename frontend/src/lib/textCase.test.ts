import { describe, expect, it } from 'vitest'
import { nameCase, titleCase } from './textCase'

describe('titleCase', () => {
  it('capitalizes major words and lowercases minor ones', () => {
    expect(titleCase('the sound of music')).toBe('The Sound of Music')
  })

  it('always capitalizes the first and last word, even if minor', () => {
    expect(titleCase('a tale of the sea')).toBe('A Tale of the Sea')
  })

  it('capitalizes the word right after a colon', () => {
    expect(titleCase('prelude: an introduction')).toBe('Prelude: An Introduction')
  })

  it('normalizes ALL CAPS input', () => {
    expect(titleCase('SONATA IN C MINOR')).toBe('Sonata in C Minor')
  })

  it('capitalizes after internal hyphens', () => {
    expect(titleCase('well-tempered clavier')).toBe('Well-Tempered Clavier')
  })

  it('capitalizes the letter right after an opening parenthesis', () => {
    expect(titleCase('somewhere (reprise)')).toBe('Somewhere (Reprise)')
  })

  it('capitalizes a minor word right after an opening parenthesis, unlike mid-title', () => {
    expect(titleCase('somewhere (the reprise)')).toBe('Somewhere (The Reprise)')
  })

  it('leaves contractions and possessives lowercase after the apostrophe', () => {
    expect(titleCase("charlie's angels")).toBe("Charlie's Angels")
    expect(titleCase("you're my sunshine")).toBe("You're My Sunshine")
    expect(titleCase('don’t stop believin’')).toBe('Don’t Stop Believin’')
    expect(titleCase("rock 'n' roll")).toBe("Rock 'n' Roll")
  })

  it('keeps a contraction after a single letter lowercase', () => {
    expect(titleCase("i've got rhythm")).toBe("I've Got Rhythm")
    expect(titleCase('I’LL BE SEEING YOU')).toBe('I’ll Be Seeing You')
    expect(titleCase("i'm beginning to see the light")).toBe("I'm Beginning to See the Light")
    expect(titleCase("i'd rather be blue")).toBe("I'd Rather Be Blue")
    expect(titleCase("o'er the hills")).toBe("O'er the Hills")
  })

  it('capitalizes the first letter after a leading apostrophe or quote', () => {
    expect(titleCase("'twas in the moon of wintertime")).toBe("'Twas in the Moon of Wintertime")
    expect(titleCase('’tis the gift to be simple')).toBe('’Tis the Gift to Be Simple')
    expect(titleCase('“ave maria”')).toBe('“Ave Maria”')
  })

  it("capitalizes after a single-letter elision like O' or L'", () => {
    expect(titleCase("l'arlésienne suite")).toBe("L'Arlésienne Suite")
    expect(titleCase("(o'brien's song)")).toBe("(O'Brien's Song)")
  })

  it('leaves blank input untouched', () => {
    expect(titleCase('')).toBe('')
    expect(titleCase('   ')).toBe('   ')
  })

  it('collapses extra internal whitespace', () => {
    expect(titleCase('waltz   in   a-flat')).toBe('Waltz in A-Flat')
  })
})

describe('nameCase', () => {
  it('capitalizes each part of a plain name', () => {
    expect(nameCase('johann sebastian bach')).toBe('Johann Sebastian Bach')
  })

  it('keeps a mid-name particle lowercase', () => {
    expect(nameCase('ludwig van beethoven')).toBe('Ludwig van Beethoven')
  })

  it('capitalizes a particle when it is the first word', () => {
    expect(nameCase('van beethoven')).toBe('Van Beethoven')
  })

  it('capitalizes both letters of a two-initial abbreviation', () => {
    expect(nameCase('j.s. bach')).toBe('J.S. Bach')
  })

  it("capitalizes after O' and D' but not in a possessive", () => {
    expect(nameCase("sinéad o'connor")).toBe("Sinéad O'Connor")
    expect(nameCase("vincent d'indy")).toBe("Vincent D'Indy")
    expect(nameCase('d’arcy smith')).toBe('D’Arcy Smith')
  })

  it('normalizes ALL CAPS input', () => {
    expect(nameCase('FRÉDÉRIC CHOPIN')).toBe('Frédéric Chopin')
  })

  it('leaves blank input untouched', () => {
    expect(nameCase('')).toBe('')
  })

  it('never capitalizes "and" joining two credited names', () => {
    expect(nameCase('rodgers and hammerstein')).toBe('Rodgers and Hammerstein')
  })

  it('keeps "and" lowercase even as the first word', () => {
    expect(nameCase('and sullivan')).toBe('and Sullivan')
  })
})
