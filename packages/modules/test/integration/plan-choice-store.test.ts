import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PAUSE_REASON } from '@quaerentor/contracts'
import { type Notice } from '@quaerentor/kernel'
import { PlanChoices } from '../../src/billing/application/plan-choices.js'
import { followPlan } from '../../src/billing/infrastructure/plan-sources.js'
import { PrismaPlanChoiceStore } from '../../src/billing/infrastructure/prisma-plan-choice-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { withoutRests } from '../../src/bots/domain/plan-rests.js'
import type { Limits } from '../../src/plans/index.js'
import { createTestDatabase } from './support/test-database.js'
import { BotSchedules } from '../../src/bots/application/bot-schedules.js'
import { Bots, type BotOwner } from '../../src/bots/index.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { largeLimits } from '../support/plans/no-limits.js'
import { RecordingQueue } from '../support/memory-runs.js'

const FREE = { bots: 1, topicsPerBot: 2, fixedItemsPerBot: 0, guestsPerBot: 1 } as Limits
const PRO = { bots: 5, topicsPerBot: 12, fixedItemsPerBot: 5, guestsPerBot: 10 } as Limits

describe('what stays active when a plan shrinks, over PostgreSQL (task 17.9)', () => {
  let database: Database
  let drop: () => Promise<void>
  let choices: PlanChoices
  let store: PrismaPlanChoiceStore
  const now = new Date('2027-01-20T12:00:00Z')
  const told: { userId: string; notice: Notice }[] = []
  const synced: string[] = []
  const limitsOf = async (userId: string): Promise<Limits> => {
    const row = await database.user.findUnique({ where: { id: userId }, select: { plan: true } })
    return row?.plan === 'pro' ? PRO : FREE
  }

  const user = async (plan = 'free'): Promise<string> => {
    const id = randomUUID()
    await database.user.create({
      // A plan written by hand is held with no test of the page of test payments (17.15), so both columns say it
      data: {
        id,
        email: `${id}@example.com`,
        language: 'en',
        timeZone: 'Europe/Kyiv',
        createdAt: now,
        plan,
        planWithoutTests: plan
      }
    })
    return id
  }

  /** A bot with three topics, the first with two fixed items, made on a day: the older the day, the older the bot. */
  const bot = async (
    userId: string,
    day: number,
    state: 'active' | 'paused' = 'active',
    reason: string | null = null
  ): Promise<string> => {
    const id = randomUUID()
    const created = new Date(Date.UTC(2026, 11, day))
    await database.bot.create({
      data: {
        id,
        userId,
        name: `bot ${String(day)}`,
        state,
        pauseReason: reason,
        version: 1,
        createdAt: created,
        updatedAt: created
      }
    })
    await database.botVersion.create({
      data: {
        botId: id,
        version: 1,
        createdAt: created,
        configuration: {
          topics: ['t1', 't2', 't3'].map((topic, at) => ({
            id: topic,
            name: topic,
            fixedItems:
              at === 0
                ? [
                    { id: 'i1', text: 'first' },
                    { id: 'i2', text: 'second' }
                  ]
                : []
          })),
          include: ['t1', 't2', 't3'].map((topicId) => ({ topicId, words: ['w'], queries: ['q'] }))
        }
      }
    })
    return id
  }

  const stateOf = async (id: string): Promise<string> => {
    const row = await database.bot.findUniqueOrThrow({ where: { id } })
    return `${row.state}${row.pauseReason === null ? '' : `:${row.pauseReason}`}`
  }

  /** What the rule of the plan does for a user whose sources changed. */
  const follow = (userId: string): Promise<string> => database.$transaction((tx) => followPlan(tx, userId, now))

  beforeAll(async () => {
    const test = await createTestDatabase('plan_choices')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaPlanChoiceStore(database)
    choices = new PlanChoices(
      store,
      {
        limits: { limitsOf },
        schedules: { syncSchedule: (_user: string, botId: string) => Promise.resolve(void synced.push(botId)) },
        guests: { applyTo: () => Promise.resolve(0) }
      },
      { tell: (userId: string, notice: Notice) => Promise.resolve(void told.push({ userId, notice })) } as never,
      { now: () => now }
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  beforeEach(() => {
    told.length = 0
    synced.length = 0
  })

  it('pauses nothing of the accounts that never had a plan, however far they are over the limits of the Free plan, at the first start and after', async () => {
    // What is on production today: users on the Free plan, some with more bots, topics and guests than the Free plan allows
    const over = await user()
    const [a, b, c] = [await bot(over, 1), await bot(over, 2), await bot(over, 3)]
    const guestUser = await user()
    await database.botGuest.create({
      data: { botId: a, userId: guestUser, access: 'viewer', createdAt: now, updatedAt: now }
    })
    const quiet = await user()
    const kept = await bot(quiet, 4)

    // The first start after the deployment: the job of the billing runs, and the plan of each user is followed again
    await choices.settle()
    await follow(over)
    await follow(quiet)
    await choices.settle()

    expect(await database.planChoice.count()).toBe(0)
    expect(await database.planRest.count()).toBe(0)
    expect(await Promise.all([a, b, c, kept].map(stateOf))).toEqual(['active', 'active', 'active', 'active'])
    expect(
      (await database.botGuest.findUniqueOrThrow({ where: { botId_userId: { botId: a, userId: guestUser } } }))
        .keepFirst
    ).toBe(false)
    expect(told).toEqual([])
    expect(await choices.mine(over)).toMatchObject({ open: false })
    expect(synced).toEqual([])
  })

  it('notes no shrink when a test of the page of test payments begins or ends, so that it pauses nothing (17.15)', async () => {
    const admin = await user()
    const bots = [await bot(admin, 1), await bot(admin, 2), await bot(admin, 3)]
    const trial = randomUUID()
    await database.trial.create({
      data: { id: trial, userId: admin, kind: 'test', startedAt: now, endsAt: new Date(now.getTime() + 86_400_000) }
    })
    expect(await follow(admin)).toBe('pro')

    await database.trial.update({ where: { id: trial }, data: { endedAt: now } })
    expect(await follow(admin)).toBe('free')

    expect(await database.planChoice.count({ where: { userId: admin } })).toBe(0)
    expect(await Promise.all(bots.map(stateOf))).toEqual(['active', 'active', 'active'])
    expect((await database.user.findUniqueOrThrow({ where: { id: admin } })).planWithoutTests).toBe('free')
  })

  it('notes a shrink by the rule of the plan whatever made it, and applies the default: the oldest bot and its first topics stay', async () => {
    const ada = await user('pro')
    const [a, b, c] = [await bot(ada, 1), await bot(ada, 2), await bot(ada, 3)]
    const own = await bot(ada, 4, 'paused', PAUSE_REASON.User)
    const failing = await bot(ada, 5, 'paused', PAUSE_REASON.Failures)

    // A plan that nothing holds any longer: a trial's end, a gift's end, a subscription's end and a refund all come to this
    expect(await follow(ada)).toBe('free')
    expect(await database.planChoice.findUniqueOrThrow({ where: { userId: ada } })).toMatchObject({
      fromPlan: 'pro',
      toPlan: 'free',
      appliedAt: null
    })
    await choices.settle()

    expect(await Promise.all([a, b, c, own, failing].map(stateOf))).toEqual([
      'active',
      'paused:plan',
      'paused:plan',
      'paused:user',
      'paused:failures'
    ])
    expect([...new Set(synced)].toSorted()).toEqual([a, b, c].toSorted())
    expect(
      (await database.planRest.findMany({ where: { botId: a }, orderBy: { ref: 'asc' } })).map(
        ({ kind, ref }) => `${kind}:${ref}`
      )
    ).toEqual(['fixed_item:t1/i1', 'fixed_item:t1/i2', 'topic:t3'])
    // Nothing is deleted: the versions and their topics are all there
    expect(await database.bot.count({ where: { userId: ada, deletedAt: null } })).toBe(5)
    expect(told).toHaveLength(1)
    const mine = await choices.mine(ada)
    expect(mine).toMatchObject({ open: true, chosen: false })
    expect(mine.bots.find(({ id }) => id === a)?.topics.map(({ id, kept }) => [id, kept])).toEqual([
      ['t1', true],
      ['t2', true],
      ['t3', false]
    ])
    await choices.settle()
    expect(told).toHaveLength(1)
  })

  it('leaves out of a run the topics and fixed items at rest, and keeps them in the settings', async () => {
    const ada = await user('pro')
    const a = await bot(ada, 1)
    await follow(ada)
    await choices.settle()
    const rests = await database.planRest.findMany({ where: { botId: a } })
    const stored = (await database.botVersion.findUniqueOrThrow({ where: { botId_version: { botId: a, version: 1 } } }))
      .configuration as never

    const run = withoutRests(stored, {
      topics: rests.filter(({ kind }) => kind === 'topic').map(({ ref }) => ref),
      items: rests.filter(({ kind }) => kind === 'fixed_item').map(({ ref }) => ref)
    })

    expect(
      (run as unknown as { topics: { id: string; fixedItems: unknown[] }[] }).topics.map(({ id, fixedItems }) => [
        id,
        fixedItems.length
      ])
    ).toEqual([
      ['t1', 0],
      ['t2', 0]
    ])
    expect((run as unknown as { include: { topicId: string }[] }).include.map(({ topicId }) => topicId)).toEqual([
      't1',
      't2'
    ])
    expect((stored as unknown as { topics: unknown[] }).topics).toHaveLength(3)
  })

  it('gives back what the plan paused when the plan allows it again, and the row is gone', async () => {
    const ada = await user('pro')
    const [a, b] = [await bot(ada, 1), await bot(ada, 2)]
    await follow(ada)
    await choices.settle()
    expect(await stateOf(b)).toBe('paused:plan')

    await database.user.update({ where: { id: ada }, data: { plan: 'pro', planWithoutTests: 'pro' } })
    await choices.settle()

    expect(await Promise.all([a, b].map(stateOf))).toEqual(['active', 'active'])
    expect(await database.planRest.count({ where: { botId: { in: [a, b] } } })).toBe(0)
    expect(await database.planChoice.count({ where: { userId: ada } })).toBe(0)
  })

  it('keeps what the user chose, pauses the rest, and takes the guests they name first', async () => {
    const ada = await user('pro')
    const [a, , c] = [await bot(ada, 1), await bot(ada, 2), await bot(ada, 3)]
    const [g1, g2] = [await user(), await user()]
    for (const [at, userId] of [g1, g2].entries()) {
      await database.botGuest.create({
        data: { botId: c, userId, access: 'viewer', createdAt: new Date(now.getTime() + at * 1000), updatedAt: now }
      })
    }
    await follow(ada)
    await choices.settle()

    const saved = await choices.save(ada, {
      bots: [c],
      topics: { [c]: ['t2', 't3'] },
      fixedItems: {},
      guests: { [c]: [g2] }
    })

    expect(saved.ok).toBe(true)
    expect(await stateOf(a)).toBe('paused:plan')
    expect(await stateOf(c)).toBe('active')
    expect((await database.planRest.findMany({ where: { botId: c, kind: 'topic' } })).map(({ ref }) => ref)).toEqual([
      't1'
    ])
    expect(
      (await database.botGuest.findMany({ where: { botId: c }, orderBy: { userId: 'asc' } }))
        .map(({ userId, keepFirst }) => [userId === g2, keepFirst])
        .toSorted()
    ).toEqual([
      [false, false],
      [true, true]
    ])
    expect(await choices.save(ada, { bots: [a, c], topics: {}, fixedItems: {}, guests: {} })).toMatchObject({
      ok: false
    })
    expect(await stateOf(a)).toBe('paused:plan')
  })

  it('leaves a bot as its user made it when they paused or resumed it while the plan was applied', async () => {
    const ada = await user('pro')
    const [, b] = [await bot(ada, 1), await bot(ada, 2)]
    await follow(ada)
    await database.bot.update({ where: { id: b }, data: { state: 'paused', pauseReason: PAUSE_REASON.User } })

    await choices.settle()

    expect(await stateOf(b)).toBe('paused:user')
  })

  it('keeps a bot the plan paused as the plan paused it: no press resumes it, no pause of the user or of the service takes its reason, and a run keeps the rests it began with', async () => {
    const ada = await user('pro')
    const [a, b] = [await bot(ada, 1), await bot(ada, 2)]
    await follow(ada)
    await choices.settle()
    const owned = await bot(ada, 3)
    const fixture = JSON.parse(
      readFileSync(new URL('../../../contracts/test/fixtures/owner-configuration.json', import.meta.url), 'utf8')
    ) as { topics: { id: string }[] }
    for (const id of [a, b, owned]) {
      await database.botVersion.update({
        where: { botId_version: { botId: id, version: 1 } },
        data: { configuration: fixture as never }
      })
    }
    const service = new Bots(
      new PrismaBotRepository(database),
      new BotSchedules(new RecordingQueue()),
      { now: () => now },
      randomUUID,
      largeLimits()
    )
    const owner = { id: ada } as BotOwner

    expect(await service.resume(owner, b)).toEqual({ ok: false, error: 'paused-by-plan' })
    expect(await service.resume(owner, b, true)).toMatchObject({ ok: true })
    await database.bot.update({ where: { id: b }, data: { state: 'paused', pauseReason: PAUSE_REASON.Plan } })
    expect(await service.pause(owner, b)).toMatchObject({ ok: true })
    await service.pauseForFailures(b)
    await service.pauseWithoutChat(b)
    expect(await stateOf(b)).toBe('paused:plan')
    await service.pauseForFailures(a)
    expect(await stateOf(a)).toBe('paused:failures')

    // A run that began before the rest was made takes the bot whole; one that began after takes it without the topic
    const topic = fixture.topics[0]?.id ?? ''
    await database.planRest.create({ data: { botId: owned, kind: 'topic', ref: topic, since: now } })

    const whole = await service.configurationToRun(owned, 1, new Date(now.getTime() - 1000))
    const cut = await service.configurationToRun(owned, 1, new Date(now.getTime() + 1000))
    expect(whole?.topics).toHaveLength(fixture.topics.length)
    expect(cut?.topics.map(({ id }) => id)).not.toContain(topic)
  })

  it('reads what is stored loosely, names a guest by a name or a hidden address, leaves out the accounts that are blocked or being deleted, and closes only the shrink it read', async () => {
    const ada = await user('pro')
    const odd = await bot(ada, 1)
    // A configuration with no topics, and one with topics that lack a name, an id or a list of fixed items
    await database.botVersion.update({
      where: { botId_version: { botId: odd, version: 1 } },
      data: {
        configuration: {
          topics: [
            { id: 't1' },
            { name: 'no id' },
            7,
            { id: 't2', name: 'Two', fixedItems: [{ id: 'i' }, { text: 'no id' }] }
          ]
        }
      }
    })
    const plain = await bot(ada, 2)
    await database.botVersion.update({
      where: { botId_version: { botId: plain, version: 1 } },
      data: { configuration: 'nothing' }
    })
    const [named, hidden, blank] = [await user(), await user(), await user()]
    await database.user.update({ where: { id: named }, data: { name: 'Bea' } })
    await database.user.update({ where: { id: blank }, data: { email: null, name: '  ' } })
    for (const [at, userId] of [named, hidden, blank].entries()) {
      await database.botGuest.create({
        data: {
          botId: odd,
          userId,
          access: 'viewer',
          createdAt: new Date(now.getTime() + at),
          updatedAt: now,
          keepFirst: at === 0,
          restsSince: at === 1 ? now : null
        }
      })
    }

    const read = await store.bots(ada)

    expect(
      read.map(({ topics }) =>
        topics.map(({ id, name, items }) => [id, name, items.map(({ id: item, label }) => [item, label])])
      )
    ).toEqual([
      [
        ['t1', 't1', []],
        ['t2', 'Two', [['i', 'i']]]
      ],
      []
    ])
    expect(read[0]?.guests.map(({ label, keepFirst, resting }) => [label, keepFirst, resting])).toEqual([
      ['Bea', true, false],
      [expect.stringMatching(/^[a-z0-9]\*\*\*@/) as unknown, false, true],
      ['—', false, false]
    ])

    // The accounts the service leaves as they are: blocked, or being deleted
    const [blocked, leaving, fine] = [await user('pro'), await user('pro'), await user('pro')]
    await follow(blocked)
    await follow(leaving)
    await follow(fine)
    await database.user.update({ where: { id: blocked }, data: { access: 'blocked' } })
    await database.accountDeletion.create({
      data: { userId: leaving, requestedAt: now, eraseAt: new Date(now.getTime() + 1e9) }
    })
    const mine = new Set([blocked, leaving, fine])
    expect((await store.unapplied(500)).map(({ userId }) => userId).filter((id) => mine.has(id))).toEqual([fine])

    // Two pages of the applied ones, after the first; a later shrink is not closed or marked by the reading of an earlier one
    const row = await store.find(fine)
    expect(row).not.toBeNull()
    await store.markApplied(fine, new Date(0), now)
    const appliedOf = async (after: string | null): Promise<string[]> =>
      (await store.applied(after, 500)).map(({ userId }) => userId).filter((id) => id === fine)
    expect(await appliedOf(null)).toEqual([])
    await store.markApplied(fine, row?.shrunkAt ?? now, now)
    expect(await appliedOf(null)).toEqual([fine])
    expect(await appliedOf(fine)).toEqual([])
    await store.close(fine, new Date(0))
    expect(await store.find(fine)).not.toBeNull()
    await store.close(fine, row?.shrunkAt ?? now)
    expect(await store.find(fine)).toBeNull()
    await store.close(fine, now)
  })
})
