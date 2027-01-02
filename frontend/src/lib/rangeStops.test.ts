import { describe, expect, it } from 'vitest'
import { inRange, nextStop, stopPosition, withKnob, withTyped } from './rangeStops'

const STOPS = [0, 1, 2, 3, 5, 10, 20, 50, 100]

describe('stopPosition', () => {
  it('puts each stop one step from the next', () => {
    expect(STOPS.map((s) => stopPosition(STOPS, s))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })
  it('puts a value between two stops between them, and the rest at the ends', () => {
    expect(stopPosition(STOPS, 15)).toBe(5.5)
    expect(stopPosition(STOPS, 446)).toBe(8)
    expect(stopPosition(STOPS, null)).toBe(8)
  })
})

describe('nextStop', () => {
  it('steps from a stop or from between two', () => {
    expect(nextStop(STOPS, 5, 1)).toBe(10)
    expect(nextStop(STOPS, 7, 1)).toBe(10)
    expect(nextStop(STOPS, 7, -1)).toBe(5)
  })
  it('stays at the ends, and steps down from no limit', () => {
    expect(nextStop(STOPS, 0, -1)).toBe(0)
    expect(nextStop(STOPS, null, 1)).toBe(100)
    expect(nextStop(STOPS, null, -1)).toBe(50)
  })
})

describe('withKnob', () => {
  it('stops a knob at the other one', () => {
    expect(withKnob(STOPS, { min: 3, max: 10 }, 'min', 50)).toEqual({ min: 10, max: 10 })
    expect(withKnob(STOPS, { min: 3, max: 10 }, 'max', 1)).toEqual({ min: 3, max: 3 })
  })
  it('means no upper limit on the last stop', () => {
    expect(withKnob(STOPS, { min: 3, max: 10 }, 'max', 100)).toEqual({ min: 3, max: null })
    expect(withKnob(STOPS, { min: 3, max: null }, 'min', 100)).toEqual({ min: 100, max: null })
  })
})

describe('withTyped', () => {
  it('takes any number, past the last stop too', () => {
    expect(withTyped({ min: 0, max: null }, 'min', '200')).toEqual({ min: 200, max: null })
    expect(withTyped({ min: 0, max: null }, 'max', ' 446 ')).toEqual({ min: 0, max: 446 })
  })
  it('pushes the other end along', () => {
    expect(withTyped({ min: 3, max: 10 }, 'min', '12')).toEqual({ min: 12, max: 12 })
    expect(withTyped({ min: 3, max: 10 }, 'max', '2')).toEqual({ min: 2, max: 2 })
  })
  it('reads a plus as no upper limit, and ignores what isn’t a number', () => {
    expect(withTyped({ min: 3, max: 10 }, 'max', '100+')).toEqual({ min: 3, max: null })
    expect(withTyped({ min: 3, max: 10 }, 'min', 'ten')).toBeNull()
    expect(withTyped({ min: 3, max: 10 }, 'min', '')).toBeNull()
  })
})

describe('inRange', () => {
  it('includes both ends, and everything above with no limit', () => {
    expect([2, 3, 10, 11].map((n) => inRange(n, { min: 3, max: 10 }))).toEqual([
      false,
      true,
      true,
      false,
    ])
    expect(inRange(446, { min: 3, max: null })).toBe(true)
  })
})
