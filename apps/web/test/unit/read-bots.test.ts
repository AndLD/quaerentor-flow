/**
 * @jest-environment node
 */
import type { Bot, Run } from '@quaerentor/contracts'
import {
  hasKeyOf,
  readBot,
  readBotOrUnreadable,
  readBots,
  readBotSetup,
  readRequestSecrets
} from '../../src/lib/bots/read-bots'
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
    expect(await readBot(BOT_ID)).toEqual({ bot, lastRun: run, runs: [run] })

    routes[`GET /api/bots/${BOT_ID}/runs`] = () => answer(200, { runs: [] })
    expect(await readBot(BOT_ID)).toEqual({ bot, lastRun: null, runs: [] })
  })

  it('tells a bot whose stored settings the service cannot read from one that is not there, and sends an editor to its page (I-179)', async () => {
    const unreadable = { code: 'bot_unreadable', message: 'The stored settings of this bot cannot be read' }
    routes[`GET /api/bots/${BOT_ID}`] = () => answer(409, unreadable)
    routes[`GET /api/bots/${BOT_ID}/runs`] = () => answer(200, { runs: [] })

    expect(await readBotOrUnreadable(BOT_ID)).toBe(UNREADABLE_BOT)
    await expect(readBot(BOT_ID)).rejects.toThrow(`REDIRECT /uk/app/bots/${BOT_ID}`)
    await expect(readBotSetup(BOT_ID)).rejects.toThrow(`REDIRECT /uk/app/bots/${BOT_ID}`)

    // Any other conflict is not this: it is an error of the page
    routes[`GET /api/bots/${BOT_ID}`] = () => answer(409, { code: 'version_conflict', message: 'x' })
    await expect(readBotOrUnreadable(BOT_ID)).rejects.toThrow('409')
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

  it('lists the saved secret headers of a bot', async () => {
    const secrets = [{ name: 'a/main/x-key', hint: '…abcd', updatedAt: '2026-12-12T10:00:00.000Z' }]
    routes['GET /api/bots/b1/request-secrets'] = () => answer(200, { secrets })
    expect(await readRequestSecrets('b1')).toEqual(secrets)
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

describe('a visitor the cabinet does not let in, asking for what is under it', () => {
  const refused = (): Response => answer(401, { code: 'unauthenticated', message: 'Not signed in' })

  it('is sent to the sign-in by every read, with no error of the API', async () => {
    routes['GET /api/bots'] = refused
    routes[`GET /api/bots/${BOT_ID}`] = refused
    routes[`GET /api/bots/${BOT_ID}/runs`] = refused
    routes['GET /api/account/keys'] = refused
    routes['GET /api/account'] = refused

    await expect(readBots()).rejects.toThrow('REDIRECT /uk/sign-in')
    await expect(readBotSetup(BOT_ID)).rejects.toThrow('REDIRECT /uk/sign-in')
    await expect(readBot(BOT_ID)).rejects.toThrow('REDIRECT /uk/sign-in')
    await expect(hasKeyOf('tavily')).rejects.toThrow('REDIRECT /uk/sign-in')
  })

  it('is sent to the waiting page when on the waiting list, and gets the error when the API says 403 of an active account', async () => {
    routes['GET /api/bots'] = () => answer(403, { code: 'forbidden', message: 'Waiting' })
    routes['GET /api/account'] = () => answer(200, { access: 'waiting', eraseAt: null })
    await expect(readBots()).rejects.toThrow('REDIRECT /uk/waiting')

    routes['GET /api/account'] = () => answer(200, { access: 'active', eraseAt: null })
    await expect(readBots()).rejects.toThrow('403 to the question of the bots')
  })
})
