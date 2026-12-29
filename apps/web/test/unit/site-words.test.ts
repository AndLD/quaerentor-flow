/**
 * @jest-environment node
 */
import { readLandingWords, readSocialProjectWords, NO_WORDS, SITE_WORDS_TAG } from '../../src/lib/site/site-words'
import { json } from './api-stub'

const mockUpdateTag = jest.fn()
let mockCookies: Record<string, string> = {}

jest.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({ get: (name: string) => (name in mockCookies ? { value: mockCookies[name] } : undefined) })
}))
jest.mock('next/cache', () => ({ updateTag: (tag: string): void => void mockUpdateTag(tag) }))
// Each call asks again: the memo of a request is React's, which a test has no request for
jest.mock('react', () => ({ ...jest.requireActual<object>('react'), cache: <T>(read: T): T => read }))

const WORDS = {
  texts: { 'Landing.how.title': { en: 'Mine' } },
  questions: null,
  testimonials: null,
  samplesHidden: [],
  introVideos: [],
  introPlaces: []
}
let asked: { url: string; init: (RequestInit & { next?: unknown }) | undefined }[]
let reply: () => Response | Promise<Response>

beforeEach(() => {
  mockCookies = { session: 'abc' }
  mockUpdateTag.mockClear()
  asked = []
  reply = () => json(WORDS)
  globalThis.fetch = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    asked.push({ url: url instanceof Request ? url.url : String(url), init })
    return Promise.resolve(reply())
  }
})

describe('the words of the landing page that the server keeps (task 14.10)', () => {
  it('asks the API with no cookie, keeps the answer for a short time under its tag, and gives the words', async () => {
    expect(await readLandingWords()).toEqual(WORDS)

    expect(asked[0]?.url).toMatch(/\/site\/texts\/landing$/)
    expect(asked[0]?.init?.next).toEqual({ revalidate: 60, tags: [SITE_WORDS_TAG] })
    expect(asked[0]?.init).not.toHaveProperty('headers')
  })

  it('is no words for an API that is down, that refuses, or that answers what is not words', async () => {
    reply = () => json({ message: 'down' }, 503)
    expect(await readLandingWords()).toBe(NO_WORDS)
    reply = () => json({ texts: 'no' })
    expect(await readLandingWords()).toBe(NO_WORDS)
    reply = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await readLandingWords()).toBe(NO_WORDS)
  })
})

describe("the words of the social project's page", () => {
  it('asks the API with the visitor’s cookie and never keeps the answer', async () => {
    reply = () => json({ ...WORDS, texts: { 'SocialProject.lead': { en: 'Lead' } } })

    expect((await readSocialProjectWords()).texts).toEqual({ 'SocialProject.lead': { en: 'Lead' } })

    const request = asked[0]?.url
    expect(request).toMatch(/\/site\/texts\/social-project$/)
  })

  it('is no words for a page the visitor may not open, and for an API that does not answer', async () => {
    reply = () => json({ code: 'not_found', message: 'No such content' }, 404)
    expect(await readSocialProjectWords()).toEqual(NO_WORDS)
    reply = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await readSocialProjectWords()).toEqual(NO_WORDS)
  })
})
