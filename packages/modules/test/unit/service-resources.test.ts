import { jest } from '@jest/globals'
import { AUDIT_ACTION, AUDIT_TARGET, serviceWatchQueue } from '@quaerentor/contracts'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { AdminDashboardModule } from '../../src/admin-dashboard/admin-dashboard.module.js'
import { SERVICE_RESOURCES, ServiceResourcesOfAdmin } from '../../src/admin-dashboard/application/service-resources.js'
import { ServiceResourcesController } from '../../src/admin-dashboard/interfaces/service-resources.controller.js'
import { BotIdeasModule } from '../../src/bot-ideas/bot-ideas.module.js'
import { BOT_IDEAS } from '../../src/bot-ideas/application/bot-ideas.js'
import { createLogger } from '../../src/logging/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { DEFAULT_TEST_RUN_LIMITS } from '../../src/runs/index.js'
import { TOPIC_GATE } from '../../src/runs/index.js'
import { SERVICE_WATCH, ServiceWatch } from '../../src/service-watch/application/service-watch.js'
import { ServiceWatchConsumer } from '../../src/service-watch/interfaces/service-watch.consumer.js'
import { ServiceWatchModule } from '../../src/service-watch/service-watch.module.js'
import { TopicGateModule } from '../../src/test-mode/test-mode.module.js'
import { MemoryServiceKeys } from '../support/memory-service-keys.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { FakeCipher } from '../support/fake-cipher.js'

const NOW = new Date('2026-12-21T12:00:00Z')
const clock = { now: () => NOW }
const log = createLogger({ service: 'api', level: 'silent' })

type Factory = (...services: unknown[]) => unknown
const factoryOf = (module: object, token: symbol): Factory =>
  (Reflect.getMetadata('providers', module) as { provide: symbol; useFactory: Factory }[]).find(
    ({ provide }) => provide === token
  )?.useFactory as Factory

/** A store that holds no limits of an admin's, and keeps what is saved. */
const limitsStore = (saved: unknown[] = []): object => ({
  testModeLimits: {
    findUnique: () => Promise.resolve(null),
    upsert: (change: unknown) => Promise.resolve(void saved.push(change))
  }
})

describe('the routes of the service’s resources', () => {
  const done = { done: true }
  const controllerOf = (found: boolean): ServiceResourcesController =>
    new ServiceResourcesController({
      read: () => Promise.resolve('figures'),
      withdraw: () => Promise.resolve(found),
      restore: () => Promise.resolve(found),
      changeLimits: () => Promise.resolve()
    } as unknown as ServiceResourcesOfAdmin)

  it('reads, acts on a key that is there and answers 404 for one that is not', async () => {
    const controller = controllerOf(true)

    expect(await controller.read()).toBe('figures')
    expect(await controller.withdraw('k')).toEqual(done)
    expect(await controller.restore('k')).toEqual(done)
    expect(await controller.changeLimits(DEFAULT_TEST_RUN_LIMITS)).toEqual(done)
    await expect(controllerOf(false).withdraw('k')).rejects.toThrow('No such key')
    await expect(controllerOf(false).restore('k')).rejects.toThrow('No such key')
  })

  it('names each action for the audit log with what it was done to', () => {
    const handlers = ServiceResourcesController.prototype
    const audit = (handler: 'withdraw' | 'restore' | 'changeLimits'): ReturnType<typeof auditedOf> =>
      auditedOf(Reflect.get(handlers, handler))
    const call = { params: { keyId: 'k' }, body: DEFAULT_TEST_RUN_LIMITS, answer: undefined, note: {} }

    expect(audit('withdraw')?.action).toBe(AUDIT_ACTION.ServiceKeyWithdraw)
    expect(audit('withdraw')?.of(call)).toEqual({ type: AUDIT_TARGET.ServiceKey, id: 'k' })
    expect(audit('restore')?.action).toBe(AUDIT_ACTION.ServiceKeyRestore)
    expect(audit('restore')?.of({ ...call, params: {} })).toEqual({ type: AUDIT_TARGET.ServiceKey, id: '' })
    expect(audit('changeLimits')?.of(call)).toEqual({
      type: AUDIT_TARGET.TestMode,
      id: 'limits',
      change: DEFAULT_TEST_RUN_LIMITS
    })
  })

  it('is made from the services of the process, with the limits read from and saved in the store', async () => {
    const saved: unknown[] = []
    const resources = factoryOf(AdminDashboardModule, SERVICE_RESOURCES)(
      limitsStore(saved),
      { pauseAfterFailures: 3, testRuns: DEFAULT_TEST_RUN_LIMITS },
      clock
    ) as ServiceResourcesOfAdmin
    const limits = (resources as unknown as { limits: { read: () => Promise<unknown> } }).limits

    expect(resources).toBeInstanceOf(ServiceResourcesOfAdmin)
    expect(await limits.read()).toEqual(DEFAULT_TEST_RUN_LIMITS)
    await resources.changeLimits(DEFAULT_TEST_RUN_LIMITS)
    expect(saved).toHaveLength(1)
  })

  it('reads the keys and the bot with their checks, and the figures of a service with none', async () => {
    const keys = new MemoryServiceKeys()
    await keys.add({
      id: 'k',
      provider: 'gemini',
      label: 'one',
      record: 'r',
      hint: 'h',
      fingerprint: 'f',
      keyId: 'i',
      cap: 5,
      prices: { inputPerMillionTokens: 0, outputPerMillionTokens: 0, perRequest: 0 },
      createdAt: NOW
    })
    const bot = { okAt: NOW.toISOString(), badAt: null, reason: null }
    const resources = new ServiceResourcesOfAdmin(
      keys,
      {
        checks: () => Promise.resolve(new Map([['telegram-bot', bot]])),
        testRunsSince: () => Promise.resolve([]),
        signUpsSince: () => Promise.resolve([])
      },
      { read: () => Promise.resolve(DEFAULT_TEST_RUN_LIMITS), save: () => Promise.resolve() },
      clock
    )

    const read = await resources.read()

    expect(read.bot).toEqual(bot)
    expect(read.keys).toMatchObject([{ id: 'k', period: '2026-12-21', left: 5, check: { okAt: null }, endsOn: null }])
  })
})

describe('the runner’s watch as a module', () => {
  const services = (token: string): unknown[] => [
    {},
    new FakeCipher(),
    'https://api.tavily.com',
    { apiUrl: 'https://generativelanguage.googleapis.com' },
    { token, apiUrl: 'https://api.telegram.org' },
    new RecordingNotifier(),
    new InMemoryJobQueue(),
    clock,
    log
  ]

  it('is made with the bot where the runner has its token, and without it where it has none', () => {
    const made = factoryOf(ServiceWatchModule, SERVICE_WATCH)
    const botOf = (watch: unknown): unknown => (watch as { bot: unknown }).bot

    expect(made(...services('123:token'))).toBeInstanceOf(ServiceWatch)
    expect(botOf(made(...services('123:token')))).not.toBeNull()
    expect(botOf(made(...services('')))).toBeNull()
  })

  it('keeps its schedule and looks when the queue asks', async () => {
    const queue = new InMemoryJobQueue()
    const watch = {
      schedule: jest.fn(() => Promise.resolve()),
      look: jest.fn(() => Promise.resolve()),
      sweepDigests: jest.fn(() => Promise.resolve())
    }
    await new ServiceWatchConsumer(queue, watch as unknown as ServiceWatch).onApplicationBootstrap()

    await queue.send(serviceWatchQueue, { task: 'look' }, { id: 'now' })
    await queue.runPending()

    await queue.send(serviceWatchQueue, { task: 'digests' }, { id: 'sweep' })
    await queue.runPending()

    expect(watch.schedule).toHaveBeenCalled()
    expect(watch.look).toHaveBeenCalledTimes(1)
    expect(watch.sweepDigests).toHaveBeenCalledTimes(1)
  })
})

describe('the limits that the other modules read at each use', () => {
  const settings = { pauseAfterFailures: 3, testRuns: DEFAULT_TEST_RUN_LIMITS }

  it('are the admin’s where one set them, for the ideas and for the judgements of the topics', async () => {
    const ideas = factoryOf(BotIdeasModule, BOT_IDEAS)(limitsStore(), {}, {}, {}, {}, settings, clock)
    const gate = factoryOf(TopicGateModule, TOPIC_GATE)(limitsStore(), {}, {}, settings, clock, log)

    await expect((ideas as { limits: () => Promise<unknown> }).limits()).resolves.toEqual(DEFAULT_TEST_RUN_LIMITS)
    await expect((gate as { perUserADay: () => Promise<number> }).perUserADay()).resolves.toBe(
      DEFAULT_TEST_RUN_LIMITS.judgementsPerUserADay
    )
  })
})
