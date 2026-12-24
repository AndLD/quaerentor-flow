/**
 * @jest-environment node
 */
import { readBot, readBotRuns, readBotSources } from '../../src/lib/admin/read-admin'
import { UNREADABLE_BOT } from '../../src/lib/bots/unreadable'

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
const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let routes: Record<string, () => Response>

beforeEach(() => {
  routes = {}
  globalThis.fetch = ((input: Request) =>
    Promise.resolve(
      (routes[`${input.method} ${new URL(input.url).pathname}`] ?? (() => answer(500, {})))()
    )) as typeof fetch
})

describe("a bot of any user, asked of the API on the server (the admin's pages)", () => {
  it('is nothing for a bot that is not there, in its detail, its runs and its sources', async () => {
    for (const path of ['', '/runs', '/sources']) {
      routes[`GET /api/admin/bots/${BOT_ID}${path}`] = () => answer(404, { code: 'not_found', message: 'No such bot' })
    }

    expect(await readBot(BOT_ID)).toBeNull()
    expect(await readBotRuns(BOT_ID)).toBeNull()
    expect(await readBotSources(BOT_ID)).toBeNull()
  })

  it('says that the settings of a bot cannot be read, and throws for any other conflict (I-179)', async () => {
    routes[`GET /api/admin/bots/${BOT_ID}`] = () => answer(409, { code: 'bot_unreadable', message: 'x' })
    expect(await readBot(BOT_ID)).toBe(UNREADABLE_BOT)

    routes[`GET /api/admin/bots/${BOT_ID}`] = () => answer(409, { code: 'version_conflict', message: 'x' })
    await expect(readBot(BOT_ID)).rejects.toThrow('409')
  })
})
