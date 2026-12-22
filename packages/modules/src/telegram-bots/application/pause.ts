import { setTimeout as sleep } from 'node:timers/promises'

/** A wait that ends early when the runner stops. */
export const pause = (ms: number, signal?: AbortSignal): Promise<void> =>
  sleep(ms, undefined, { ...(signal && { signal }) }).catch(() => undefined)
