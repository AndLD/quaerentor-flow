import { wait } from '../../../http/index.js'

/** Keeps requests to one service at least a given time apart, whoever sends them: each takes the next free moment as it asks. */
export class RequestPacer {
  private next = 0

  constructor(
    private readonly sleep: (ms: number) => Promise<void> = wait,
    private readonly now: () => number = Date.now
  ) {}

  async turn(spacingMs: number): Promise<void> {
    const now = this.now()
    const at = Math.max(now, this.next)
    this.next = at + spacingMs
    if (at > now) await this.sleep(at - now)
  }
}
