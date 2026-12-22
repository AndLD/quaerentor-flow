/**
 * @jest-environment node
 */
import type { Account } from '@quaerentor/contracts'
import { leaveIfSignedIn, requireAccount } from '../../src/lib/session/guards'
import { readSession } from '../../src/lib/session/read-session'
import { readSignInMethods } from '../../src/lib/session/sign-in-methods'
import { readSignUpStatus } from '../../src/lib/session/sign-up-status'

let mockCookies: Record<string, string> = {}

jest.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({ get: (name: string) => (name in mockCookies ? { value: mockCookies[name] } : undefined) })
}))

jest.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`)
  }
}))

const ann: Account = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarUrl: null,
  language: 'en',
  timeZone: 'Europe/Kyiv',
  access: 'active',
  eraseAt: null,
  onboardingDone: true,
  tourDone: true,
  createdAt: '2026-12-12T10:00:00.000Z'
}

const answer = (status: number, body: unknown = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let asked: Request[]
let reply: () => Promise<Response>

beforeEach(() => {
  mockCookies = {}
  asked = []
  reply = () => Promise.resolve(answer(200, ann))
  globalThis.fetch = ((input: Request) => {
    asked.push(input)
    return reply()
  }) as typeof fetch
})

describe('who is signed in, asked of the API on the server', () => {
  it('asks with the visitor’s cookie and no cache, and gives the account', async () => {
    mockCookies = { session: 'abc', theme: 'dark' }

    expect(await readSession()).toEqual(ann)

    expect(asked).toHaveLength(1)
    expect(asked[0]?.url).toBe('http://localhost:3001/api/account')
    expect(asked[0]?.headers.get('cookie')).toBe('session=abc')
    expect(asked[0]?.cache).toBe('no-store')
  })

  it('asks nothing of a visitor with no cookie', async () => {
    expect(await readSession()).toBeNull()
    mockCookies = { session: '' }
    expect(await readSession()).toBeNull()
    expect(asked).toHaveLength(0)
  })

  it('knows a session that is over by the 401, and never mistakes a failure for it', async () => {
    mockCookies = { session: 'stale' }
    reply = () => Promise.resolve(answer(401, { code: 'unauthenticated', message: 'Not signed in' }))
    expect(await readSession()).toBeNull()

    reply = () => Promise.resolve(answer(503, { code: 'identity_unavailable', message: 'No one can sign in now' }))
    await expect(readSession()).rejects.toThrow('503')
    reply = () => Promise.reject(new TypeError('fetch failed'))
    await expect(readSession()).rejects.toThrow('fetch failed')
  })
})

describe('the guards of the pages', () => {
  it('send a visitor of an area to the sign-in page, and name the area to come back to', async () => {
    await expect(requireAccount('uk', '/app')).rejects.toThrow('REDIRECT /uk/sign-in?next=%2Fapp')

    mockCookies = { session: 'abc' }
    expect(await requireAccount('uk', '/app')).toEqual(ann)
  })

  it('send a signed-in person away from the sign-in, to where they were going, in their language', async () => {
    await expect(leaveIfSignedIn('uk', null)).resolves.toBeUndefined()

    mockCookies = { session: 'abc' }
    await expect(leaveIfSignedIn('uk', null)).rejects.toThrow('REDIRECT /en/app')
    await expect(leaveIfSignedIn('uk', '/admin')).rejects.toThrow('REDIRECT /en/admin')
    reply = () => Promise.resolve(answer(200, { ...ann, language: 'de' }))
    await expect(leaveIfSignedIn('uk', null)).rejects.toThrow('REDIRECT /uk/app')
  })
})

describe('the ways of signing in, asked of the API on the server', () => {
  it('gives what the API says', async () => {
    reply = () => Promise.resolve(answer(200, { google: true }))

    expect(await readSignInMethods()).toEqual({ google: true })
    expect(asked[0]?.url).toBe('http://localhost:3001/api/session/methods')
  })

  it('offers only the password when the API does not say', async () => {
    reply = () => Promise.resolve(answer(503, { code: 'unavailable', message: 'Down' }))
    expect(await readSignInMethods()).toEqual({ google: false })
    reply = () => Promise.reject(new TypeError('fetch failed'))
    expect(await readSignInMethods()).toEqual({ google: false })
  })
})

describe('whether a new person may sign up, asked of the API on the server', () => {
  it('gives what the API says', async () => {
    reply = () => Promise.resolve(answer(200, { open: false, waitingList: false }))

    expect(await readSignUpStatus()).toEqual({ open: false, waitingList: false })
    expect(asked[0]?.url).toBe('http://localhost:3001/api/sign-up/status')
  })

  it('leaves the form when the API does not say, as the API refuses a closed sign-up itself', async () => {
    reply = () => Promise.resolve(answer(503, { code: 'internal', message: 'Down' }))
    expect(await readSignUpStatus()).toEqual({ open: true, waitingList: false })
    reply = () => Promise.reject(new TypeError('fetch failed'))
    expect(await readSignUpStatus()).toEqual({ open: true, waitingList: false })
  })
})

describe('an account of the waiting list', () => {
  it('is sent from the areas to its waiting page', async () => {
    mockCookies = { session: 'abc' }
    reply = () => Promise.resolve(answer(200, { ...ann, access: 'waiting' }))

    await expect(requireAccount('uk', '/app')).rejects.toThrow('REDIRECT /uk/waiting')
  })
})

describe('an account that is being deleted', () => {
  it('is sent from the areas to the page of its deletion', async () => {
    mockCookies = { session: 'abc' }
    reply = () => Promise.resolve(answer(200, { ...ann, eraseAt: '2027-01-14T10:00:00.000Z' }))

    await expect(requireAccount('uk', '/admin')).rejects.toThrow('REDIRECT /uk/deletion')
  })
})
