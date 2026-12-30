import type { DataRequestSpec } from '../../application/data-requests.js'
import type { DataRequestAnswer } from '../../application/guarded-fetcher.js'
import type { OutsideTransport, TransportChoice } from '../../application/outside-transport.js'
import { MAIN_SERVER } from '../../domain/fetching-servers.js'
import { MAIN_ADDRESS } from '../../domain/outside-limit.js'

/** The transport that fetches in this process, by the guarded request of today: its guards are those of the users' data requests. */
export class BuiltInTransport implements OutsideTransport {
  readonly address = MAIN_ADDRESS
  readonly server = MAIN_SERVER

  constructor(private readonly requests: { fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> }) {}

  fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    return this.requests.fetch(spec)
  }
}

/** The choice while there is one transport: it fetches every source. */
export class OnlyTransport implements TransportChoice {
  constructor(private readonly transport: OutsideTransport) {}

  candidatesOf(): readonly OutsideTransport[] {
    return [this.transport]
  }
}
