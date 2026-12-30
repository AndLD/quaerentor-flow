import type { SecretPlace } from '@quaerentor/kernel'
import { mayLeaveTheMainServer } from '../../domain/fetching-servers.js'
import type { DataRequestSpec } from '../../application/data-requests.js'
import {
  type DataRequestAnswer,
  DataRequestFailed,
  type DataRequestStep,
  type GuardedFetcher
} from '../../application/guarded-fetcher.js'
import { type OutsideTransport, TransportUnavailable } from '../../application/outside-transport.js'

/** Where the secret of a fetching server is sealed: it opens only there. */
export const fetcherSecretPlace = (name: string): SecretPlace => ({
  table: 'outside_fetchers',
  rowId: name,
  field: 'secret'
})

/** The guarded request of the main server, over the steps that a given `GuardedFetcher` takes: the scheme, the block list and the redirects stay with it. */
export type RequestsOver = (steps: GuardedFetcher) => { fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> }

/** Counts the steps that were answered, to tell a request that was never sent from one that was. */
class AnsweredSteps implements GuardedFetcher {
  answered = 0

  constructor(private readonly inner: GuardedFetcher) {}

  async send(step: DataRequestStep): Promise<DataRequestAnswer> {
    const answer = await this.inner.send(step)
    this.answered += 1
    return answer
  }
}

/**
 * The transport that fetches at a fetching server (28.4): the main server's own guarded request, whose steps go to the server. It goes out by the
 * server's public address, which the limits count. A request that holds a user's key is never given to it. When the server could not take the first step the request
 * was never sent and `TransportUnavailable` passes, so the door asks another; when it stops answering after a step, the request was sent, and it fails, to be finished
 * by the server that sent it.
 */
export class RemoteTransport implements OutsideTransport {
  constructor(
    readonly address: string,
    private readonly steps: GuardedFetcher,
    private readonly requestsOver: RequestsOver
  ) {}

  async fetch(spec: DataRequestSpec): Promise<DataRequestAnswer> {
    if (!mayLeaveTheMainServer(spec)) throw new Error('a request that may hold a key was given to a fetching server')
    const answered = new AnsweredSteps(this.steps)
    try {
      return await this.requestsOver(answered).fetch(spec)
    } catch (error) {
      if (error instanceof TransportUnavailable && answered.answered > 0) {
        throw new DataRequestFailed('the fetching server stopped answering after a redirect')
      }
      throw error
    }
  }
}
