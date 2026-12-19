import type { DataRequests } from '../../search/index.js'
import type { FeedProbe } from '../application/feed-probe.js'

/** What the start of an RSS, Atom or RDF feed looks like. */
const FEED_START = /<(rss|feed|rdf:RDF)[\s>]/i

/**
 * The adapter of `FeedProbe` on the users' guarded requests (11.10): a feed a user added is an address of theirs, so it is read under the same
 * guards (HTTPS, no private address, 10 s, a feed's 10 MB); it answers when it gives a feed.
 */
export class GuardedFeedProbe implements FeedProbe {
  constructor(private readonly requests: Pick<DataRequests, 'fetch'>) {}

  async answers(address: string): Promise<boolean> {
    try {
      const { body } = await this.requests.fetch({ method: 'GET', url: address, headers: {}, feed: true })
      return FEED_START.test(body)
    } catch {
      return false
    }
  }
}
