/**
 * @jest-environment node
 */
import { GET as health } from '../../src/app/health/route'
import { dynamic, GET as ready } from '../../src/app/ready/route'
import { readWebEnvironment } from '../../src/environment'
import { register } from '../../src/instrumentation'

const fetch = jest.spyOn(globalThis, 'fetch')

const answer = (status: number, body: unknown): void => {
  fetch.mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  )
}

describe("the web server's checks", () => {
  it('answers that it runs', async () => {
    expect(await health().json()).toEqual({ status: 'ok' })
  })

  it('is asked anew every time, never answered from a build', () => {
    expect(dynamic).toBe('force-dynamic')
  })

  it.each([
    [200, { status: 'ok' }, 200],
    [503, { code: 'request_refused', message: 'x' }, 503]
  ])('is ready when the API is (%s)', async (apiStatus, body, status) => {
    answer(apiStatus, body)

    expect((await ready()).status).toBe(status)
    expect((fetch.mock.calls.at(-1) as unknown as [Request])[0].url).toBe('http://localhost:3001/api/health')
  })

  it('reads its environment at the start, refusing a wrong value by its name', () => {
    expect(readWebEnvironment({ API_URL: '' })).toEqual({
      API_URL: 'http://localhost:3001/api',
      APP_VERSION: 'unknown'
    })
    expect(() => readWebEnvironment({ API_URL: 'secret' })).toThrow('The environment is not valid: API_URL')
    expect(readWebEnvironment({ SUPPORT_URL: '' }).SUPPORT_URL).toBeUndefined()
    expect(readWebEnvironment({ SUPPORT_URL: 'https://donate.example.test/flow' }).SUPPORT_URL).toBe(
      'https://donate.example.test/flow'
    )
    expect(() => readWebEnvironment({ SUPPORT_URL: 'http://donate.example.test' })).toThrow('SUPPORT_URL')
    expect(() => readWebEnvironment({ SUPPORT_URL: 'javascript:alert(1)' })).toThrow('SUPPORT_URL')
    expect(readWebEnvironment({ SITE_ORIGIN: '' }).SITE_ORIGIN).toBeUndefined()
    expect(readWebEnvironment({ SITE_ORIGIN: 'https://flow.example.test' }).SITE_ORIGIN).toBe(
      'https://flow.example.test'
    )
    for (const address of ['http://flow.example.test', 'https://flow.example.test/', 'https://flow.example.test/uk']) {
      expect(() => readWebEnvironment({ SITE_ORIGIN: address })).toThrow('SITE_ORIGIN')
    }
    expect(() => readWebEnvironment({ SEARCH_CONSOLE_CODE: 'short"><script>' })).toThrow('SEARCH_CONSOLE_CODE')
    expect(() => {
      register()
    }).not.toThrow()
  })
})
