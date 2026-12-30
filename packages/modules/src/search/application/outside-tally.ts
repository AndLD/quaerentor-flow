import { PATIENCE_MS } from '../domain/outside-tries.js'

/**
 * What one run's reading of one source has cost so far, kept by the door's requests and read by the run's sources (28.2): how long it waited after
 * refusals and failures (never for a turn, which ends nothing), how many times a site refused it and how many tries were made again, and how many
 * of its searches were left out. A source ends for the run when the waits reach ten minutes in all.
 */
export class OutsideTally {
  private spentMs = 0
  private refusedTimes = 0
  private again = 0
  private beyondPatience = false
  private leftOutSearches = 0

  constructor(
    /** The source as the door names it (`google-news`, or the host that is asked). */
    readonly source: string,
    private readonly patienceMs: number = PATIENCE_MS,
    private readonly onLeftOut: () => void = () => undefined,
    /** A tally that adds up the tallies of several sources of a run (the hosts of its feeds): what this one counts, that one counts too, and it ends nothing for it (28.3). */
    private readonly parent?: OutsideTally
  ) {}

  /** The time spent so far waiting after refusals and failures. */
  get waitedMs(): number {
    return this.spentMs
  }

  /** How many times a site refused a request of the run (a 429, or a 503 that named a wait, or a page that stands for one). */
  get refused(): number {
    return this.refusedTimes
  }

  /** How many tries were made again after a first one failed. */
  get triedAgain(): number {
    return this.again
  }

  /** How many searches of the source the run left out after all their tries. */
  get leftOut(): number {
    return this.leftOutSearches
  }

  /** The run leaves out a search of the source: it failed after all its tries. */
  leavesOut(): void {
    this.leftOutSearches += 1
    this.onLeftOut()
  }

  /** Whether the run has waited as long as it may, or was refused a wait that would have gone past it. */
  get exhausted(): boolean {
    return this.beyondPatience || this.spentMs >= this.patienceMs
  }

  /** Whether the run may wait `ms` more; when it may not, the source has ended for it. */
  mayWait(ms: number): boolean {
    if (this.spentMs + ms <= this.patienceMs) return true
    this.beyondPatience = true
    return false
  }

  /** A site refused a try. */
  refusal(): void {
    this.refusedTimes += 1
    this.parent?.refusal()
  }

  /** A wait is begun after a try failed, and the try that follows is a try made again. */
  waits(ms: number): void {
    this.spentMs += ms
    this.again += 1
    this.parent?.waits(ms)
  }
}
