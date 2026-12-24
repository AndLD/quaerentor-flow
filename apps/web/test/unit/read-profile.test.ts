/**
 * @jest-environment node
 */
import { readBotProfile, readTagSuggestions } from '../../src/lib/bots/library/read-profile'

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

describe("a bot's public profile and the suggested tags, asked of the API on the server (task 25.2)", () => {
  it('is the profile of the visitor’s bot, and nothing for a bot that is not theirs', async () => {
    routes[`GET /api/bots/${BOT_ID}/profile`] = () => answer(200, { botId: BOT_ID })
    expect(await readBotProfile(BOT_ID)).toEqual({ botId: BOT_ID })

    routes[`GET /api/bots/${BOT_ID}/profile`] = () => answer(404, { code: 'not_found', message: 'No such bot' })
    expect(await readBotProfile(BOT_ID)).toBeNull()
  })

  it('throws for any other answer, for the error page', async () => {
    await expect(readBotProfile(BOT_ID)).rejects.toThrow('500')
    await expect(readTagSuggestions()).rejects.toThrow('500')
  })

  it('reads the tags that the public bots of others use', async () => {
    routes['GET /api/bots-library/tag-suggestions'] = () => answer(200, { tags: ['news', 'sport'] })

    expect(await readTagSuggestions()).toEqual(['news', 'sport'])
  })
})
