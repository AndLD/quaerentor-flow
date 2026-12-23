import 'reflect-metadata'
import { NotFoundException } from '@nestjs/common'
import { PERMISSION, runsQueue, stageQueue } from '@quaerentor/contracts'
import { PassingFailure, type QueueDefinition, STAGE } from '@quaerentor/kernel'
import { auditedOf } from '../../src/access/interfaces/audited.js'
import { AdminOperationsModule } from '../../src/admin-operations/admin-operations.module.js'
import { FAILED_JOBS, FailedJobs } from '../../src/admin-operations/application/failed-jobs.js'
import { RUNNER_GROUPS, RunnerGroups } from '../../src/admin-operations/application/runner-groups.js'
import type { RunnerBotRecord, RunnerStore } from '../../src/admin-operations/application/runner-store.js'
import { OperationsController } from '../../src/admin-operations/interfaces/operations.controller.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Bots } from '../../src/bots/index.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { LARGE_LIMITS } from '../support/plans/no-limits.js'
import { MemoryBots } from '../support/memory-bots.js'
import { ownerConfiguration } from '../support/owner-configuration.js'

const BOT = '00000000-0000-4000-8000-0000000000b1'
const RUN = '00000000-0000-4000-8000-0000000000a1'
const OWNER = '00000000-0000-4000-8000-00000000000a'

/** The bots of the service as the move reads them: in memory, with a schedule in the queue it is given. */
const botsOf = (queue = new InMemoryJobQueue()): Bots =>
  new Bots(new MemoryBots(), new BotSchedules(queue), { now: () => new Date(0) }, () => BOT, {
    limitsOf: () => Promise.resolve(LARGE_LIMITS)
  })

const botRecord = (index: number): RunnerBotRecord => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  name: `Bot ${String(index)}`,
  state: index % 2 === 0 ? 'paused' : 'active',
  ownerId: OWNER,
  ownerEmail: 'ann@example.com',
  createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, 100 - index))
})

function storeOf(bots: readonly RunnerBotRecord[] = []): RunnerStore {
  return {
    groups: () => Promise.resolve([{ group: 'web', active: 2, paused: 1 }]),
    botsOf: (_group, after, size) =>
      Promise.resolve(bots.filter((bot) => after === null || bot.createdAt < after.createdAt).slice(0, size))
  }
}

/** A job of a queue that fails for good. */
async function failJob(queue: InMemoryJobQueue, target: QueueDefinition<unknown>, id: string): Promise<void> {
  await queue.consume(target, () => Promise.reject(new PassingFailure('refused')))
  await queue.send({ name: target.name, parse: (value) => value }, { runId: RUN }, { id })
  await queue.runPending()
}

describe('the page of the queues', () => {
  it('lists the failed jobs of every queue with its figures, and asks nothing of a queue that does not answer', async () => {
    const queue = new InMemoryJobQueue()
    await failJob(queue, stageQueue(STAGE.Search, 'web'), 'job-1')
    const failed = new FailedJobs(storeOf(), queue)

    const read = await failed.read()

    expect(read.reachable).toBe(true)
    expect(read.queues.find(({ name }) => name === 'web.search')).toMatchObject({
      failed: 1,
      runners: 1,
      jobs: [{ queue: 'web.search', id: 'job-1', runId: RUN, reason: 'refused' }]
    })
    // The default group has its queues even where no bot is in it
    expect(read.queues.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['default.runs', 'web.runs', 'maintenance'])
    )

    queue.isReachable = () => Promise.resolve(false)
    expect(await failed.read()).toEqual({ reachable: false, queues: [] })
  })

  it('tries all the failed jobs of a queue again, or drops them, and says how many; a queue of no name is no queue', async () => {
    const queue = new InMemoryJobQueue()
    const search = stageQueue(STAGE.Search, 'web')
    await failJob(queue, search, 'job-1')
    await failJob(queue, search, 'job-2')
    const failed = new FailedJobs(storeOf(), queue)

    expect(await failed.retryAll('web.search')).toBe(2)
    expect((await queue.deadLetters(search)).length).toBe(0)
    await queue.runPending()
    expect((await queue.deadLetters(search)).length).toBe(2)
    expect(await failed.dropAll('web.search')).toBe(2)
    expect(await failed.dropAll('web.search')).toBe(0)
    expect(await failed.retryAll('web.search')).toBe(0)
    expect(await failed.retryAll('elsewhere.search')).toBeNull()
    expect(await failed.dropAll('not-a-queue')).toBeNull()
  })
})

describe('the failed jobs that go while they are handled', () => {
  it('counts only the jobs that were still there to take', async () => {
    const queue = new InMemoryJobQueue()
    const search = stageQueue(STAGE.Search, 'web')
    await failJob(queue, search, 'job-1')
    await failJob(queue, search, 'job-2')
    // Another admin took the first while this press went through the list
    queue.retryDeadLetter = (definition, id) => Promise.resolve(id !== 'job-1' && definition.name === search.name)
    queue.dropDeadLetter = (_definition, id) => Promise.resolve(id === 'job-2')
    const failed = new FailedJobs(storeOf(), queue)

    expect(await failed.retryAll('web.search')).toBe(1)
    expect(await failed.dropAll('web.search')).toBe(1)
  })
})

describe('the runner groups', () => {
  it('show each group with its bots by state, its queues and whether a runner takes its runs', async () => {
    const queue = new InMemoryJobQueue()
    await queue.consume(runsQueue('web'), () => Promise.resolve())
    const groups = new RunnerGroups(storeOf(), queue, botsOf())

    const read = await groups.read()

    expect(read.reachable).toBe(true)
    expect(read.groups.map(({ group, up, bots }) => ({ group, up, bots }))).toEqual([
      { group: 'default', up: false, bots: { active: 0, paused: 0 } },
      { group: 'web', up: true, bots: { active: 2, paused: 1 } }
    ])
    expect(read.groups[1]?.queues.map(({ name }) => name)).toEqual([
      'web.runs',
      'web.search',
      'web.writing',
      'web.publishing'
    ])
    expect(read.groups[1]?.queues[0]).toMatchObject({ runners: 1 })
  })

  it('say that every runner is down, and read no queue, while the queue does not answer', async () => {
    const queue = new InMemoryJobQueue()
    await queue.consume(runsQueue('web'), () => Promise.resolve())
    queue.isReachable = () => Promise.resolve(false)

    const read = await new RunnerGroups(storeOf(), queue, botsOf()).read()

    expect(read.reachable).toBe(false)
    expect(read.groups).toMatchObject([
      { group: 'default', up: false, queues: [] },
      { group: 'web', up: false, bots: { active: 2, paused: 1 }, queues: [] }
    ])
  })

  it('page the bots of a group by the newest first, name their owners only for an admin who may see the users, and move a bot', async () => {
    const records = Array.from({ length: 25 }, (_, index) => botRecord(index + 1))
    const bots = botsOf()
    await bots.create(
      { id: OWNER, language: 'en', timeZone: 'UTC' },
      { name: 'News', configuration: ownerConfiguration }
    )
    const groups = new RunnerGroups(storeOf(records), new InMemoryJobQueue(), bots)

    const first = await groups.botsOf('web', {}, true)
    expect(first.bots.length).toBe(20)
    expect(first.bots[0]).toMatchObject({ name: 'Bot 1', owner: { id: OWNER, email: 'ann@example.com' } })
    expect(first.next).not.toBeNull()
    const second = await groups.botsOf('web', { after: first.next ?? undefined }, false)
    expect(second.bots.length).toBe(5)
    expect(second.bots[0]?.owner).toBeNull()
    expect(second.next).toBeNull()

    expect(await groups.move(BOT, 'web')).toEqual({ group: 'web', before: 'default' })
    expect(await groups.move('00000000-0000-4000-8000-0000000000ff', 'web')).toBeNull()
  })
})

describe('the module of the queues and the runner groups', () => {
  it('makes its services over the store of the process', () => {
    const providers = Reflect.getMetadata('providers', AdminOperationsModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const made = (token: symbol): unknown => providers.find((each) => each.provide === token)?.useFactory?.({}, {}, {})

    expect(made(FAILED_JOBS)).toBeInstanceOf(FailedJobs)
    expect(made(RUNNER_GROUPS)).toBeInstanceOf(RunnerGroups)
  })
})

describe('the controller of the queues and the runner groups', () => {
  const controller = (failed: Partial<FailedJobs>, runners: Partial<RunnerGroups>): OperationsController =>
    new OperationsController(failed as FailedJobs, runners as RunnerGroups)

  it('answers 404 for a queue, a group, a bot that is not there, and tells the count of a press', async () => {
    const operations = controller(
      { retryAll: (name) => Promise.resolve(name === 'web.search' ? 3 : null), dropAll: () => Promise.resolve(null) },
      { move: () => Promise.resolve(null), botsOf: () => Promise.resolve({ bots: [], next: null }) }
    )

    await expect(operations.retryAll({ queue: 'web.search' })).resolves.toEqual({ count: 3 })
    await expect(operations.retryAll({ queue: 'other' })).rejects.toThrow(NotFoundException)
    await expect(operations.dropAll({ queue: 'web.search' })).rejects.toThrow(NotFoundException)
    await expect(operations.change('not-a-uuid', { group: 'web' })).rejects.toThrow(NotFoundException)
    await expect(operations.change(BOT, { group: 'web' })).rejects.toThrow(NotFoundException)
    expect(() => operations.bots('Not A Group', {}, [])).toThrow(NotFoundException)
    await expect(operations.bots('web', {}, [PERMISSION.UsersView])).resolves.toEqual({ bots: [], next: null })
  })

  it('answers a read with what the services read, and a move with the group it left', async () => {
    const queues = { reachable: true, queues: [] }
    const groups = { reachable: true, groups: [] }
    const moved = { group: 'web', before: 'default' }
    const operations = controller(
      { read: () => Promise.resolve(queues) },
      {
        read: () => Promise.resolve(groups),
        move: () => Promise.resolve(moved),
        botsOf: () => Promise.resolve({ bots: [], next: null })
      }
    )

    await expect(operations.queues()).resolves.toBe(queues)
    await expect(operations.groups()).resolves.toBe(groups)
    await expect(operations.change(BOT, { group: 'web' })).resolves.toBe(moved)
    // A call with no permissions held, as a test of the route's own makes it, names no owner
    await expect(operations.bots('web', {})).resolves.toEqual({ bots: [], next: null })
  })

  it('tells the audit log what was done to the jobs of a queue or the group of a bot, and nothing when nothing changed', () => {
    const entry = (handler: keyof OperationsController, call: object): unknown =>
      auditedOf((OperationsController.prototype as unknown as Record<string, object>)[handler] as object)?.of({
        params: {},
        body: undefined,
        answer: undefined,
        note: {},
        ...call
      })

    expect(entry('retryAll', { body: { queue: 'web.search' }, answer: { count: 3 } })).toEqual({
      type: 'job',
      id: null,
      change: { queue: 'web.search', count: 3 }
    })
    expect(entry('dropAll', { body: { queue: 'web.search' }, answer: { count: 0 } })).toBeNull()
    expect(entry('change', { params: { botId: BOT }, answer: { group: 'web', before: 'default' } })).toEqual({
      type: 'bot',
      id: BOT,
      change: { group: 'web', before: 'default' }
    })
    expect(entry('change', { params: { botId: BOT }, answer: { group: 'web', before: 'web' } })).toBeNull()
    expect(entry('change', { answer: { group: 'web', before: 'default' } })).toMatchObject({ id: null })
  })
})
