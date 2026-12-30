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

/** Which transports may fetch a source, in the order of choice, by the rules of this moment: the door asks it each time that a turn is asked. */
export interface TransportChoice {
  candidatesOf(source: string): readonly OutsideTransport[]
}
