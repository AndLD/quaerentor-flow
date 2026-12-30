// The memory and the time of many searches that read many feeds at once, with the bound on the bodies read at once and without it (28.3). Not run by CI: it
// reads a local server with feeds of the sizes below and writes a table of what it measured to the file named by FEEDS_MEMORY_REPORT.
// `FEEDS_MEMORY_REPORT=/path/to/table.txt npm run test:manual -w packages/modules -- feeds-memory`
import { writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createTimeWindow } from '@quaerentor/kernel'
import { OutsideDoor, UNOBSERVED } from '../../src/search/application/outside-door.js'
import { OutsideRequests } from '../../src/search/application/outside-requests.js'
import { DataRequestFailed } from '../../src/search/application/guarded-fetcher.js'
import { NO_LIMIT } from '../../src/search/domain/outside-limit.js'
import { HttpsGuardedFetcher } from '../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { BuiltInTransport, OnlyTransport } from '../../src/search/infrastructure/outside/built-in-transport.js'
import { GuardedFeedReader } from '../../src/search/infrastructure/rss/guarded-feed-reader.js'
import { RssFeedsSearcher } from '../../src/search/infrastructure/rss/rss-feeds-searcher.js'
import { InMemoryTurns } from '../../src/queue/index.js'
import { DATA_REQUEST_LIMITS } from '../../src/search/domain/data-request.js'

const MB = 1024 * 1024
const REPORT = process.env['FEEDS_MEMORY_REPORT']
const day = createTimeWindow(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-05T00:00:00Z'))

/** A feed of about `bytes` bytes, each item with a title and a summary of a news item's length; one in twenty is in the window, as a feed of a few days holds the day's few among its older ones. */
function feedOf(bytes: number): Buffer {
  const head = '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>news</title>'
  const items: string[] = []
  let size = head.length
  for (let index = 0; size < bytes; index += 1) {
    const item = `<item><title>Новина номер ${String(index)} про енергетику та світло</title><link>https://news.example/n/${String(index)}</link><pubDate>${index % 20 === 0 ? 'Fri, 04 Dec 2026 09:00:00 GMT' : 'Mon, 01 Dec 2026 09:00:00 GMT'}</pubDate><description>${'Короткий опис новини з кількох речень. '.repeat(6)}</description></item>`
    items.push(item)
    size += Buffer.byteLength(item)
  }
  return Buffer.from(`${head}${items.join('')}</channel></rss>`)
}

const SIZES = { typical: 100 * 1024, large: 3 * MB, worst: DATA_REQUEST_LIMITS.maxFeedBytes - 64 * 1024 }

describe('feeds read through the door, many searches at once', () => {
  let server: Server
  let port = 0
  const bodies = new Map<string, Buffer>()
  const lines: string[] = []

  beforeAll(async () => {
    for (const [name, bytes] of Object.entries(SIZES)) bodies.set(name, feedOf(bytes))
    server = createServer((request, response) => {
      const body = bodies.get(request.url?.split('/')[1] ?? '') as Buffer
      response.writeHead(200, { 'content-type': 'application/rss+xml', 'content-length': body.length }).end(body)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })

  afterAll(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    if (REPORT !== undefined) writeFileSync(REPORT, `${lines.join('\n')}\n`)
  })

  /** One run of `jobs` searches, each reading `feeds` feeds of `size`; the bound is the door's. */
  async function measure(jobs: number, feeds: number, size: keyof typeof SIZES, bound: number): Promise<string> {
    const plain = new HttpsGuardedFetcher({ plainHttp: true, isForbidden: () => false })
    let inFlight = 0
    let mostInFlight = 0
    const door = new OutsideDoor({
      limits: { limitOf: () => Promise.resolve(NO_LIMIT) },
      turns: new InMemoryTurns(),
      choice: new OnlyTransport(
        new BuiltInTransport({
          fetch: async (spec) => {
            inFlight += 1
            mostInFlight = Math.max(mostInFlight, inFlight)
            try {
              const path = new URL(spec.url).pathname
              return await plain.send({
                method: 'GET',
                url: new URL(`http://127.0.0.1:${String(port)}${path}`),
                headers: spec.headers,
                signal: AbortSignal.timeout(60_000),
                maxAnswerBytes: DATA_REQUEST_LIMITS.maxFeedBytes
              })
            } catch (error) {
              throw error instanceof DataRequestFailed ? error : new DataRequestFailed(String(error))
            } finally {
              inFlight -= 1
            }
          }
        })
      ),
      observer: UNOBSERVED,
      feedsAtOnce: bound
    })
    const searchers = Array.from({ length: jobs }, (_, job) => {
      const requests = new OutsideRequests(door, { textAt: () => undefined }, { maxWaitMs: 60_000 })
      return new RssFeedsSearcher({
        feeds: Array.from({ length: feeds }, (_unused, index) => ({
          domain: `host${String(index)}.example`,
          url: `https://host${String(index)}.example/${size}/${String(job)}`
        })),
        reader: new GuardedFeedReader(requests),
        onFeedFailed: () => undefined
      })
    })
    global.gc?.()
    const before = process.memoryUsage()
    let peakRss = before.rss
    let peakHeap = before.heapUsed
    let peakExternal = before.external
    const sampler = setInterval(() => {
      const now = process.memoryUsage()
      peakRss = Math.max(peakRss, now.rss)
      peakHeap = Math.max(peakHeap, now.heapUsed)
      peakExternal = Math.max(peakExternal, now.external + now.arrayBuffers)
    }, 10)
    const started = Date.now()
    await Promise.all(searchers.map((searcher) => searcher.search('q', day, ['новина'])))
    const took = Date.now() - started
    clearInterval(sampler)
    const mb = (bytes: number): string => (bytes / MB).toFixed(0)
    return `${String(jobs)} searches x ${String(feeds)} feeds of ${size} (${mb(SIZES[size])} MB): bound ${bound >= 1000 ? 'none' : String(bound)}: ${String(took)} ms, at most ${String(mostInFlight)} read at once, peak rss +${mb(peakRss - before.rss)} MB, heap +${mb(peakHeap - before.heapUsed)} MB, buffers +${mb(peakExternal - before.external)} MB`
  }

  it('measures one search with nine feeds, and the runner’s 24 at once, each with and without the bound', async () => {
    lines.push(await measure(1, 9, 'typical', 1000))
    lines.push(await measure(1, 9, 'typical', 12))
    lines.push(await measure(24, 9, 'typical', 1000))
    lines.push(await measure(24, 9, 'typical', 12))
    lines.push(await measure(24, 4, 'large', 1000))
    lines.push(await measure(24, 4, 'large', 12))
    lines.push(await measure(24, 2, 'worst', 1000))
    lines.push(await measure(24, 2, 'worst', 12))
    lines.push(await measure(24, 4, 'worst', 12))
    expect(lines).toHaveLength(9)
  }, 600_000)
})
