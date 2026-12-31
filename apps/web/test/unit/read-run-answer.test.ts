/**
 * @jest-environment node
 */
import { readBotRun } from '../../src/lib/admin/read-admin'
import { readRun } from '../../src/lib/bots/read-runs'

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: 'abc' }) })
}))
jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('uk') }))
jest.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const RUN_ID = '00000000-0000-4000-8000-000000000001'
const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** What an API from before the lists of problems were widened sends for a run: no list of them, and no breakdown lists. */
const OLD = { run: { id: RUN_ID }, topics: [{ topicId: 't', name: 'T' }], kept: [], posts: [{ destinationId: 'd' }] }

let routes: Record<string, () => Response>

beforeEach(() => {
  routes = {}
  globalThis.fetch = ((input: Request) =>
    Promise.resolve(
      (routes[`${input.method} ${new URL(input.url).pathname}`] ?? (() => answer(500, {})))()
    )) as typeof fetch
})

describe('a run asked of an API that does not send every list (I-248)', () => {
  it.each([
    ['the cabinet', `GET /api/bots/${BOT_ID}/runs/${RUN_ID}`, () => readRun(BOT_ID, RUN_ID)],
    ['the admin area', `GET /api/admin/bots/${BOT_ID}/runs/${RUN_ID}`, () => readBotRun(BOT_ID, RUN_ID)]
  ])('is read with them empty in %s', async (_area, route, read) => {
    routes[route] = () => answer(200, OLD)

    const detail = await read()

    expect(detail?.problems).toEqual({
      failedSources: [],
      searchesLeftOut: [],
      leftOutItems: [],
      footerFallbacks: [],
      channelsLeftOut: []
    })
    expect(detail?.topics[0]).toMatchObject({ byGroup: [], bySource: [] })
    expect(detail?.posts[0]).toMatchObject({ messages: [] })
  })

  it('is nothing for a run that is not there', async () => {
    routes[`GET /api/bots/${BOT_ID}/runs/${RUN_ID}`] = () => answer(404, { code: 'not_found', message: 'No run' })

    expect(await readRun(BOT_ID, RUN_ID)).toBeNull()
  })
})
