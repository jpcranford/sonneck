import { describe, expect, it } from 'vitest'
import { splitLastWord } from './splitLastWord'

describe('splitLastWord', () => {
  it('splits off the last word, keeping the space before it', () => {
    expect(splitLastWord('Vater unser (Our Father)')).toEqual(['Vater unser (Our ', 'Father)'])
  })

  it('gives a one-word title whole', () => {
    expect(splitLastWord('Trio')).toEqual(['', 'Trio'])
  })

  it('ignores spaces at the end', () => {
    expect(splitLastWord('Trio in C  ')).toEqual(['Trio in ', 'C'])
    expect(splitLastWord('  ')).toEqual(['', ''])
  })
})
