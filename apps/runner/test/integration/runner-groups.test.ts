import type { INestApplicationContext } from '@nestjs/common'
import { runsQueue, stageQueue } from '@quaerentor/contracts'
import {
  DEFAULT_RUNNER_GROUP,
  STAGE,
  type ConsumeOptions,
  type Delivery,
  type QueueDefinition
} from '@quaerentor/kernel'
import { BOTS, type Bots } from '@quaerentor/modules/bots'
import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'
import { BullMqJobQueue } from '@quaerentor/modules/queue'
import { RUNS, type Runs } from '@quaerentor/modules/runs'
import { createdBot } from '../../../../packages/modules/test/support/plans/created-bot.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { ownerConfiguration } from '../../../../packages/modules/test/support/owner-configuration.js'
import { createRunner } from '../../src/create-runner.js'
import { testServices } from '../support/services.js'

// Record 0002's runner groups: two runners of two groups, with the store and the queue's Redis between them as on two hosts, each take
// only the jobs of the bots of their group. Needs Docker (the runner's PostgreSQL and Redis containers).

const ANN = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  language: 'uk',
  timeZone: 'Europe/Kyiv',
  createdAt: new Date(0)
}
const EAST = 'east'
const WEST = 'west'

/** The queue of one runner, which keeps the names of the queues it consumes. */
class WatchedQueue extends BullMqJobQueue {
  readonly consumed: string[] = []

  override consume<Payload>(
    queue: QueueDefinition<Payload>,
    handle: (delivery: Delivery<Payload>) => Promise<void>,
    options?: ConsumeOptions
  ): Promise<void> {
    this.consumed.push(queue.name)
    return super.consume(queue, handle, options)
  }
}

/** Waits until `check` holds, asking every 100 ms, for at most 20 s. */
async function eventually(check: () => Promise<boolean>): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('the runners did not get there in time')
}

describe('the runner groups', () => {
  let database: Database
  let drop: () => Promise<void>
  const queues: WatchedQueue[] = []
  const runners: INestApplicationContext[] = []

  const startRunner = async (runnerGroup: string): Promise<WatchedQueue> => {
    const queue = new WatchedQueue(process.env['TEST_REDIS_URL'] ?? '', 'groups')
    queues.push(queue)
    runners.push(await createRunner({ logger: false }, testServices({ database, queue, runnerGroup })))
    return queue
  }

  /** A bot of Ann's in a group (a group is set by an admin, not by the bot's creation). */
  const botIn = async (runner: INestApplicationContext, runnerGroup: string): Promise<string> => {
    const id = await createdBot(runner.get<Bots>(BOTS), ANN, { name: runnerGroup, configuration: ownerConfiguration })
    await database.bot.update({ where: { id }, data: { runnerGroup } })
    return id
  }

  const stateOf = async (botId: string): Promise<string> =>
    (await database.run.findFirstOrThrow({ where: { botId } })).state

  beforeAll(async () => {
    const server = process.env['TEST_POSTGRES_URL'] ?? ''
    const admin = createDatabase(server)
    await admin.$executeRawUnsafe('drop database if exists runner_groups with (force)')
    await admin.$executeRawUnsafe('create database runner_groups')
    const url = new URL(server)
    url.pathname = '/runner_groups'
    await migrateDatabase(url.toString())
    database = createDatabase(url.toString())
    drop = async () => {
      await database.$disconnect()
      await admin.$executeRawUnsafe('drop database runner_groups with (force)')
      await admin.$disconnect()
    }
    await database.user.create({
      data: { id: ANN.id, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: ANN.createdAt }
    })
    await raiseLimits(database, ANN.id)
  })

  afterAll(async () => {
    await Promise.all(runners.map((runner) => runner.close()))
    await Promise.all(queues.map((queue) => queue.close()))
    await drop()
  })

  it("takes only the jobs of its group's bots: each of two runners moves its own bot's run and leaves the others", async () => {
    const east = await startRunner(EAST)
    const west = await startRunner(WEST)
    expect(east.consumed).toEqual(
      expect.arrayContaining([
        runsQueue(EAST).name,
        ...[STAGE.Search, STAGE.Writing, STAGE.Publishing].map((stage) => stageQueue(stage, EAST).name)
      ])
    )
    expect(
      east.consumed.some((name) => name.startsWith(`${WEST}.`) || name.startsWith(`${DEFAULT_RUNNER_GROUP}.`))
    ).toBe(false)
    expect(
      west.consumed.some((name) => name.startsWith(`${EAST}.`) || name.startsWith(`${DEFAULT_RUNNER_GROUP}.`))
    ).toBe(false)
    expect(west.consumed).toContain(stageQueue(STAGE.Search, WEST).name)

    const [eastBot, westBot, otherBot] = [
      await botIn(runners[0] as INestApplicationContext, EAST),
      await botIn(runners[1] as INestApplicationContext, WEST),
      await botIn(runners[0] as INestApplicationContext, 'north')
    ]
    for (const botId of [eastBot, westBot, otherBot]) {
      expect((await (runners[0] as INestApplicationContext).get<Runs>(RUNS).runNow(ANN, botId)).ok).toBe(true)
    }

    // The runs of the two groups with a runner leave the queue (the search stage ends them: no key of Tavily is set)
    await eventually(async () => (await stateOf(eastBot)) !== 'queued' && (await stateOf(westBot)) !== 'queued')
    // Nobody runs `north`: its run waits for a runner of its group
    expect(await stateOf(otherBot)).toBe('queued')
    expect(await east.deadLetters(stageQueue(STAGE.Search, 'north'))).toEqual([])
  })
})
