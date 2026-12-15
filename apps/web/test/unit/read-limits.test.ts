/**
 * @jest-environment node
 */
import type { Usage } from '@quaerentor/contracts'
import { readLimits } from '../../src/lib/limits/read-limits'

let mockCookies: Record<string, string> = {}

jest.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({ get: (name: string) => (name in mockCookies ? { value: mockCookies[name] } : undefined) })
}))

const usage: Usage = {
  plan: 'free',
  limits: { bots: 1, topicsPerBot: 2, runsPer24Hours: 2, fixedItemsPerBot: 0, retentionDays: 14 },
  botsUsed: 0,
  runsUsed: 0,
  runsLeft: 2
}

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let asked: Request[]
let reply: Response

beforeEach(() => {
  mockCookies = { session: 'abc', theme: 'dark' }
  asked = []
  reply = answer(200, usage)
  globalThis.fetch = ((input: Request) => {
    asked.push(input)
    return Promise.resolve(reply)
  }) as typeof fetch
})

describe("the visitor's limits, asked of the API on the server", () => {
  it("asks with the visitor's cookie and no cache, and gives the usage", async () => {
    expect(await readLimits()).toEqual(usage)

    expect(asked[0]?.url).toBe('http://localhost:3001/api/account/limits')
    expect(asked[0]?.headers.get('cookie')).toBe('session=abc')
    expect(asked[0]?.cache).toBe('no-store')
  })

  it('throws when the API does not give them, whether or not there is a cookie', async () => {
    reply = answer(401, { code: 'unauthenticated', message: 'Not signed in' })
    mockCookies = {}

    await expect(readLimits()).rejects.toThrow('401')
    expect(asked[0]?.headers.get('cookie')).toBe('session=')
  })
})
