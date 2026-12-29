import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { AddressLimit } from '@quaerentor/modules/http'
import { createApp } from '../../src/create-app.js'
import { createTestDatabase } from '../integration/support/test-database.js'
import { testServices } from '../support/services.js'

// The end-to-end spec of the limit of an address on the open routes of the bots library (I-198): the API as it runs, with the limit's numbers made
// small and a clock that the test moves. Needs Docker.

const PAGES = 4
const REQUESTS = 9
const MINUTE_MS = 60_000
const BOT = '00000000-0000-4000-8000-0000000000b1'

describe('the limit of an address on the bots library through the API', () => {
  let now = new Date('2026-12-25T10:00:00Z')
  const clock: Clock = { now: () => now }
  let app: INestApplication
  let url: string
  let drop: () => Promise<void>

  const search = (address?: string): Promise<Response> =>
    fetch(`${url}/api/bots-library/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(address === undefined ? {} : { 'x-forwarded-for': address }) },
      body: '{}'
    })
  const get = (path: string, address: string): Promise<Response> =>
    fetch(`${url}/api${path}`, { headers: { 'x-forwarded-for': address } })

  beforeAll(async () => {
    const test = await createTestDatabase('api_library_address_limit')
    drop = test.drop
    app = await createApp(
      { logger: false },
      testServices({
        database: test.database,
        clock,
        addressLimit: new AddressLimit(clock, { pagesPerMinute: PAGES, requestsPerMinute: REQUESTS })
      })
    )
    await app.listen(0)
    url = await app.getUrl()
  })

  afterAll(async () => {
    await app.close()
    await drop()
  })

  it('answers 429 with Retry-After past the count of pages, spares what it refuses, and lets the next minute in', async () => {
    const address = '203.0.113.10'
    for (let opened = 0; opened < PAGES; opened++) expect((await search(address)).status).toBe(200)

    const refused = await search(address)
    expect(refused.status).toBe(429)
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(apiErrorSchema.parse(await refused.json()).code).toBe('too_many_attempts')
    // The page of a bot is a page too
    expect((await get(`/bots-library/bots/${BOT}`, address)).status).toBe(429)
    // Another address is not touched by it, and the landing page's own route is no part of the limit
    expect((await search('203.0.113.11')).status).toBe(200)
    expect((await get('/bots-library/landing/uk', address)).status).toBe(200)

    now = new Date(now.getTime() + MINUTE_MS)
    expect((await search(address)).status).toBe(200)
  })

  it('counts the requests of any kind, the runs of a bot and its pictures among them, beside the pages', async () => {
    const address = '203.0.113.20'
    for (let asked = 0; asked < REQUESTS; asked++) {
      const answer = await get(`/bots-library/bots/${BOT}/runs`, address)
      expect(answer.status).toBe(404)
    }

    const runs = await get(`/bots-library/bots/${BOT}/runs`, address)
    expect(runs.status).toBe(429)
    expect(runs.headers.get('retry-after')).toBeTruthy()
    expect((await get(`/files/bot-images/${BOT}.jpg`, address)).status).toBe(429)
    // The pages are requests too, so a page is refused with it
    expect((await search(address)).status).toBe(429)
  })

  it('takes the address the proxy wrote, and never one that the visitor put before it', async () => {
    const address = '203.0.113.30'
    for (let opened = 0; opened < PAGES; opened++) {
      // Whatever a visitor writes first, the last entry is what the edge saw
      expect((await search(`198.51.100.${String(opened + 1)}, ${address}`)).status).toBe(200)
    }
    expect((await search(`198.51.100.99, ${address}`)).status).toBe(429)
    expect((await search(address)).status).toBe(429)
  })
})
