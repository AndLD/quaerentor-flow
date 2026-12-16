import type { DataRequests } from '../../application/data-requests.js'
import { type FeedReader, FeedUnread } from '../../application/feed-reader.js'
import { DataRequestFailed, DataRequestRefused } from '../../application/guarded-fetcher.js'

const ACCEPT = 'application/rss+xml, application/atom+xml, application/xml, text/xml'

/**
 * The feeds of the bots read through the guarded requests (11.10), as any address a user gives or a run finds: HTTPS only, no private address,
 * 10 seconds and a feed's limit of 10 MB (product: the library of sources).
 */
export class GuardedFeedReader implements FeedReader {
  constructor(private readonly requests: Pick<DataRequests, 'fetch'>) {}

  async read(address: string): Promise<string> {
    try {
      return (await this.requests.fetch({ method: 'GET', url: address, headers: { accept: ACCEPT }, feed: true })).body
    } catch (error) {
      if (error instanceof DataRequestFailed) throw new FeedUnread(error.reason, { cause: error })
      if (error instanceof DataRequestRefused) {
        throw new FeedUnread(`a guard refused the request: ${error.refusal}`, { cause: error })
      }
      throw error
    }
  }
}
