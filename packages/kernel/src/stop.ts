import { AsyncLocalStorage } from 'node:async_hooks'
import { PassingFailure } from './job-queue.js'

/**
 * A job's work that ends at the stop of its process, before it began something that cannot be taken back. It is a passing failure, so that
 * every place that lets one through lets this through; the queue does not count it as a try: it gives the job back, and the next worker takes it up.
 */
export class StopRequested extends PassingFailure {
  constructor() {
    super('the process is stopping')
    this.name = 'StopRequested'
  }
}

const storage = new AsyncLocalStorage<AbortSignal>()

/** Runs `work` for a job of a queue whose process may stop: `signal` aborts when it does. */
export function runUntilStop<Value>(signal: AbortSignal, work: () => Value): Value {
  return storage.run(signal, work)
}

/** The signal of the job whose work this is, which aborts when the process stops; none outside a job. */
export const stopSignal = (): AbortSignal | undefined => storage.getStore()

/** Ends the work of a job whose process is stopping, at a point where it may be taken up again; the work outside a job goes on. */
export function throwIfStopping(): void {
  if (storage.getStore()?.aborted === true) throw new StopRequested()
}
