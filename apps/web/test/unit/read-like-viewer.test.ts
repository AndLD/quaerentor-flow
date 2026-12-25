/**
 * @jest-environment node
 */
import { readLikeViewer } from '../../src/lib/bots-library/likes'

let mockCookie: string | undefined = 'abc'
let asked: { method: string; path: string; cookie: string | null; body: unknown }[]
let reply: () => Response

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => (mockCookie === undefined ? undefined : { value: mockCookie }) })
}))

const BOT = '00000000-0000-4000-8000-0000000000b1'
const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  mockCookie = 'abc'
  asked = []
  reply = () => answer(200, { liked: [BOT], own: [] })
  globalThis.fetch = (async (input: Request) => {
    asked.push({
      method: input.method,
      path: new URL(input.url).pathname,
      cookie: input.headers.get('cookie'),
      body: JSON.parse(await input.clone().text()) as unknown
    })
    return reply()
  }) as typeof fetch
})

describe('what the viewer of the library liked, asked of the API on the server (task 25.5)', () => {
  it('asks with the visitor\u2019s own cookie, once for all the bots of the page', async () => {
    const viewer = await readLikeViewer([BOT])

    expect(viewer).toEqual({ kind: 'user', likes: { liked: [BOT], own: [] } })
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ method: 'POST', path: '/api/bots-library/likes/mine', body: { botIds: [BOT] } })
    expect(asked[0]?.cookie).toContain('abc')
  })

  it('is a visitor with no cookie, and asks nothing', async () => {
    mockCookie = undefined

    expect(await readLikeViewer([BOT])).toEqual({ kind: 'visitor' })
    expect(asked).toEqual([])
  })

  it('is a visitor when the session has ended', async () => {
    reply = () => answer(401, { code: 'unauthenticated', message: 'x' })

    expect(await readLikeViewer([BOT])).toEqual({ kind: 'visitor' })
  })

  it('asks nothing for an empty page, and cannot be told when the API refuses or does not answer', async () => {
    expect(await readLikeViewer([])).toEqual({ kind: 'user', likes: { liked: [], own: [] } })
    expect(asked).toEqual([])

    reply = () => answer(429, { code: 'too_many_attempts', message: 'x' })
    expect(await readLikeViewer([BOT])).toEqual({ kind: 'unavailable' })
    globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await readLikeViewer([BOT])).toEqual({ kind: 'unavailable' })
  })
})
