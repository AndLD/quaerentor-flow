/**
 * @jest-environment node
 */
import { createApiClient, isApiHealthy } from '../../src/lib/api/client'

const answer = (body: unknown, status = 200): jest.Mock =>
  jest
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))

describe('the client of the API', () => {
  it('asks the API under /api and reads its health', async () => {
    const fetch = answer({ status: 'ok' })

    const healthy = await isApiHealthy(createApiClient({ baseUrl: 'http://api:3001/api', fetch }))

    expect(healthy).toBe(true)
    expect((fetch.mock.calls[0] as [Request])[0].url).toBe('http://api:3001/api/health')
  })

  it.each([
    ['an error', answer({ code: 'internal', message: 'x' }, 500)],
    ['no answer', jest.fn().mockRejectedValue(new TypeError('refused'))]
  ])('counts %s as not healthy', async (_what, fetch) => {
    expect(await isApiHealthy(createApiClient({ baseUrl: 'http://api/api', fetch }))).toBe(false)
  })

  it('uses the same origin by default', () => {
    expect(createApiClient()).toHaveProperty('GET')
  })
})
