/**
 * @jest-environment node
 */
import { CONTENT_KEY } from '@quaerentor/contracts'
import {
  readContentAccess,
  readContentAccessOf,
  readVisibleContentPaths,
  requireContent
} from '../../src/lib/site/content'
import { json } from './api-stub'

let mockCookies: Record<string, string> = {}

jest.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({ get: (name: string) => (name in mockCookies ? { value: mockCookies[name] } : undefined) })
}))
jest.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))
// Each call asks again: the memo of a request is React's, which a test has no request for
jest.mock('react', () => ({ ...jest.requireActual<object>('react'), cache: <T>(read: T): T => read }))

const KEY = CONTENT_KEY.SocialProject
let asked: Request[]
let reply: () => Response | Promise<Response>

beforeEach(() => {
  mockCookies = { session: 'abc' }
  asked = []
  reply = () => json({ entries: [] })
  globalThis.fetch = ((request: Request): Promise<Response> => {
    asked.push(request)
    return Promise.resolve(reply())
  }) as typeof fetch
})

describe('what the visitor of a request may open of the public content (task 14.14)', () => {
  it('asks the API with the visitor’s cookie and never from a cache', async () => {
    reply = () => json({ entries: [{ key: KEY, access: 'preview' }] })

    const access = await readContentAccess()

    expect(access.get(KEY)).toBe('preview')
    expect(asked).toHaveLength(1)
    expect(new URL(asked[0]?.url ?? '').pathname).toBe('/api/site/content')
    expect(asked[0]?.headers.get('cookie')).toBe('session=abc')
    expect(asked[0]?.cache).toBe('no-store')
  })

  it.each([
    ['an answer that is not one', () => json({ code: 'internal', message: 'No' }, 500)],
    ['an API that does not answer', () => Promise.reject(new TypeError('Failed to fetch')) as never]
  ])('hides everything for %s', async (_what, answer) => {
    reply = answer

    expect((await readContentAccess()).size).toBe(0)
    expect(await readContentAccessOf(KEY)).toBeNull()
    expect(await readVisibleContentPaths()).toEqual([])
    await expect(requireContent(KEY)).rejects.toThrow('NOT_FOUND')
  })

  it('answers the not-found page for hidden content, and how the visitor may see visible content', async () => {
    await expect(requireContent(KEY)).rejects.toThrow('NOT_FOUND')

    reply = () => json({ entries: [{ key: KEY, access: 'visible' }] })
    await expect(requireContent(KEY)).resolves.toBe('visible')
    // An address no entry has is not found whatever is visible, after the same read of the access
    await expect(requireContent(null)).rejects.toThrow('NOT_FOUND')
    expect(await readContentAccessOf(null)).toBeNull()
  })

  it('names for the sitemap the pages that everyone may open, asked with no cookie, and never a preview', async () => {
    reply = () => json({ entries: [{ key: KEY, access: 'preview' }] })
    expect(await readVisibleContentPaths()).toEqual([])

    reply = () => json({ entries: [{ key: KEY, access: 'visible' }] })
    expect(await readVisibleContentPaths()).toEqual(['/social-project'])
    expect(asked.at(-1)?.headers.get('cookie')).toBeNull()
  })
})
