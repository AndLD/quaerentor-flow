import type { Logger } from '@quaerentor/kernel'
import { DataRequests } from '../../../src/search/index.js'
import type { DataRequestAnswer, GuardedFetcher } from '../../../src/search/application/guarded-fetcher.js'

const SILENT: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

/** Pages at their HTTPS addresses behind the guarded requests (11.10): a text is an answer of 200, a number that status, all else 404. */
export class FakeWeb implements GuardedFetcher {
  readonly asked: string[] = []
  readonly accepted: (string | undefined)[] = []
  readonly requests = new DataRequests(
    this,
    { anyBlocked: () => Promise.resolve(false) },
    { textAt: () => undefined },
    SILENT,
    { record: () => Promise.resolve() }
  )

  constructor(readonly pages: Map<string, string | number> = new Map()) {}

  send({
    url,
    headers
  }: {
    readonly url: URL
    readonly headers: Readonly<Record<string, string>>
  }): Promise<DataRequestAnswer> {
    this.asked.push(url.href)
    this.accepted.push(headers['accept'])
    const page = this.pages.get(url.href) ?? 404
    return Promise.resolve({
      status: typeof page === 'number' ? page : 200,
      contentType: 'text/html',
      body: typeof page === 'number' ? '' : page
    })
  }
}

/** An RSS feed with an item of each title, published at `at`, each a link to the site. */
export const rssOf = (site: string, titles: readonly string[], at = new Date('2026-12-02T09:00:00Z')): string =>
  `<?xml version="1.0"?><rss version="2.0"><channel><title>${site}</title>${titles
    .map(
      (title, index) =>
        `<item><title>${title}</title><link>https://${site}/news/${String(index + 1)}</link><pubDate>${at.toUTCString()}</pubDate></item>`
    )
    .join('')}</channel></rss>`
