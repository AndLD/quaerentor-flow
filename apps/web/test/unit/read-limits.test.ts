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

jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('uk') }))

jest.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const usage: Usage = {
  plan: 'free',
  limits: {
    bots: 1,
    topicsPerBot: 2,
    runsPer24Hours: 2,
    fixedItemsPerBot: 0,
    retentionDays: 14,
    dataRequestTestsPerDay: 20,
    sentenceLength: 500,
    guestsPerBot: 1
  },
  botsUsed: 0,
  runsUsed: 0,
  runsLeft: 2
}

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarUrl: null,
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
}
const unauthenticated = { code: 'unauthenticated', message: 'Not signed in' }

let asked: Request[]
let reply: Response
let session: Response

beforeEach(() => {
  mockCookies = { session: 'abc', theme: 'dark' }
  asked = []
  reply = answer(200, usage)
  session = answer(200, account)
  globalThis.fetch = ((input: Request) => {
    asked.push(input)
    return Promise.resolve(new URL(input.url).pathname === '/api/account' ? session.clone() : reply.clone())
  }) as typeof fetch
})

describe("the visitor's limits, asked of the API on the server", () => {
  it("asks with the visitor's cookie and no cache, and gives the usage", async () => {
    expect(await readLimits()).toEqual(usage)

    expect(asked[0]?.url).toBe('http://localhost:3001/api/account/limits')
    expect(asked[0]?.headers.get('cookie')).toBe('session=abc')
    expect(asked[0]?.cache).toBe('no-store')
  })

  it('sends a visitor with no session to the sign-in, as the cabinet does, and throws nothing else', async () => {
    reply = answer(401, unauthenticated)
    mockCookies = {}

    await expect(readLimits()).rejects.toThrow('REDIRECT /uk/sign-in?next=%2Fapp')
    expect(asked[0]?.headers.get('cookie')).toBe('session=')
  })

  it('sends an account of the waiting list, and one being deleted, to their pages', async () => {
    reply = answer(403, { code: 'forbidden', message: 'Waiting' })
    session = answer(200, { ...account, access: 'waiting' })
    await expect(readLimits()).rejects.toThrow('REDIRECT /uk/waiting')

    session = answer(200, { ...account, eraseAt: '2027-01-01T00:00:00.000Z' })
    await expect(readLimits()).rejects.toThrow('REDIRECT /uk/deletion')
  })

  it('throws the error of the API when the guard lets the account in, or the API fails', async () => {
    reply = answer(403, { code: 'forbidden', message: 'No' })
    await expect(readLimits()).rejects.toThrow('403 to the question of the limits')

    reply = answer(500, { code: 'internal', message: 'Down' })
    await expect(readLimits()).rejects.toThrow('500 to the question of the limits')
  })
})
