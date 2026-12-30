import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common'
import { FETCHER_PROBLEM, PERMISSION } from '@quaerentor/contracts'
import { type AuditedCall, auditedOf, requiredOf } from '../../../src/access/index.js'
import { AdminFetchingServersModule } from '../../../src/admin-fetching-servers/admin-fetching-servers.module.js'
import {
  FetcherRefusal,
  FETCHING_SERVERS_ADMIN,
  type FetchingServersAdmin,
  FetchingVersionChanged,
  ServerIsBusy,
  SourcesWouldBeUnread
} from '../../../src/admin-fetching-servers/application/fetching-servers-admin.js'
import { fetcherStartCommand } from '../../../src/admin-fetching-servers/application/fetcher-command.js'
import { AdminFetchingServersController } from '../../../src/admin-fetching-servers/interfaces/admin-fetching-servers.controller.js'
import { InMemoryFetcherChecks, InMemoryFetcherLoad } from '../../../src/queue/index.js'

const at = new Date('2026-12-30T10:00:00Z')

/** A service that fails each call with the error the test gives it. */
const failing = (error: unknown): AdminFetchingServersController =>
  new AdminFetchingServersController({
    add: () => Promise.reject(error instanceof Error ? error : new Error(String(error)))
  } as unknown as FetchingServersAdmin)

describe('the fetching servers of the admin area, as the API`s routes', () => {
  it.each([[undefined], ['redis://localhost:9']])(
    'builds the service from the database, the key and a Redis of %s',
    (redis) => {
      const providers = Reflect.getMetadata('providers', AdminFetchingServersModule) as {
        provide: unknown
        useFactory?: (...services: unknown[]) => unknown
      }[]
      const provider = providers.find((each) => each.provide === FETCHING_SERVERS_ADMIN)
      const made = provider?.useFactory?.({}, null, { now: () => at }, redis)
      expect(made).toBeDefined()
    }
  )

  it('names the one permission of every route, which the roles hold only by their own saying', () => {
    for (const name of ['list', 'add', 'save', 'check', 'pause', 'secret', 'remove'] as const) {
      expect(
        requiredOf(AdminFetchingServersController, Reflect.get(AdminFetchingServersController.prototype, name))
      ).toEqual([PERMISSION.FetchersManage])
    }
  })

  it('answers each refusal of the service as its status and code, with the reason as the message', async () => {
    const answer = async (error: unknown): Promise<unknown> => {
      try {
        await failing(error).add({ name: 'second', address: 'http://second:3003', publicAddress: 'x' })
      } catch (failure) {
        return failure
      }
      return undefined
    }
    const refused = await answer(new FetcherRefusal(FETCHER_PROBLEM.AddressMain))
    expect(refused).toBeInstanceOf(UnprocessableEntityException)
    expect((refused as UnprocessableEntityException).getResponse()).toMatchObject({
      code: 'fetcher_refused',
      message: 'address-main'
    })
    expect(await answer(new FetcherRefusal(FETCHER_PROBLEM.NoSuchServer))).toBeInstanceOf(NotFoundException)
    expect(await answer(new FetchingVersionChanged(4))).toBeInstanceOf(ConflictException)
    const unread = await answer(new SourcesWouldBeUnread(['feeds']))
    expect((unread as ConflictException).getResponse()).toMatchObject({ code: 'fetching_unread' })
    const busy = await answer(new ServerIsBusy(2))
    expect((busy as ConflictException).getResponse()).toMatchObject({ code: 'fetching_busy' })
    const other = new Error('a bug')
    expect(await answer(other)).toBe(other)
  })

  it('answers 404 for a name that cannot be a server, and lets the main server`s name through to be refused with its reason', () => {
    const calls: string[] = []
    const controller = new AdminFetchingServersController({
      check: (name: string) => {
        calls.push(name)
        return Promise.resolve({})
      }
    } as unknown as FetchingServersAdmin)

    expect(() => controller.check('A b', { trustNewCertificate: false })).toThrow(NotFoundException)
    void controller.check('main', { trustNewCertificate: false })
    expect(calls).toEqual(['main'])
  })

  it('tells the audit log the name and what was asked, never a secret nor the address the server is asked on', () => {
    const entry = (handler: string, rest: Partial<AuditedCall>): unknown => {
      const audit = auditedOf(
        (AdminFetchingServersController.prototype as unknown as Record<string, object>)[handler] as object
      )
      return (
        audit && {
          action: audit.action,
          ...(audit.of({ params: {}, body: undefined, ...rest } as AuditedCall) as object)
        }
      )
    }

    expect(
      entry('add', {
        body: { name: 'second', address: 'http://second:3003', publicAddress: '203.0.113.9' },
        answer: { secret: 'never-in-the-log' }
      })
    ).toEqual({
      action: 'fetcher.add',
      type: 'fetching_server',
      id: 'second',
      change: { name: 'second', publicAddress: '203.0.113.9' }
    })
    expect(entry('secret', { params: { name: 'second' }, answer: { secret: 'never-in-the-log' } })).toEqual({
      action: 'fetcher.secret',
      type: 'fetching_server',
      id: 'second'
    })
    expect(entry('save', { body: { readAtVersion: 3, rules: { main: { kind: 'all' } } } })).toEqual({
      action: 'fetcher.reads',
      type: 'fetching_server',
      id: null,
      change: { rules: { main: { kind: 'all' } } }
    })
    expect(entry('pause', { params: { name: 'second' }, body: { paused: true, confirmed: true } })).toMatchObject({
      action: 'fetcher.pause',
      id: 'second',
      change: { paused: true, confirmed: true }
    })
    expect(entry('check', { params: { name: 'second' }, body: { trustNewCertificate: false } })).toMatchObject({
      action: 'fetcher.check'
    })
    expect(entry('remove', { params: { name: 'second' }, body: { withoutWaiting: false } })).toMatchObject({
      action: 'fetcher.remove'
    })
  })
})

describe('the command that starts a fetching server', () => {
  it('writes the secret into the file of the profile on the network of the compose file, and starts the profile', () => {
    const command = fetcherStartCommand('http://fetcher:3003', 'abc')
    expect(command).toContain("FETCHER_SECRET=%s\\n' 'abc' > deploy/service/.env.fetcher")
    expect(command).toContain('--profile fetcher up -d fetcher')
  })

  it('runs the runner`s image with the secret, the port and the certificate on another machine', () => {
    const command = fetcherStartCommand('https://fetch.example.org:8443', 'abc')
    expect(command).toContain('-p 8443:8443')
    expect(command).toContain("FETCHER_SECRET='abc'")
    expect(command).toContain('FETCHER_TLS_CERT_FILE=/tls/cert.pem')
    expect(command).toContain('apps/runner/dist/fetcher-main.js')
    expect(fetcherStartCommand('https://fetch.example.org', 'abc')).toContain('-p 443:443')
  })
})

describe('the links of the fetching servers within one process', () => {
  it('says no runner for a check when none serves, and hands it to the one that does until it stops', async () => {
    const checks = new InMemoryFetcherChecks()
    expect(await checks.ask({ name: 'a', trustNewCertificate: false })).toEqual({ outcome: 'no-runner' })

    const serving = checks.serve((ask) => Promise.resolve({ outcome: 'ok', detail: ask.name }))
    expect(await checks.ask({ name: 'a', trustNewCertificate: false })).toEqual({ outcome: 'ok', detail: 'a' })
    await serving.stop()
    expect(await checks.ask({ name: 'a', trustNewCertificate: false })).toEqual({ outcome: 'no-runner' })
  })

  it('keeps what a process holds open for each server, and none that ended', async () => {
    const load = new InMemoryFetcherLoad()
    load.record('a', 2)
    load.record('b', 1)
    load.record('b', 0)
    expect(await load.all()).toEqual(new Map([['a', 2]]))
  })
})

describe('what the routes hand to the service', () => {
  it('hands the name, the body and the flags of each route to the service, and answers what it answers', async () => {
    const calls: unknown[][] = []
    const record =
      (name: string) =>
      (...args: unknown[]): Promise<string> => {
        calls.push([name, ...args])
        return Promise.resolve(name)
      }
    const controller = new AdminFetchingServersController({
      view: record('view'),
      add: record('add'),
      saveRules: record('saveRules'),
      check: record('check'),
      pause: record('pause'),
      replaceSecret: record('replaceSecret'),
      remove: record('remove')
    } as unknown as FetchingServersAdmin)

    expect(await controller.list()).toBe('view')
    expect(await controller.add({ name: 'a', address: 'http://a:1', publicAddress: 'x' })).toBe('add')
    expect(await controller.save({ readAtVersion: 2, rules: {} })).toBe('saveRules')
    expect(await controller.check('a', { trustNewCertificate: true })).toBe('check')
    expect(await controller.pause('a', { paused: true, confirmed: true })).toBe('pause')
    expect(await controller.secret('a')).toBe('replaceSecret')
    expect(await controller.remove('a', { withoutWaiting: true })).toBe('remove')

    expect(calls).toEqual([
      ['view'],
      ['add', { name: 'a', address: 'http://a:1', publicAddress: 'x' }],
      ['saveRules', { readAtVersion: 2, rules: {} }],
      ['check', 'a', true],
      ['pause', 'a', true, true],
      ['replaceSecret', 'a'],
      ['remove', 'a', true]
    ])
  })
})

describe('the start command, where the compose service is not the one that the address names', () => {
  it('says so when the host is not the service`s, and starts it without a word when it is', () => {
    expect(fetcherStartCommand('http://other:3003', 'abc')).toContain('# The compose service is named fetcher')
    expect(fetcherStartCommand('http://fetcher', 'abc')).not.toContain('# The compose service')
    expect(fetcherStartCommand('http://fetcher:9999', 'abc')).toContain('# The compose service')
  })

  it('does not take away the handler of another runner when one that was replaced stops', async () => {
    const checks = new InMemoryFetcherChecks()
    const first = checks.serve(() => Promise.resolve({ outcome: 'ok' }))
    const second = checks.serve(() => Promise.resolve({ outcome: 'no-answer' }))
    await first.stop()
    expect((await checks.ask({ name: 'a', trustNewCertificate: false })).outcome).toBe('no-answer')
    await second.stop()
  })
})
