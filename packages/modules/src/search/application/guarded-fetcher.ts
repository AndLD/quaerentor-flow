import type { DataRequestRefusal } from '../domain/data-request.js'

/** One step of a data request: an HTTPS address and what to send it; a redirect is the next step, which `DataRequests` checks again. */
export interface DataRequestStep {
  readonly method: 'GET' | 'POST'
  readonly url: URL
  readonly headers: Readonly<Record<string, string>>
  /** The JSON body of a POST. */
  readonly body?: string
  /** When the whole request must have ended. */
  readonly signal: AbortSignal
  /** The most bytes of the answer read; a data request's limit when not given. */
  readonly maxAnswerBytes?: number
}

/** What a step answered: its status, the address it redirects to, and its body, read only when it is not a redirect. */
export interface DataRequestAnswer {
  readonly status: number
  readonly location?: string
  readonly contentType: string
  readonly body: string
  /** The wait that the site named (`Retry-After`), in milliseconds, when it named one. */
  readonly retryAfterMs?: number
}

/** A data request that a guard stopped: the item is left out and the admins are told. */
export class DataRequestRefused extends Error {
  constructor(
    readonly refusal: DataRequestRefusal,
    readonly host: string
  ) {
    super(`the data request to ${host} was refused: ${refusal}`)
    this.name = 'DataRequestRefused'
  }
}

/** A data request that gave no usable answer: a lost connection, a status that is not 2xx, an answer that cannot be read. */
export class DataRequestFailed extends Error {
  constructor(
    readonly reason: string,
    /** The status of an answer that is not 2xx. */
    readonly status?: number,
    /** The wait that the site named (`Retry-After`), in milliseconds, when it named one. */
    readonly retryAfterMs?: number
  ) {
    super(`the data request failed: ${reason}`)
    this.name = 'DataRequestFailed'
  }
}

/**
 * The port of the users' data requests (record 0002): one step, sent only to an address that passes the guard of addresses after its name is
 * resolved (the address checked is the one connected to, so an answer of the DNS that changes cannot pass), within the signal's time, its
 * answer read up to the limit. Throws `DataRequestRefused` when a guard stops it and `DataRequestFailed` when there is no answer.
 */
export interface GuardedFetcher {
  send(step: DataRequestStep): Promise<DataRequestAnswer>
}

/** The global block list of domains that the admins keep (13.10). */
export interface BlockedDomains {
  /** Whether any of `domains` (a host and the domains above it) is blocked. */
  anyBlocked(domains: readonly string[]): Promise<boolean>
}

/** Reads a value from a page: the text of the first element that a selector matches, or nothing. */
export interface PageReader {
  textAt(html: string, selector: string): string | undefined
}
