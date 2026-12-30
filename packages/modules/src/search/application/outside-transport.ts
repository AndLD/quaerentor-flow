import type { DataRequestSpec } from './data-requests.js'
import type { DataRequestAnswer } from './guarded-fetcher.js'

/**
 * The transport behind the door (record 0015): it fetches one request, under the guards, where it is: in this process, built in, or at a
 * fetching server (28.4). It has no queue and no limit; both are the door's. Throws `DataRequestRefused` and `DataRequestFailed` as the guarded
 * request does.
 */
export interface OutsideTransport {
  /** The public address that the requests of this transport go out by: the limits are counted for each. */
  readonly address: string
  fetch(spec: DataRequestSpec): Promise<DataRequestAnswer>
}

/** What the choice needs to know of a request beyond its source. */
export interface ChoiceScope {
  /** The request must be read by the main server: it carries a user's key, or something that may hold one. */
  readonly mainOnly: boolean
}

/**
 * Which transports may fetch a source, in the order of choice, by the rules of this moment: the door asks it each time that a turn is asked.
 * A choice that reads its rules from outside the process makes them ready in `refresh`, which the door awaits before each ask; `candidatesOf` itself never waits.
 */
export interface TransportChoice {
  refresh?(): Promise<void>
  /** Makes the next ask read the rules again: the page of the admins calls it after a save in its own process. */
  forget?(): void
  candidatesOf(source: string, scope?: ChoiceScope): readonly OutsideTransport[]
  /** Whether a server that may read the source is out for a moment (it did not answer, or is full): a request waits for it, and has no turn only when none may read it. */
  outForNow?(source: string, scope?: ChoiceScope): boolean
}

/**
 * The transport could not take the request, and it was never sent: a fetching server that does not answer, one that does not know the secret, or one that
 * is full. The door asks for another turn, at another server where there is one. A request that was sent once never ends so: it failed, and is finished by the server that sent it.
 */
export class TransportUnavailable extends Error {
  constructor(
    readonly address: string,
    readonly reason: string,
    /** The server is full and not down: it is asked again soon. */
    readonly busy = false
  ) {
    super(`the transport at ${address} is not available: ${reason}`)
    this.name = 'TransportUnavailable'
  }
}
