import type { Notice } from '@quaerentor/kernel'
import type { Limit } from '@quaerentor/contracts'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { DataRequestsAdmin } from '../../src/admin-data-requests/application/data-requests-admin.js'
import { PrismaDataRequestsAdminStore } from '../../src/admin-data-requests/infrastructure/prisma-data-requests-admin-store.js'
import { createUser } from '../support/accounts/create-user.js'
import { createDatabase, type Database, migrateDatabase } from '../../src/database/index.js'
import { createLogger } from '../../src/logging/index.js'
import {
  DATA_REQUEST_REFUSAL,
  DATA_REQUEST_TEST_FAILURE,
  DataRequestFailed,
  DataRequestRefused,
  DataRequests,
  DataRequestTests
} from '../../src/search/index.js'
import { HtmlPageReader } from '../../src/search/infrastructure/data-requests/html-page-reader.js'
import {
  HttpsGuardedFetcher,
  type Resolve
} from '../../src/search/infrastructure/data-requests/https-guarded-fetcher.js'
import { DataRequestLedger } from '../../src/search/application/data-request-ledger.js'
import { PrismaDataRequestDays } from '../../src/search/infrastructure/data-requests/prisma-data-request-days.js'
import { PrismaBlockedDomains } from '../../src/search/infrastructure/data-requests/prisma-blocked-domains.js'
import { PrismaDataRequestTestRepository } from '../../src/search/infrastructure/data-requests/prisma-data-request-test-repository.js'
import { HttpsTestServer, TEST_HOST } from '../support/search/stubs/https-test-server.js'
import { createTestDatabase } from './support/test-database.js'

const USER = '0e6c3b6e-6f0b-4b8f-9d61-6a1f1c3f6a01'
const LOOPBACK = '127.0.0.1'
const at = new Date('2026-12-12T09:00:00Z')

/** The test's resolver: every name of the test server is the loopback address, which the test's guard lets through, as a public one. */
const toLoopback: Resolve = () => Promise.resolve([{ address: LOOPBACK, family: 4 }])
/** The guard of the test: the real one, except the loopback address of the local server. */
const exceptLoopback = (address: string): boolean => address !== LOOPBACK

describe('the users data requests against a local HTTPS server and the store', () => {
  const server = new HttpsTestServer()
  const log = createLogger({ service: 'runner', level: 'silent' })
  let database: Database
  let drop: () => Promise<void>
  let requests: DataRequests
  const told: Notice[] = []
  const notifier = {
    tellAdmins: (notice: Notice): Promise<void> => {
      told.push(notice)
      return Promise.resolve()
    }
  }

  beforeAll(async () => {
    await server.start()
    const test = await createTestDatabase('data_requests')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, USER, at)
    const fetcher = new HttpsGuardedFetcher({ resolve: toLoopback, isForbidden: exceptLoopback, ca: server.ca })
    requests = new DataRequests(
      fetcher,
      new PrismaBlockedDomains(database),
      new HtmlPageReader(),
      log,
      new DataRequestLedger(new PrismaDataRequestDays(database), notifier, { now: () => at }, log)
    )
  })

  afterAll(async () => {
    await server.stop()
    await database.$disconnect()
    await drop()
  })

  it('sends the request with its headers and body and reads a JSON answer, following a redirect on the same origin', async () => {
    let seen: { method?: string; key?: string; body?: string } = {}
    server.answer((request, response) => {
      if (request.url === '/old') {
        response.writeHead(307, { location: '/rates' }).end()
        return
      }
      let body = ''
      request.on('data', (chunk: Buffer) => (body += chunk.toString()))
      request.on('end', () => {
        seen = { method: request.method, key: request.headers['x-api-key'] as string, body }
        response.writeHead(200, { 'content-type': 'application/json' }).end('{"rate": 41.5}')
      })
    })
    const answer = await requests.fetch({
      method: 'POST',
      url: server.url('/old'),
      headers: { 'X-Api-Key': 'secret-of-the-user' },
      body: { date: '2026-12-12' }
    })
    expect(JSON.parse(answer.body)).toEqual({ rate: 41.5 })
    expect(seen).toEqual({ method: 'POST', key: 'secret-of-the-user', body: '{"date":"2026-12-12"}' })
  })

  it("drops the user's headers on a redirect to another origin", async () => {
    let key: unknown = 'unset'
    server.answer((request, response) => {
      if (request.headers.host?.startsWith(TEST_HOST) === true) {
        response.writeHead(302, { location: server.url('/page', `other.${TEST_HOST}`) }).end()
        return
      }
      key = request.headers['x-api-key']
      response.writeHead(200, { 'content-type': 'text/html' }).end('<main><b class="price"> 1 299 ₴ </b></main>')
    })
    const answer = await requests.fetch({ method: 'GET', url: server.url('/'), headers: { 'X-Api-Key': 'k' } })
    expect(key).toBeUndefined()
    expect(requests.textAt(answer.body, 'b.price')).toBe('1 299 ₴')
  })

  it('refuses an answer over 1 MB, a status that is not 2xx, and a domain of the block list or under it', async () => {
    server.answer((_request, response) => {
      response.writeHead(200).end('x'.repeat(1024 * 1024 + 1))
    })
    await expect(requests.fetch({ method: 'GET', url: server.url('/big'), headers: {} })).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.TooLarge
    })
    server.answer((_request, response) => {
      response.writeHead(500).end()
    })
    await expect(requests.fetch({ method: 'GET', url: server.url('/'), headers: {} })).rejects.toBeInstanceOf(
      DataRequestFailed
    )
    await database.blockedDomain.create({ data: { domain: TEST_HOST, createdAt: at } })
    const blocked = requests.fetch({ method: 'GET', url: server.url('/', `other.${TEST_HOST}`), headers: {} })
    await expect(blocked).rejects.toBeInstanceOf(DataRequestRefused)
    await expect(blocked).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.BlockedDomain })
    await database.blockedDomain.deleteMany()
  })

  it('shows an admin the domains called with their failures, and a domain they block is then refused by the runner and still listed', async () => {
    await database.dataRequestDay.deleteMany()
    const admin = new DataRequestsAdmin(new PrismaDataRequestsAdminStore(database), { now: () => at })
    const host = `other.${TEST_HOST}`
    let status = 200
    server.answer((_request, response) => {
      response.writeHead(status, { 'content-type': 'application/json' }).end('{}')
    })
    const ask = (): Promise<unknown> =>
      requests
        .fetch({ method: 'GET', url: server.url('/rates?key=secret', host), headers: {} })
        .catch((error: unknown) => error)

    await ask()
    status = 503
    await ask()
    expect((await admin.hosts()).hosts).toEqual([
      {
        host,
        calls: 2,
        failures: 1,
        refusals: 0,
        blocked: false,
        lastProblem: { kind: 'failed', reason: 'status', status: 503, at: at.toISOString() }
      }
    ])

    expect((await admin.block(` https://${TEST_HOST}/ `))?.domains.map(({ domain }) => domain)).toEqual([TEST_HOST])
    status = 200
    expect(await ask()).toMatchObject({ refusal: DATA_REQUEST_REFUSAL.BlockedDomain })
    // The test before refused the same domain for the same reason on the same day: the admins are told of it once
    expect(
      told.filter(({ params }) => params?.['reason'] === 'blocked-domain').map(({ kind, params }) => [kind, params])
    ).toEqual([['admin.data_request_blocked', { name: TEST_HOST, reason: 'blocked-domain' }]])
    const [listed] = (await admin.hosts()).hosts
    expect(listed).toMatchObject({
      host,
      calls: 3,
      failures: 1,
      refusals: 1,
      blocked: true,
      lastProblem: { kind: 'refused', reason: 'blocked-domain', status: null }
    })

    expect((await admin.unblock(TEST_HOST))?.domains).toEqual([])
    expect(await admin.unblock(TEST_HOST)).toBeNull()
    expect(await ask()).not.toBeInstanceOf(Error)
    expect(JSON.stringify(await database.dataRequestDay.findMany())).not.toContain('secret')
  })

  it('tells the admins once of a server that sends each call to a new subdomain of a blocked domain, and counts each subdomain (I-172)', async () => {
    await database.dataRequestDay.deleteMany()
    const notices: Notice[] = []
    const fresh = new DataRequests(
      new HttpsGuardedFetcher({ resolve: toLoopback, isForbidden: exceptLoopback, ca: server.ca }),
      new PrismaBlockedDomains(database),
      new HtmlPageReader(),
      log,
      new DataRequestLedger(
        new PrismaDataRequestDays(database),
        {
          tellAdmins: (notice: Notice): Promise<void> => {
            notices.push(notice)
            return Promise.resolve()
          }
        },
        { now: () => at },
        log
      )
    )
    server.answer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}')
    })
    await database.blockedDomain.create({ data: { domain: TEST_HOST, createdAt: at } })
    for (let index = 0; index < 6; index += 1) {
      const call = fresh.fetch({ method: 'GET', url: server.url('/', `s${String(index)}.${TEST_HOST}`), headers: {} })
      await expect(call).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.BlockedDomain })
    }
    await database.blockedDomain.deleteMany()

    expect(notices.map(({ params }) => params)).toEqual([{ name: TEST_HOST, reason: 'blocked-domain' }])
    expect(await database.dataRequestDay.count()).toBe(6)
  })

  it('counts the tests of a user against the daily limit, also when they are sent at once, and frees them after a day', async () => {
    server.answer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}')
    })
    let now = at
    const tests = new DataRequestTests(
      requests,
      new PrismaDataRequestTestRepository(database, randomUUID),
      () => Promise.resolve(3),
      {
        now: () => now
      }
    )
    const spec = { method: 'GET', url: server.url('/'), headers: {} } as const
    const sent = await Promise.all([1, 2, 3, 4, 5].map(() => tests.test(USER, spec)))
    expect(sent.filter((result) => result.ok)).toHaveLength(3)
    expect(sent.filter((result) => !result.ok)).toEqual([
      { ok: false, error: DATA_REQUEST_TEST_FAILURE.LimitReached },
      { ok: false, error: DATA_REQUEST_TEST_FAILURE.LimitReached }
    ])
    now = new Date(at.getTime() + 24 * 60 * 60 * 1000 + 1)
    expect((await tests.test(USER, spec)).ok).toBe(true)
  })

  it('counts no test of a user whose tests are unlimited, and a limit of each user by itself', async () => {
    server.answer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}')
    })
    const limits: Record<string, Limit> = { [USER]: 'unlimited' }
    const tests = new DataRequestTests(
      requests,
      new PrismaDataRequestTestRepository(database, randomUUID),
      (userId) => Promise.resolve(limits[userId] ?? 1),
      { now: () => new Date(at.getTime() + 3 * 24 * 60 * 60 * 1000) }
    )
    const spec = { method: 'GET', url: server.url('/'), headers: {} } as const

    const sent = await Promise.all(Array.from({ length: 30 }, () => tests.test(USER, spec)))
    expect(sent.every((result) => result.ok)).toBe(true)
  })

  it('reads a feed over 1 MB, stops one over the feeds limit, and still stops a data request at 1 MB (I-49)', async () => {
    const MB = 1024 * 1024
    let size = 2 * MB
    server.answer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/rss+xml' }).end('x'.repeat(size))
    })
    const feed = { method: 'GET', url: server.url('/rss'), headers: {}, feed: true } as const

    expect((await requests.fetch(feed)).body).toHaveLength(2 * MB)
    await expect(requests.fetch({ method: 'GET', url: server.url('/rates'), headers: {} })).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.TooLarge
    })
    size = 10 * MB + 1
    await expect(requests.fetch(feed)).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.TooLarge })
  })
})

describe('the guard of addresses of the HTTPS adapter', () => {
  const server = new HttpsTestServer()
  const blockNothing = { anyBlocked: () => Promise.resolve(false) }
  const log = createLogger({ service: 'runner', level: 'silent' })
  const requestsWith = (resolve: Resolve): DataRequests =>
    new DataRequests(
      new HttpsGuardedFetcher({ resolve, isForbidden: exceptLoopback, ca: server.ca }),
      blockNothing,
      new HtmlPageReader(),
      log,
      { record: () => Promise.resolve() }
    )
  const get = (requests: DataRequests, url: string): Promise<unknown> =>
    requests.fetch({ method: 'GET', url, headers: {} })

  beforeAll(async () => {
    await server.start()
    server.answer((request, response) => {
      if (request.url === '/to-private') {
        response.writeHead(302, { location: server.url('/', 'private.data.test') }).end()
        return
      }
      if (request.url === '/slow') return
      response.writeHead(200).end('{}')
    })
  })

  afterAll(async () => {
    await server.stop()
  })

  it('refuses a name whose DNS answer holds a private, loopback or metadata address, and an address written as one', async () => {
    for (const address of ['10.1.2.3', '169.254.169.254', '::1']) {
      const requests = requestsWith(() => Promise.resolve([{ address, family: address.includes(':') ? 6 : 4 }]))
      await expect(get(requests, server.url('/'))).rejects.toMatchObject({
        refusal: DATA_REQUEST_REFUSAL.ForbiddenAddress
      })
    }
    const mixed = requestsWith(() =>
      Promise.resolve([
        { address: LOOPBACK, family: 4 },
        { address: '192.168.0.10', family: 4 }
      ])
    )
    await expect(get(mixed, server.url('/'))).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.ForbiddenAddress })
    await expect(get(requestsWith(toLoopback), 'https://169.254.169.254/latest/meta-data/')).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.ForbiddenAddress
    })
  })

  it('checks the address the connection goes to, so a DNS answer that changes after a first check cannot pass', async () => {
    const answers = [LOOPBACK, '10.0.0.7']
    let calls = 0
    const changing: Resolve = () => {
      const address = answers[Math.min(calls, answers.length - 1)] as string
      calls += 1
      return Promise.resolve([{ address, family: 4 }])
    }
    const requests = requestsWith(changing)
    await expect(get(requests, server.url('/'))).resolves.toBeDefined()
    await expect(get(requests, server.url('/'))).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.ForbiddenAddress
    })
    expect(calls).toBe(2)
  })

  it('checks the address of a redirect again', async () => {
    const byName: Resolve = (host) =>
      Promise.resolve([{ address: host.startsWith('private.') ? '172.16.0.1' : LOOPBACK, family: 4 }])
    await expect(get(requestsWith(byName), server.url('/to-private'))).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.ForbiddenAddress,
      host: 'private.data.test'
    })
  })

  it('fails a name with no address or that does not resolve, and refuses an answer that says it is over 1 MB', async () => {
    await expect(
      get(
        requestsWith(() => Promise.resolve([])),
        server.url('/')
      )
    ).rejects.toBeInstanceOf(DataRequestFailed)
    await expect(
      get(
        requestsWith(() => Promise.reject(new Error('ENOTFOUND'))),
        server.url('/')
      )
    ).rejects.toBeInstanceOf(DataRequestFailed)
    server.answer((_request, response) => {
      response.writeHead(200, { 'content-length': String(2 * 1024 * 1024) }).end()
    })
    await expect(get(requestsWith(toLoopback), server.url('/'))).rejects.toMatchObject({
      refusal: DATA_REQUEST_REFUSAL.TooLarge
    })
  })

  it('stops a request that does not answer within its time', async () => {
    server.answer(() => undefined)
    const fetcher = new HttpsGuardedFetcher({ resolve: toLoopback, isForbidden: exceptLoopback, ca: server.ca })
    const step = {
      method: 'GET',
      url: new URL(server.url('/slow')),
      headers: {},
      signal: AbortSignal.timeout(200)
    } as const
    await expect(fetcher.send(step)).rejects.toMatchObject({ refusal: DATA_REQUEST_REFUSAL.Timeout })
  })

  it("sends over plain HTTP only when the operator's own address asks for it (task 12.13)", async () => {
    const stub = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}')
    })
    await new Promise<void>((resolve) => stub.listen(0, LOOPBACK, resolve))
    const url = new URL(`http://${LOOPBACK}:${String((stub.address() as AddressInfo).port)}/usage`)
    const step = { method: 'GET', url, headers: {}, signal: AbortSignal.timeout(2000) } as const

    await expect(
      new HttpsGuardedFetcher({ plainHttp: true, isForbidden: () => false }).send(step)
    ).resolves.toMatchObject({ status: 200 })
    await expect(new HttpsGuardedFetcher({ isForbidden: () => false }).send(step)).rejects.toThrow('not supported')
    await expect(new HttpsGuardedFetcher({ plainHttp: true }).send(step)).rejects.toThrow(DataRequestRefused)
    stub.close()
  })
})
