/**
 * @jest-environment node
 */
import type { Bot, Run } from '@quaerentor/contracts'
import { hasKeyOf, readBot, readBots, readBotSetup } from '../../src/lib/bots/read-bots'

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: 'abc' }) })
}))

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'
const bot = { id: BOT_ID, name: 'News' } as unknown as Bot
const run = { id: '00000000-0000-4000-8000-0000000000c1', botId: BOT_ID, state: 'published' } as unknown as Run

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let asked: Request[]
let routes: Record<string, () => Response>

beforeEach(() => {
  asked = []
  routes = {}
  globalThis.fetch = ((input: Request) => {
    asked.push(input)
    return Promise.resolve((routes[`${input.method} ${new URL(input.url).pathname}`] ?? (() => answer(500, {})))())
  }) as typeof fetch
})

describe("the visitor's bots, asked of the API on the server", () => {
  it("lists them with the visitor's cookie", async () => {
    routes['GET /api/bots'] = () => answer(200, { bots: [bot] })

    expect(await readBots()).toEqual([bot])
    expect(asked[0]?.headers.get('cookie')).toBe('session=abc')
    expect(asked[0]?.cache).toBe('no-store')
  })

  it('throws when the API does not give the list', async () => {
    routes['GET /api/bots'] = () => answer(503, {})

    await expect(readBots()).rejects.toThrow('503')
  })

  it('gives a bot with its newest run, or none when it has had none', async () => {
    routes[`GET /api/bots/${BOT_ID}`] = () => answer(200, bot)
    routes[`GET /api/bots/${BOT_ID}/runs`] = () => answer(200, { runs: [run] })
    expect(await readBot(BOT_ID)).toEqual({ bot, lastRun: run })

    routes[`GET /api/bots/${BOT_ID}/runs`] = () => answer(200, { runs: [] })
    expect(await readBot(BOT_ID)).toEqual({ bot, lastRun: null })
  })

  it('gives nothing for a bot the visitor has not, and throws when the API fails', async () => {
    routes[`GET /api/bots/${BOT_ID}`] = () => answer(404, { code: 'not_found', message: 'No such bot' })
    routes[`GET /api/bots/${BOT_ID}/runs`] = () => answer(404, { code: 'not_found', message: 'No such bot' })
    expect(await readBot(BOT_ID)).toBeNull()

    routes[`GET /api/bots/${BOT_ID}`] = () => answer(503, {})
    await expect(readBot(BOT_ID)).rejects.toThrow('503')

    routes[`GET /api/bots/${BOT_ID}`] = () => answer(200, bot)
    routes[`GET /api/bots/${BOT_ID}/runs`] = () => answer(502, {})
    await expect(readBot(BOT_ID)).rejects.toThrow('502')
  })
})

describe('what an editor of a bot needs of the API', () => {
  it('is the bot, nothing for a bot the visitor has not, and an error when the API fails', async () => {
    routes[`GET /api/bots/${BOT_ID}`] = () => answer(200, bot)
    expect(await readBotSetup(BOT_ID)).toEqual(bot)

    routes[`GET /api/bots/${BOT_ID}`] = () => answer(404, { code: 'not_found', message: 'No such bot' })
    expect(await readBotSetup(BOT_ID)).toBeNull()

    routes[`GET /api/bots/${BOT_ID}`] = () => answer(503, {})
    await expect(readBotSetup(BOT_ID)).rejects.toThrow('503')
  })

  it('is whether the visitor has a key of a provider', async () => {
    const keys = [{ provider: 'tavily', hint: '…abcd', updatedAt: '2026-12-12T10:00:00.000Z' }]
    routes['GET /api/account/keys'] = () => answer(200, { keys })
    expect(await hasKeyOf('tavily')).toBe(true)
    expect(await hasKeyOf('gemini')).toBe(false)

    routes['GET /api/account/keys'] = () => answer(503, {})
    await expect(hasKeyOf('tavily')).rejects.toThrow('503')
  })
})
