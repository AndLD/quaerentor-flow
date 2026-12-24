/**
 * @jest-environment node
 */
import { readPublicBot } from '../../src/lib/bots-library/read-public-bot'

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
    globalThis.fetch = (() => Promise.resolve(answer(404, { message: 'No such bot' }))) as typeof fetch

    expect(await readPublicBot('00000000-0000-4000-8000-0000000000c2')).toBeNull()
  })

  it('throws when the API does not answer well, rather than say that the bot is not there', async () => {
    globalThis.fetch = (() => Promise.resolve(answer(500, {}))) as typeof fetch

    await expect(readPublicBot('00000000-0000-4000-8000-0000000000c3')).rejects.toThrow('The API answered 500')
  })
})
