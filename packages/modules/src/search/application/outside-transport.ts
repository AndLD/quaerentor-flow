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
  /** The name of the server that fetches, for the counts of the admins' page (28.10): `main` for the main server. */
  readonly server?: string
  /** A request is bound to this transport: it was granted a turn here, and is not finished until `end`. A request that was never sent calls `end` too. */
  begin?(): void
  end?(): void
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

/** Why a server could not take a request: no connection, a secret it does not accept, a server that is none, a certificate that is not the pinned one, an address that is the machine's or the main server's own, or it is full. */
export const UNAVAILABLE = {
  Connection: 'connection',
  Secret: 'secret',
  NotFetcher: 'not-fetcher',
  Certificate: 'certificate',
  Address: 'address',
  Full: 'full'
} as const
export type UnavailableKind = (typeof UNAVAILABLE)[keyof typeof UNAVAILABLE]

/**
 * The transport could not take the request, and it was never sent: a fetching server that does not answer, one that does not know the secret, or one that
 * is full. The door asks for another turn, at another server where there is one. A request that was sent once never ends so: it failed, and is finished by the server that sent it.
 */
export class TransportUnavailable extends Error {
  constructor(
    readonly address: string,
    readonly reason: string,
    /** The server is full and not down: it is asked again soon. */
    readonly busy = false,
    /** Why, where it is known: the check of an admin's page tells them apart (28.10). */
    readonly kind: UnavailableKind = UNAVAILABLE.Connection
  ) {
    super(`the transport at ${address} is not available: ${reason}`)
    this.name = 'TransportUnavailable'
  }
}
