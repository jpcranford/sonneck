import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { atLeast } from './minDuration'

describe('atLeast', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  const after = <T>(ms: number, value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

  it('holds a fast request to the minimum, then gives its answer', async () => {
    const done = vi.fn()
    void atLeast(after(5, 'saved'), 250).then(done)
    await vi.advanceTimersByTimeAsync(249)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toHaveBeenCalledWith('saved')
  })
  it('adds nothing to a slow one', async () => {
    const done = vi.fn()
    void atLeast(after(900, 'saved'), 250).then(done)
    await vi.advanceTimersByTimeAsync(900)
    expect(done).toHaveBeenCalledWith('saved')
  })
  it('reports a failure at once', async () => {
    const failed = vi.fn()
    void atLeast(Promise.reject(new Error('no')), 250).catch(failed)
    await vi.advanceTimersByTimeAsync(0)
    expect(failed).toHaveBeenCalled()
  })
})
