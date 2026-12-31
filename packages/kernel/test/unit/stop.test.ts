import { PassingFailure, runUntilStop, StopRequested, stopSignal, throwIfStopping } from '../../src/index.js'

describe('the stop of the process, as the work of a job sees it', () => {
  it('shows no signal outside a job and ends nothing there', () => {
    expect(stopSignal()).toBeUndefined()
    expect(() => {
      throwIfStopping()
    }).not.toThrow()
  })

  it('shows the signal of the job through its awaits, and ends its work at a point where the process is stopping', async () => {
    const stopping = new AbortController()

    await runUntilStop(stopping.signal, async () => {
      await Promise.resolve()
      expect(stopSignal()).toBe(stopping.signal)
      expect(() => {
        throwIfStopping()
      }).not.toThrow()
      stopping.abort()
      await Promise.resolve()
      expect(() => {
        throwIfStopping()
      }).toThrow(StopRequested)
    })

    expect(stopSignal()).toBeUndefined()
  })

  it('is a passing failure, which every place that lets one through lets this through', () => {
    expect(new StopRequested()).toBeInstanceOf(PassingFailure)
    expect(new StopRequested().name).toBe('StopRequested')
  })
})
