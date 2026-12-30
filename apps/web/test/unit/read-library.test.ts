/**
 * @jest-environment node
 */
import { readAutomaticSources, readBotsTakeSources, readBotSources, readLibrary } from '../../src/lib/bots/read-library'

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

describe('what a bot takes from the library, asked of the API on the server', () => {
  it('gives the sources of the bot, of its draft when asked, and nothing for a bot that is not there', async () => {
    routes[`GET /api/bots/${BOT_ID}/sources`] = () => answer(200, { sources: [] })
    routes[`GET /api/bots/${BOT_ID}/draft/sources`] = () => answer(200, { sources: [] })

    expect(await readBotSources(BOT_ID)).toEqual([])
    expect(await readBotSources(BOT_ID, true)).toEqual([])
    routes[`GET /api/bots/${BOT_ID}/sources`] = () => answer(404, { code: 'not_found', message: 'No such bot' })
    expect(await readBotSources(BOT_ID)).toBeNull()
  })

  it('gives the sources of the library', async () => {
    routes['GET /api/library'] = () => answer(200, { sources: [] })

    expect(await readLibrary()).toEqual([])
  })

  it('gives the sites that the service added by itself (I-202), and nothing for a bot that is not there', async () => {
    routes[`GET /api/bots/${BOT_ID}/sources/automatic`] = () => answer(200, { changes: [] })

    expect(await readAutomaticSources(BOT_ID)).toEqual({ changes: [] })
    routes[`GET /api/bots/${BOT_ID}/sources/automatic`] = () =>
      answer(404, { code: 'not_found', message: 'No such bot' })
    expect(await readAutomaticSources(BOT_ID)).toBeNull()
  })

  it('tells whether the service lets the bots take new sources by themselves (28.8)', async () => {
    routes['GET /api/outlet-settings'] = () => answer(200, { botsTakeSources: false })
    expect(await readBotsTakeSources()).toBe(false)
    routes['GET /api/outlet-settings'] = () => answer(200, { botsTakeSources: true })
    expect(await readBotsTakeSources()).toBe(true)
  })
})
