import { sourceOfAddress } from '../domain/outside-limit.js'
import type { DataRequestSpec } from './data-requests.js'
import { type DataRequestAnswer, DataRequestFailed, type PageReader } from './guarded-fetcher.js'
import { OutsideDoor, OutsideNoTurn } from './outside-door.js'
import type { OutsideTally } from './outside-tally.js'

/** The token of the reads of the service's own and of the users' data requests, which go through the door, among the providers. */
export const OUTSIDE_REQUESTS = Symbol('OutsideRequests')

/** How long a request of a run, or of the library's own checks, may wait for its turn at a source: many may ask at once, and a request that comes late is not lost. */
export const OUTSIDE_TURN_WAIT_MS = 30 * 60 * 1000
/** How long a request that a person waits for (a test of a data request) may wait for its turn: it is told that the source is busy rather than kept. */
export const PERSON_TURN_WAIT_MS = 15 * 1000

export interface OutsideRequestsOptions {
  readonly maxWaitMs: number
  /** The most tries of each request, whatever its source allows. */
  readonly maxTries?: number
  /** What a run's reading costs in all: each host that is asked keeps a tally of its own (its ten minutes are its own) and adds it up here. */
  readonly total?: OutsideTally
}

/**
 * The guarded request of today, read through the door (28.3): the same `fetch` and the same answers and refusals, but each request waits its turn at the
 * source that its address is (Google News by name, any other by its host), is tried again by the one rule, and is counted. The guards, the ledger and the
 * keys that a request carries are those of `DataRequests`, which the door's built-in transport wraps.
 */
export class OutsideRequests {
  private readonly tallies = new Map<string, OutsideTally>()

  constructor(
    private readonly door: OutsideDoor,
    private readonly pages: PageReader,
    private readonly options: OutsideRequestsOptions
  ) {}

  async fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    // An address that cannot be read has no source to wait at: it fails as it does at the guarded request
    if (URL.parse(spec.url) === null) throw new DataRequestFailed('the address cannot be read')
    const source = sourceOfAddress(spec.url)
    try {
      return await this.door.send({
        source,
        maxWaitMs: this.options.maxWaitMs,
        spec,
        ...(this.options.maxTries !== undefined && { maxTries: this.options.maxTries }),
        ...(this.options.total !== undefined && { tally: this.tallyOf(source, this.options.total) })
      })
    } catch (error) {
      // A request that had no turn was never sent: to the caller it is a request that gave no usable answer
      if (error instanceof OutsideNoTurn) throw new DataRequestFailed(error.message)
      throw error
    }
  }

  /** The text of the first element of a page that `selector` matches, or nothing. */
  textAt(html: string, selector: string): string | undefined {
    return this.pages.textAt(html, selector)
  }

  private tallyOf(source: string, total: OutsideTally): OutsideTally {
    let tally = this.tallies.get(source)
    if (tally === undefined) {
      tally = this.door.tallyOf(source, { parent: total })
      this.tallies.set(source, tally)
    }
    return tally
  }
}
