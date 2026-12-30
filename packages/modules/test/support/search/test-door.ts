import { DataRequestFailed } from '../../../src/search/application/guarded-fetcher.js'
import type { FeedReader } from '../../../src/search/application/feed-reader.js'
import { FeedUnread } from '../../../src/search/application/feed-reader.js'
import { OutsideDoor, UNOBSERVED } from '../../../src/search/application/outside-door.js'
import { BuiltInTransport, OnlyTransport } from '../../../src/search/infrastructure/outside/built-in-transport.js'
import { InMemoryTurns } from '../../../src/queue/index.js'
import { NO_LIMIT, type SourceLimit } from '../../../src/search/domain/outside-limit.js'

/** A door whose transport reads the address with `reader` (a stub's, over plain HTTP), where no limit holds the requests back unless `limit` is given. */
export function doorOf(reader: FeedReader, limit: SourceLimit = NO_LIMIT): OutsideDoor {
  return new OutsideDoor({
    limits: { limitOf: () => Promise.resolve(limit) },
    turns: new InMemoryTurns(),
    choice: new OnlyTransport(
      new BuiltInTransport({
        fetch: async ({ url }) => {
          try {
            return { status: 200, contentType: 'application/rss+xml', body: await reader.read(url) }
          } catch (error) {
            if (error instanceof FeedUnread) throw new DataRequestFailed(error.reason)
            throw error
          }
        }
      })
    ),
    observer: UNOBSERVED
  })
}
