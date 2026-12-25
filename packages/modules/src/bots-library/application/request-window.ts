import type { Clock } from '@quaerentor/kernel'

/** The most keys a window remembers before it sweeps the ones that went quiet. */
const SWEEP_AT = 5000

/**
 * The limit of requests for one signed-in user (task 25.5): at most `limit` in any `windowMs`, counted by the user's id in this process's memory.
 * It needs no table and no setting, and a restart forgets it; with several API processes each has its own count, so the limit a user meets is
 * at most the number of processes times `limit`. That is enough for what it guards (a script that presses a thumb all day), and an open route of
 * the API has none of its own. Only an id of a user is kept, never an address.
 */
export class RequestWindow {
  private readonly seen = new Map<string, number[]>()

  constructor(
    private readonly clock: Clock,
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  /** Counts a request of the key and says whether it may go on; a request that is refused is not counted. */
  allows(key: string): boolean {
    const now = this.clock.now().getTime()
    const since = now - this.windowMs
    const times = (this.seen.get(key) ?? []).filter((at) => at > since)
    const allowed = times.length < this.limit
    if (allowed) times.push(now)
    this.seen.set(key, times)
    if (this.seen.size > SWEEP_AT) this.sweep(since)
    return allowed
  }

  private sweep(since: number): void {
    for (const [key, times] of this.seen) {
      if (times.every((at) => at <= since)) this.seen.delete(key)
    }
  }
}
