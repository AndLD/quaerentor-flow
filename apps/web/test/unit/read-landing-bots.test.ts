/**
 * @jest-environment node
 */
import type { PublicBotCard } from '@quaerentor/contracts'
import { LANDING_BOTS_TAG, readLandingBots } from '../../src/lib/bots-library/read-landing-bots'
import { json } from './api-stub'

// Each call asks again: the memo of a request is React's, which a test has no request for
jest.mock('react', () => ({ ...jest.requireActual<object>('react'), cache: <T>(read: T): T => read }))

const CARD: PublicBotCard = {
  id: '00000000-0000-4000-8000-0000000000b1',
  name: 'Kyiv weather',
  tags: [],
  description: '',
  language: 'en',
  image: null,
  coverImage: null,
  coverColor: null,
  lastRunDay: null,
  likes: 0,
  promoted: false
}
let asked: { url: string; init: (RequestInit & { next?: unknown }) | undefined }[]
let reply: () => Response | Promise<Response>

beforeEach(() => {
  asked = []
  reply = () => json({ cards: [CARD] })
  globalThis.fetch = (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    asked.push({ url: url instanceof Request ? url.url : String(url), init })
    return Promise.resolve(reply())
  }
})

describe('the bots of the landing page that the server keeps (task 25.8)', () => {
  it('asks the API with no cookie, keeps the answer for a minute, and gives the cards', async () => {
    expect(await readLandingBots('uk')).toEqual([CARD])

    expect(asked[0]?.url).toMatch(/\/bots-library\/landing\/uk$/)
    expect(asked[0]?.init?.next).toEqual({ revalidate: 60, tags: [LANDING_BOTS_TAG] })
    expect(asked[0]?.init).not.toHaveProperty('headers')
    expect(asked[0]?.init?.signal).toBeInstanceOf(AbortSignal)
  })

  it('is no bots for an API that is down, that refuses, that answers what is not a list, or that fails', async () => {
    reply = () => json({ message: 'down' }, 503)
    expect(await readLandingBots('uk')).toEqual([])
    reply = () => json({ cards: 'no' })
    expect(await readLandingBots('uk')).toEqual([])
    reply = () => json({ cards: [{ name: 'No id' }] })
    expect(await readLandingBots('uk')).toEqual([])
    reply = () => Promise.reject(new Error('timeout'))
    expect(await readLandingBots('uk')).toEqual([])
  })
})
