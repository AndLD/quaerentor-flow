/**
 * @jest-environment node
 */
import type { Account } from '@quaerentor/contracts'
import { leaveIfSignedIn, requireAccount } from '../../src/lib/session/guards'
import { firstLegalView } from '../../src/lib/legal/legal-content'
import {
  readLegalAcceptance,
  readLegalNotice,
  readSupportAddress,
  readLegalPage,
  readLegalTextsInForce
} from '../../src/lib/legal/read-legal'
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

  it('send a signed-in person away from the sign-in, to where they were going, in the language of the page and not of their account', async () => {
    await expect(leaveIfSignedIn('uk', null)).resolves.toBeUndefined()

    mockCookies = { session: 'abc' }
    // The account is in English
    await expect(leaveIfSignedIn('uk', null)).rejects.toThrow('REDIRECT /uk/app')
    await expect(leaveIfSignedIn('uk', '/admin')).rejects.toThrow('REDIRECT /uk/admin')
    await expect(leaveIfSignedIn('de', null)).rejects.toThrow('REDIRECT /de/app')
    await expect(leaveIfSignedIn('en', null)).rejects.toThrow('REDIRECT /en/app')
    reply = () => Promise.resolve(answer(200, { ...ann, language: 'ja' }))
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

describe('the terms of use and the privacy policy of an account, asked of the API on the server', () => {
  const versions = { terms: '2026-12-22', privacy: '2026-12-22' }
  const byPath =
    (acceptance: unknown): (() => Promise<Response>) =>
    () =>
      Promise.resolve(answer(200, asked.at(-1)?.url.endsWith('/account/legal') === true ? acceptance : ann))

  it('asks with the visitor’s cookie, and nothing of a visitor with none', async () => {
    expect(await readLegalAcceptance()).toBeNull()
    expect(asked).toHaveLength(0)

    mockCookies = { session: 'abc' }
    reply = byPath({ accepted: true, published: true, versions })
    expect(await readLegalAcceptance()).toEqual({ accepted: true, published: true, versions })
    expect(asked[0]?.url).toBe('http://localhost:3001/api/account/legal')
    expect(asked[0]?.headers.get('cookie')).toBe('session=abc')
  })

  it('reads a failure as nothing to ask, so that no one is locked out of their cabinet', async () => {
    mockCookies = { session: 'abc' }
    reply = () => Promise.resolve(answer(503, { code: 'internal', message: 'Down' }))
    expect(await readLegalAcceptance()).toBeNull()
    reply = () => Promise.reject(new TypeError('fetch failed'))
    expect(await readLegalAcceptance()).toBeNull()
  })

  it('sends a user who has not accepted from the areas to the page where they do, and lets in one who has', async () => {
    mockCookies = { session: 'abc' }
    reply = byPath({ accepted: false, published: true, versions })
    await expect(requireAccount('uk', '/app')).rejects.toThrow('REDIRECT /uk/accept-terms?next=%2Fapp')

    reply = byPath({ accepted: true, published: true, versions })
    expect(await requireAccount('uk', '/app')).toEqual(ann)
  })

  it('asks no one to accept what is not published', async () => {
    mockCookies = { session: 'abc' }
    reply = byPath({ accepted: false, published: false, versions })
    expect(await requireAccount('uk', '/admin')).toEqual(ann)
  })
})

describe('who answers for the service, asked of the API on the server', () => {
  it('gives what the API says', async () => {
    const notice = {
      owner: { name: 'Test Owner', address: '1 Test Street', email: 'owner@example.test' },
      support: 'support@example.test',
      versions: { terms: '2026-12-22', privacy: '2026-12-22' }
    }
    reply = () => Promise.resolve(answer(200, notice))
    expect(await readLegalNotice()).toEqual(notice)
    expect(asked[0]?.url).toBe('http://localhost:3001/api/legal')
  })

  it('names no owner when the API does not say, so that the page says the service is not open', async () => {
    reply = () => Promise.resolve(answer(503, { code: 'internal', message: 'Down' }))
    expect(await readLegalNotice()).toMatchObject({ owner: null, support: null })
    reply = () => Promise.reject(new TypeError('fetch failed'))
    expect(await readLegalNotice()).toMatchObject({ owner: null, support: null })
  })

  it('gives the address of support from the same notice, none when the API does not answer (18.8)', async () => {
    reply = () =>
      Promise.resolve(
        answer(200, { owner: null, support: 'support@example.test', versions: { terms: '1', privacy: '1' } })
      )
    expect(await readSupportAddress()).toBe('support@example.test')
    reply = () => Promise.reject(new TypeError('fetch failed'))
    expect(await readSupportAddress()).toBeNull()
  })
})

describe('the version of a legal page in force, asked of the API on the server', () => {
  const first = firstLegalView('terms', 'uk')

  it('gives the text an admin published, in the language asked', async () => {
    const texts = { uk: { ...first.text, title: 'Нова' }, en: { ...first.text, title: 'New' } }
    reply = () =>
      Promise.resolve(
        answer(200, { document: 'terms', version: '2027-01-05', effectiveAt: '2027-01-05T00:00:00.000Z', texts })
      )

    expect(await readLegalPage('terms', 'en')).toEqual({
      text: texts.en,
      version: '2027-01-05',
      effectiveAt: '2027-01-05T00:00:00.000Z'
    })
    expect(asked[0]?.url).toBe('http://localhost:3001/api/legal/terms')
  })

  it('gives the content file while no version is published, and when the API does not answer', async () => {
    reply = () =>
      Promise.resolve(
        answer(200, { document: 'terms', version: first.version, effectiveAt: first.effectiveAt, texts: null })
      )
    expect(await readLegalPage('terms', 'uk')).toEqual(first)
    reply = () => Promise.resolve(answer(503, { code: 'internal', message: 'Down' }))
    expect(await readLegalPage('terms', 'uk')).toEqual(first)
    reply = () => Promise.reject(new TypeError('fetch failed'))
    expect(await readLegalPage('terms', 'uk')).toEqual(first)
  })
})

describe('the texts in force of a legal page, each language its own (26.5)', () => {
  const own = (title: string): object => ({ title, lead: 'Lead', sections: [{ heading: '1. One', paragraphs: ['A'] }] })

  it('gives the texts of the version an admin published, and none for a language that it has no text in', async () => {
    const texts = { uk: own('Нова'), en: own('New'), fr: own('Nouvelle') }
    reply = () =>
      Promise.resolve(
        answer(200, { document: 'terms', version: '2027-01-05', effectiveAt: '2027-01-05T00:00:00.000Z', texts })
      )

    expect(await readLegalTextsInForce('terms')).toEqual(texts)
  })

  it("gives the first version's own texts while none is published, and when the API does not answer: no language borrows another", async () => {
    reply = () =>
      Promise.resolve(
        answer(200, { document: 'terms', version: '2026-12-22', effectiveAt: '2026-12-22T00:00:00.000Z', texts: null })
      )
    const first = await readLegalTextsInForce('terms')
    reply = () => Promise.reject(new TypeError('fetch failed'))

    expect(await readLegalTextsInForce('terms')).toEqual(first)
    expect(Object.keys(first)).toEqual(expect.arrayContaining(['uk', 'en', 'ru']))
    expect(first.uk.title).toBe(firstLegalView('terms', 'uk').text.title)
    expect(first.ru?.title).toBe(firstLegalView('terms', 'ru').text.title)
  })
})
