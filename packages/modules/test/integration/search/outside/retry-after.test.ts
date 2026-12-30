import { DataRequests } from '../../../../src/search/application/data-requests.js'
import { DataRequestFailed } from '../../../../src/search/application/guarded-fetcher.js'
import { HtmlPageReader } from '../../../../src/search/infrastructure/data-requests/html-page-reader.js'
import { HttpsGuardedFetcher } from '../../../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { HttpsTestServer } from '../../../support/search/stubs/https-test-server.js'

const silent = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }

describe('the wait that a site names with Retry-After', () => {
  const server = new HttpsTestServer()
  let fetcher: HttpsGuardedFetcher
  let requests: DataRequests

  beforeAll(async () => {
    await server.start()
    fetcher = new HttpsGuardedFetcher({
      resolve: () => Promise.resolve([{ address: '127.0.0.1', family: 4 }]),
      isForbidden: (address) => address !== '127.0.0.1',
      ca: server.ca
    })
    requests = new DataRequests(fetcher, { anyBlocked: () => Promise.resolve(false) }, new HtmlPageReader(), silent, {
      record: () => Promise.resolve()
    })
  })

  afterAll(async () => {
    await server.stop()
  })

  const refuse = (status: number, header?: string): void => {
    server.answer((_request, response) => {
      response.writeHead(status, header === undefined ? {} : { 'retry-after': header }).end('no')
    })
  }

  it('is kept by the answer of the guarded request, in milliseconds, whether it names seconds or a date', async () => {
    refuse(429, '120')
    expect(
      (
        await fetcher.send({
          method: 'GET',
          url: new URL(server.url('/')),
          headers: {},
          signal: AbortSignal.timeout(5000)
        })
      ).retryAfterMs
    ).toBe(120_000)

    refuse(503, new Date(Date.now() + 90_000).toUTCString())
    const dated = await fetcher.send({
      method: 'GET',
      url: new URL(server.url('/')),
      headers: {},
      signal: AbortSignal.timeout(5000)
    })
    expect(dated.retryAfterMs).toBeGreaterThan(80_000)
    expect(dated.retryAfterMs).toBeLessThanOrEqual(90_000)
  })

  it('is kept by the failure of a request that got a status that is not a success', async () => {
    refuse(429, '45')

    await expect(
      requests.fetch({ method: 'GET', url: server.url('/'), headers: {}, feed: true })
    ).rejects.toMatchObject({
      name: DataRequestFailed.name,
      status: 429,
      retryAfterMs: 45_000
    })
  })

  it('is left out of an answer that names none, and of one that names what is not a wait', async () => {
    refuse(429)
    expect(
      await fetcher.send({
        method: 'GET',
        url: new URL(server.url('/')),
        headers: {},
        signal: AbortSignal.timeout(5000)
      })
    ).not.toHaveProperty('retryAfterMs')
    refuse(429, 'soon')
    await expect(
      requests.fetch({ method: 'GET', url: server.url('/'), headers: {}, feed: true })
    ).rejects.toMatchObject({
      status: 429,
      retryAfterMs: undefined
    })
  })

  it('is kept by a redirect, whose wait is its own', async () => {
    server.answer((_request, response) => {
      response.writeHead(302, { location: '/next', 'retry-after': '3' }).end()
    })
    const answer = await fetcher.send({
      method: 'GET',
      url: new URL(server.url('/')),
      headers: {},
      signal: AbortSignal.timeout(5000)
    })

    expect(answer).toMatchObject({ status: 302, retryAfterMs: 3000 })
  })
})
