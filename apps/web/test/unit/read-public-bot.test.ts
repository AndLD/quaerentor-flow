/**
 * @jest-environment node
 */
import { LibraryBusyError } from '../../src/lib/bots-library/library-busy'
import { readPublicBot } from '../../src/lib/bots-library/read-public-bot'

let mockForwarded: string | null = null

jest.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers(mockForwarded === null ? {} : { 'x-forwarded-for': mockForwarded }))
}))
// Each call asks again: the memo of a request is React's, which a test has no request for
jest.mock('react', () => ({ ...jest.requireActual<object>('react'), cache: <T>(read: T): T => read }))

beforeEach(() => {
  mockForwarded = null
})

const ID = '00000000-0000-4000-8000-0000000000b1'
const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('the reading of the page of a public bot (task 25.4)', () => {
  it('asks the bot and its runs at once, without a cookie, and gives both', async () => {
    const asked: { path: string; cookie: string | null }[] = []
    globalThis.fetch = ((request: Request): Promise<Response> => {
      const { pathname } = new URL(request.url)
      asked.push({ path: pathname, cookie: request.headers.get('cookie') })
      return Promise.resolve(answer(200, pathname.endsWith('/runs') ? { runs: [{ day: 'x' }] } : { id: ID }))
    }) as typeof fetch

    expect(await readPublicBot('00000000-0000-4000-8000-0000000000c1')).toEqual({
      bot: { id: ID },
      runs: [{ day: 'x' }]
    })
    expect(asked.map(({ path }) => path).sort()).toEqual([
      '/api/bots-library/bots/00000000-0000-4000-8000-0000000000c1',
      '/api/bots-library/bots/00000000-0000-4000-8000-0000000000c1/runs'
    ])
    expect(asked.every(({ cookie }) => cookie === null)).toBe(true)
  })

  it('gives nothing for a bot that is not public', async () => {
    globalThis.fetch = () => Promise.resolve(answer(404, { message: 'No such bot' }))

    expect(await readPublicBot('00000000-0000-4000-8000-0000000000c2')).toBeNull()
  })

  it('throws when the API does not answer well, rather than say that the bot is not there', async () => {
    globalThis.fetch = () => Promise.resolve(answer(500, {}))

    await expect(readPublicBot('00000000-0000-4000-8000-0000000000c3')).rejects.toThrow('The API answered 500')
  })

  it('passes on the address that the proxy wrote for the visitor, as it is, to both asks, and none when there is none (I-198)', async () => {
    const forwarded: (string | null)[] = []
    globalThis.fetch = ((request: Request): Promise<Response> => {
      forwarded.push(request.headers.get('x-forwarded-for'))
      return Promise.resolve(answer(200, request.url.endsWith('/runs') ? { runs: [] } : { id: ID }))
    }) as typeof fetch

    mockForwarded = '198.51.100.1, 203.0.113.7'
    await readPublicBot('00000000-0000-4000-8000-0000000000c4')
    expect(forwarded).toEqual(['198.51.100.1, 203.0.113.7', '198.51.100.1, 203.0.113.7'])

    forwarded.length = 0
    mockForwarded = null
    await readPublicBot('00000000-0000-4000-8000-0000000000c5')
    expect(forwarded).toEqual([null, null])
  })

  it('throws the request to wait, with the seconds the API named, when it turns the address away (I-198)', async () => {
    globalThis.fetch = () =>
      Promise.resolve(
        new Response('{}', { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '42' } })
      )

    const error: unknown = await readPublicBot('00000000-0000-4000-8000-0000000000c6').catch(
      (caught: unknown) => caught
    )
    expect(error).toBeInstanceOf(LibraryBusyError)
    expect((error as LibraryBusyError).retryAfterSeconds).toBe(42)
  })
})
