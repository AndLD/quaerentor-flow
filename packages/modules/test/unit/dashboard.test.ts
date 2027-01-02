import { totalmem } from 'node:os'
import { jest } from '@jest/globals'
import { NotFoundException } from '@nestjs/common'
import * as contracts from '@quaerentor/contracts'
import { runsQueue, stageQueue } from '@quaerentor/contracts'
import { PassingFailure, type QueueDefinition, STAGE } from '@quaerentor/kernel'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { ADMIN_WATCH, AdminWatch } from '../../src/admin-dashboard/application/admin-watch.js'
import { AdminDashboardModule } from '../../src/admin-dashboard/admin-dashboard.module.js'
import { Dashboard, DASHBOARD, DATABASE_STORAGE_LIMIT_BYTES } from '../../src/admin-dashboard/application/dashboard.js'
import type { DashboardStore } from '../../src/admin-dashboard/application/dashboard-store.js'
import { NodeMachine } from '../../src/admin-dashboard/infrastructure/node-machine.js'
import { DashboardController } from '../../src/admin-dashboard/interfaces/dashboard.controller.js'
import { RESOURCE_SAMPLER, ResourceSampler } from '../../src/admin-dashboard/application/resource-sampler.js'
import { USAGE_HISTORY, UsageHistory } from '../../src/admin-dashboard/application/usage-history.js'
import { InMemoryJobQueue, InMemoryResourceSamples } from '../../src/queue/index.js'

const historyOf = (queue: InMemoryJobQueue): UsageHistory =>
  new UsageHistory(new InMemoryResourceSamples(), queue, new NodeMachine(), { now: () => new Date() })

const now = new Date('2026-12-19T10:00:00Z')
const failure = {
  runId: '00000000-0000-4000-8000-0000000000a1',
  botId: '00000000-0000-4000-8000-0000000000b1',
  botName: 'News',
  ownerEmail: 'ann@example.com',
  state: 'failed' as const,
  error: 'no sources',
  at: now
}

function setUp({ reachable = true } = {}): {
  dashboard: Dashboard
  queue: InMemoryJobQueue
  asked: Date[]
} {
  const asked: Date[] = []
  const store: DashboardStore = {
    runsSince: (since) => {
      asked.push(since)
      return Promise.resolve({ total: 3, failed: 1, failures: [failure] })
    },
    runnerGroups: () => Promise.resolve(['web']),
    databaseBytes: () => Promise.resolve(5_000_000),
    userCapReached: () => Promise.resolve(false),
    emailRates: () => Promise.resolve({ sent: 0, bounced: 0, complained: 0 })
  }
  const queue = new InMemoryJobQueue()
  queue.isReachable = () => Promise.resolve(reachable)
  const machine = {
    memory: () => Promise.resolve({ used: 1, limit: 2 }),
    disk: () => Promise.resolve({ used: 3, limit: 4 })
  }
  return {
    dashboard: new Dashboard(
      store,
      queue,
      machine,
      { now: () => now },
      { refusals: () => Promise.resolve({ counts: [], reports: [] }) }
    ),
    queue,
    asked
  }
}

/** A job of the search queue of the default group that fails for good. */
async function deadJob(queue: InMemoryJobQueue, id: string, payload: unknown): Promise<void> {
  const search = stageQueue(STAGE.Search)
  await queue.consume(search, () => Promise.reject(new PassingFailure('x'.repeat(600))))
  await queue.send({ name: search.name, parse: (value) => value }, payload, { id })
  await queue.runPending()
}

describe('the dashboard of the service', () => {
  it("reads today's runs from the start of the day, each group's queues and runner, and the use of the resources", async () => {
    const { dashboard, queue, asked } = setUp()
    await queue.consume(runsQueue('web'), () => Promise.resolve())
    await deadJob(queue, 'job-1', { runId: failure.runId })

    const read = await dashboard.read()

    expect(asked).toEqual([new Date('2026-12-18T22:00:00Z')])
    expect(read.services).toEqual([
      { service: 'api', group: null, up: true },
      { service: 'database', group: null, up: true },
      { service: 'queue', group: null, up: true },
      { service: 'runner', group: 'default', up: false },
      { service: 'runner', group: 'web', up: true }
    ])
    expect(read.runs).toEqual({ total: 3, failed: 1, failures: [{ ...failure, at: now.toISOString() }] })
    expect(read.queues.map(({ name }) => name)).toEqual([
      'default.runs',
      'default.search',
      'default.writing',
      'default.publishing',
      'default.test-posts',
      'web.runs',
      'web.search',
      'web.writing',
      'web.publishing',
      'web.test-posts',
      'maintenance',
      'library',
      'account-erasure',
      'alarms',
      'admin-watch',
      'service-watch',
      'test-waits',
      'setup-reminders',
      'bot-ideas',
      'notify',
      'emails',
      'bot-invitation-emails',
      'chat-notices',
      'billing',
      'support'
    ])
    expect(read.queues.find(({ name }) => name === 'default.search')).toMatchObject({ failed: 1, waiting: 0 })
    // How many runners take a queue is told for each, so that the page can say which one nothing takes
    expect(read.queues.find(({ name }) => name === 'default.search')?.runners).toBe(1)
    expect(read.queues.find(({ name }) => name === 'web.runs')?.runners).toBe(1)
    expect(read.queues.find(({ name }) => name === 'web.search')?.runners).toBe(0)
    expect(read.deadLetters).toEqual([
      {
        queue: 'default.search',
        id: 'job-1',
        botId: null,
        runId: failure.runId,
        reason: 'x'.repeat(500),
        failedAt: expect.any(String) as string
      }
    ])
    expect(read.usage).toEqual([
      { resource: 'databaseStorage', used: 5_000_000, limit: DATABASE_STORAGE_LIMIT_BYTES },
      { resource: 'queueMemory', used: 0, limit: null },
      { resource: 'memory', used: 1, limit: 2 },
      { resource: 'disk', used: 3, limit: 4 }
    ])
  })

  it('shows a dead letter whose queue keeps no time of the failure', async () => {
    const { dashboard, queue } = setUp()
    queue.deadLetters = (definition) =>
      Promise.resolve(definition.name === 'maintenance' ? [{ id: 'old', payload: {}, reason: 'gone' }] : [])

    expect((await dashboard.read()).deadLetters).toMatchObject([{ id: 'old', failedAt: null }])
  })

  it('asks a queue server that does not answer for nothing, and shows its runners down', async () => {
    const read = await setUp({ reachable: false }).dashboard.read()

    expect(read.services.filter(({ up }) => !up).map(({ service }) => service)).toEqual(['queue', 'runner', 'runner'])
    expect([read.queues, read.deadLetters]).toEqual([[], []])
    expect(read.usage.map(({ resource }) => resource)).toEqual(['databaseStorage', 'memory', 'disk'])
  })

  it('retries and drops a dead letter of a queue of the service alone, and answers 404 else', async () => {
    const { dashboard, queue } = setUp()
    const controller = new DashboardController(dashboard, historyOf(queue))
    await deadJob(queue, 'job-1', 'anything')
    await deadJob(queue, 'job-2', null)
    // A payload that names nothing is shown with no bot and no run
    expect((await dashboard.read()).deadLetters).toMatchObject([
      { id: 'job-2', botId: null, runId: null },
      { id: 'job-1', botId: null, runId: null }
    ])

    await expect(controller.retry({ queue: 'default.search', id: 'job-1' })).resolves.toEqual({ done: true })
    await expect(controller.drop({ queue: 'default.search', id: 'job-2' })).resolves.toEqual({ done: true })
    expect(await queue.counts(stageQueue(STAGE.Search))).toMatchObject({ waiting: 1, failed: 0 })
    for (const body of [
      { queue: 'default.search', id: 'job-2' },
      { queue: 'somebody.else', id: 'job-1' }
    ]) {
      await expect(controller.retry(body)).rejects.toBeInstanceOf(NotFoundException)
      await expect(controller.drop(body)).rejects.toBeInstanceOf(NotFoundException)
    }
    await expect(controller.read()).resolves.toMatchObject({ runs: { total: 3 } })
  })

  it('names the users of the reported refusals to an admin who may see the users alone', async () => {
    const report = { userId: 'ann', kind: 'sales', reportedAt: '2026-12-19T11:00:00.000Z' }
    const read = { topicRefusals: { counts: [], reports: [report] } } as unknown as contracts.AdminDashboard
    const controller = new DashboardController(
      { read: () => Promise.resolve(read) } as unknown as Dashboard,
      historyOf(new InMemoryJobQueue())
    )

    expect((await controller.read([contracts.PERMISSION.DashboardView])).topicRefusals.reports[0]?.userId).toBeNull()
    expect((await controller.read([contracts.PERMISSION.UsersView])).topicRefusals.reports[0]?.userId).toBe('ann')
  })

  it('tells the audit log of a retry and a drop: the job and its queue', () => {
    const handlers = DashboardController.prototype as unknown as Record<'retry' | 'drop', object>
    for (const [handler, action] of [
      ['retry', 'queue.retry_job'],
      ['drop', 'queue.drop_job']
    ] as const) {
      const audit = auditedOf(handlers[handler])
      expect(audit?.action).toBe(action)
      const body = { queue: 'default.search', id: 'job-1' }
      expect(audit?.of({ params: {}, body, answer: undefined, note: {} })).toEqual({
        type: 'job',
        id: 'job-1',
        change: { queue: 'default.search' }
      })
    }
  })

  it('is made over the store by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', AdminDashboardModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === DASHBOARD)

    expect(provider?.useFactory?.({}, {}, {})).toBeInstanceOf(Dashboard)
    expect(providers.find((each) => each.provide === ADMIN_WATCH)?.useFactory?.({}, {}, {})).toBeInstanceOf(AdminWatch)
    expect(
      providers.find((each) => each.provide === RESOURCE_SAMPLER)?.useFactory?.({}, {}, {}, {}, {})
    ).toBeInstanceOf(ResourceSampler)
    expect(providers.find((each) => each.provide === USAGE_HISTORY)?.useFactory?.({}, {}, {})).toBeInstanceOf(
      UsageHistory
    )
  })
})

describe('the server of the process', () => {
  it('tells how much of its memory and disk is used', async () => {
    const machine = new NodeMachine()
    for (const { used, limit } of [await machine.memory(), await machine.disk()]) {
      expect(used).toBeGreaterThanOrEqual(0)
      expect(limit).toBeGreaterThan(used)
    }
  })

  it("tells the server's free memory, not the room left under the process's own limit", async () => {
    const megabytes = (count: number): number => count * 1024 * 1024
    // A container limited to 384 MB, as the API's: its own room is a fraction of what the server has free
    const limited = jest.spyOn(process, 'availableMemory').mockReturnValue(megabytes(250))
    const machine = new NodeMachine({ total: () => megabytes(5915), available: () => megabytes(4805) })

    await expect(machine.memory()).resolves.toEqual({ used: megabytes(1110), limit: megabytes(5915) })
    limited.mockRestore()
  })

  it('reads the whole server by default', async () => {
    const limited = jest.spyOn(process, 'availableMemory').mockReturnValue(1)
    const { used, limit } = await new NodeMachine().memory()

    // Under such a limit all but one byte would be used
    expect(limit).toBe(totalmem())
    expect(used).toBeLessThan(limit - 1)
    limited.mockRestore()
  })
})

describe('the queues of the dashboard', () => {
  it('holds every queue that the contracts export', async () => {
    const group = 'web'
    // A queue that is a factory of a group's queues is named here; a new one fails the test until it is
    const factories: Record<string, () => QueueDefinition<unknown>[]> = {
      runsQueue: () => [contracts.runsQueue(group)],
      stageQueue: () =>
        [STAGE.Search, STAGE.Writing, STAGE.Publishing].map((stage) => contracts.stageQueue(stage, group)),
      testPostQueue: () => [contracts.testPostQueue(group)]
    }
    const declared = Object.entries(contracts)
      .filter(([exported]) => exported.endsWith('Queue'))
      .flatMap(([exported, value]) =>
        typeof value === 'function' ? (factories[exported]?.() ?? [{ name: exported }]) : [value as { name: string }]
      )
    const { dashboard } = setUp()

    const shown = (await dashboard.read()).queues.map(({ name }) => name)

    expect(declared.length).toBeGreaterThan(Object.keys(factories).length)
    expect(shown).toEqual(expect.arrayContaining(declared.map(({ name }) => name)))
  })
})
