/**
 * How many things may go at once, the rest waiting in the order they came: the bound on the feeds' bodies that a process reads at the same time (28.3). A feed's
 * answer is held whole, up to 10 MB, while it is read and its text made; many runs that read many feeds at once would hold them all together, and the runner
 * has 512 MB. Nothing waits while fewer than `size` are in.
 */
export class ReadGate {
  private inside = 0
  private readonly waiting: (() => void)[] = []

  constructor(private readonly size: number) {}

  /** The most that were in at once so far, for a test or a log to read. */
  peak = 0

  /** Waits for a place, and gives the way to leave it, which must be called once. */
  async enter(): Promise<() => void> {
    if (this.inside >= this.size) {
      await new Promise<void>((resolve) => this.waiting.push(resolve))
    } else {
      this.inside += 1
    }
    this.peak = Math.max(this.peak, this.inside)
    let left = false
    return () => {
      if (left) return
      left = true
      const next = this.waiting.shift()
      // The place goes to the next in line at once, so that `inside` never dips under the readers that wait
      if (next === undefined) this.inside -= 1
      else next()
    }
  }

  get readers(): number {
    return this.inside
  }

  get waits(): number {
    return this.waiting.length
  }
}
