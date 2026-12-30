import { DataRequests } from '../../../src/search/application/data-requests.js'
import { HtmlPageReader } from '../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from '../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { operatorStubOf } from '../../../src/search/infrastructure/data-requests/operator-stub.js'
import { DataRequestFailed } from '../../../src/search/application/guarded-fetcher.js'
import type { FeedReader } from '../../../src/search/application/feed-reader.js'
import { FeedUnread } from '../../../src/search/application/feed-reader.js'
import { OutsideDoor, UNOBSERVED } from '../../../src/search/application/outside-door.js'
import { BuiltInTransport, OnlyTransport } from '../../../src/search/infrastructure/outside/built-in-transport.js'
import { InMemoryTurns } from '../../../src/queue/index.js'
import { NO_LIMIT, type SourceLimit } from '../../../src/search/domain/outside-limit.js'

const SILENT = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/**
 * A door whose transport reads the address with `reader` (a stub's, over plain HTTP), where no limit holds the requests back unless `limit` is given. The
 * searches of Tavily (POST) go to the stub at `tavilyUrl` by the guarded request, which lets the operator's own stub past its guards.
 */
export function doorOf(reader: FeedReader, limit: SourceLimit = NO_LIMIT, tavilyUrl?: string): OutsideDoor {
  const tavily = new DataRequests(
    new HttpsGuardedFetcher(),
    { anyBlocked: () => Promise.resolve(false) },
    new HtmlPageReader(),
    SILENT,
    { record: () => Promise.resolve() },
    operatorStubOf(tavilyUrl)
  )
  return new OutsideDoor({
    limits: { limitOf: () => Promise.resolve(limit) },
    turns: new InMemoryTurns(),
    choice: new OnlyTransport(
      new BuiltInTransport({
        fetch: async (spec) => {
          if (spec.method === 'POST') return tavily.fetch(spec)
          const { url } = spec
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
