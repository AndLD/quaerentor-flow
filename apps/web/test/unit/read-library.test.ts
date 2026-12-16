/**
 * @jest-environment node
 */
import { readBotSources, readLibrary } from '../../src/lib/bots/read-library'

jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: 'abc' }) })
}))

jest.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve('uk') }))

const answer = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const BOT_ID = '00000000-0000-4000-8000-0000000000b1'

describe('the reading of the library', () => {
  it('asks what the visitor may see, and what a bot of theirs takes', async () => {
    const asked: string[] = []
    globalThis.fetch = ((request: Request): Promise<Response> => {
      asked.push(new URL(request.url).pathname)
      return Promise.resolve(answer(200, { sources: [] }))
    }) as typeof fetch

    expect(await readLibrary()).toEqual([])
    expect(await readBotSources(BOT_ID)).toEqual([])
    expect(asked).toEqual(['/api/library', `/api/bots/${BOT_ID}/sources`])
  })

  it('gives nothing for a bot that the visitor has not', async () => {
    globalThis.fetch = () => Promise.resolve(answer(404, {}))

    expect(await readBotSources(BOT_ID)).toBeNull()
  })
})
