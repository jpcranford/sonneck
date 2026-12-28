import { describe, expect, it } from 'vitest'
import { formatDuration, mmssToSeconds, secondsToMMSS } from './duration'

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [9, '0:09'],
    [265, '4:25'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3665, '1:01:05'],
    [5285, '1:28:05'],
    [36000, '10:00:00'],
  ])('shows %i seconds as %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text)
  })
})

describe('a duration field', () => {
  it.each([0, 265, 3600, 5285])('reads back what it holds: %i seconds', (seconds) => {
    expect(mmssToSeconds(secondsToMMSS(seconds))).toBe(seconds)
  })
  it('stays minutes and seconds past an hour', () => {
    expect(secondsToMMSS(5285)).toBe('88:05')
  })
})
