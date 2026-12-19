/** Why a try did not answer in a way worth keeping, and may be tried again: a timeout, a rate limit or a transient error of the server. */
export class RetryableFailure extends Error {}

export interface BackoffOptions {
  readonly maxTries: number
  /** The wait before the second try; it doubles before each next one. */
  readonly firstBackoffMs: number
  readonly sleep: (ms: number) => Promise<void>
  /** Makes the error to throw when the last try failed too. */
  readonly exhausted: (failure: RetryableFailure) => Error
}

/** The real wait between two tries. */
export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/**
 * The real wait, cut short when `signal` aborts: it then rejects with the signal's reason, so that a run waiting to try again does not hold up
 * the bot's stop (I-35).
 */
export const waitUnlessAborted = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason as Error)
      return
    }
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(signal.reason as Error)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })

/**
 * Runs `attempt` until it answers, waiting longer between the tries (stack §3: backoff is the adapter's, for transient failures only).
 * A `RetryableFailure` is tried again; after `maxTries` it becomes the error `exhausted` makes. Any other error passes through at once.
 */
export async function retryWithBackoff<T>(attempt: () => Promise<T>, options: BackoffOptions): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await attempt()
    } catch (error) {
      if (!(error instanceof RetryableFailure)) {
        throw error
      }
      if (tries >= options.maxTries) {
        throw options.exhausted(error)
      }
      await options.sleep(options.firstBackoffMs * 2 ** (tries - 1))
    }
  }
}
