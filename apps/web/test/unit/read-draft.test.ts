/**
 * @jest-environment node
 */
import type { BotDraft } from '@quaerentor/contracts'
import { readBotSources } from '../../src/lib/bots/read-library'
import { readBotDraft } from '../../src/lib/bots/read-draft'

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

let asked: string[]
let routes: Record<string, () => Response>

beforeEach(() => {
  asked = []
  routes = {}
  globalThis.fetch = ((input: Request) => {
    asked.push(`${input.method} ${new URL(input.url).pathname}`)
    return Promise.resolve((routes[asked.at(-1) ?? ''] ?? (() => answer(500, {})))())
  }) as typeof fetch
})

describe("a bot's draft, asked of the API on the server", () => {
  it('is read for the bot, and is nothing for a bot the visitor has not', async () => {
    const found = { draft: null } as unknown as BotDraft
    routes[`GET /api/bots/${BOT_ID}/draft`] = () => answer(200, found)

    expect(await readBotDraft(BOT_ID)).toEqual(found)

    routes[`GET /api/bots/${BOT_ID}/draft`] = () => answer(404, { code: 'not_found' })
    expect(await readBotDraft(BOT_ID)).toBeNull()
  })

  it('is nothing for a bot whose settings the service cannot read, and an error for any other conflict (I-179)', async () => {
    routes[`GET /api/bots/${BOT_ID}/draft`] = () => answer(409, { code: 'bot_unreadable', message: 'x' })
    expect(await readBotDraft(BOT_ID)).toBeNull()

    routes[`GET /api/bots/${BOT_ID}/draft`] = () => answer(409, { code: 'version_conflict', message: 'x' })
    await expect(readBotDraft(BOT_ID)).rejects.toThrow('409')
  })

  it("has the sources of the draft read from the draft's own route", async () => {
    routes[`GET /api/bots/${BOT_ID}/draft/sources`] = () => answer(200, { sources: [] })
    routes[`GET /api/bots/${BOT_ID}/sources`] = () => answer(200, { sources: [{ kind: 'feed' }] })

    expect(await readBotSources(BOT_ID, true)).toEqual([])
    expect(await readBotSources(BOT_ID)).toEqual([{ kind: 'feed' }])
    expect(asked).toEqual([`GET /api/bots/${BOT_ID}/draft/sources`, `GET /api/bots/${BOT_ID}/sources`])
  })
})
