import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema, botSchema, plansSchema, usageSchema } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '@quaerentor/modules/database'
import { USER_LIMITS, type UserLimits } from '@quaerentor/modules/plans'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as { topics: { id: string; fixedItems?: unknown[] }[]; include: { topicId: string }[] } & Record<string, unknown>
const HOUR = 60 * 60 * 1000

/** The owner's configuration reduced to the topics `ids`, with their fixed items kept or dropped, and a retention period. */
const shaped = (
  ids: string[],
  keepFixed = false,
  retention = { enabled: true, days: 14 }
): Record<string, unknown> => ({
  ...owner,
  topics: owner.topics
    .filter((topic) => ids.includes(topic.id))
    .map((topic) => ({ ...topic, fixedItems: keepFixed ? topic.fixedItems : [] })),
  include: owner.include.filter((words) => ids.includes(words.topicId)),
  retention
})

/** What the Free plan allows a bot: two topics, no fixed item, and no retention past 14 days. */
const freeConfiguration = shaped(['armed-forces', 'mobilisation'])

describe("the API's limits of a plan", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()
  let now = new Date('2026-12-12T10:00:00Z')
  const clock: Clock = { now: () => now }

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const code = (answer: { body: unknown }): string => apiErrorSchema.parse(answer.body).code
  const createBot = (user: SignedInUser, configuration: unknown = freeConfiguration): ReturnType<typeof call> =>
    call(user, 'POST', '/bots', { name: 'News', configuration })

  beforeAll(async () => {
    const test = await createTestDatabase('api_limits')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, clock, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('serves the Free plan, the bots used and the runs left to the signed-in user only', async () => {
    const free = usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body)

    expect(free).toEqual({
      plan: 'free',
      limits: {
        bots: 1,
        topicsPerBot: 2,
        runsPer24Hours: 2,
        fixedItemsPerBot: 0,
        retentionDays: 14,
        dataRequestTestsPerDay: 20,
        sentenceLength: 500,
        guestsPerBot: 1
      },
      botsUsed: 0,
      runsUsed: 0,
      runsLeft: 2
    })
    expect((await call(null, 'GET', '/account/limits')).status).toBe(401)
  })

  it('lists the plans with their limits to a visitor who is not signed in', async () => {
    const { status, body } = await call(null, 'GET', '/plans')

    expect(status).toBe(200)
    expect(plansSchema.parse(body).plans.map((plan) => plan.id)).toEqual(['free', 'plus', 'pro'])
    expect(plansSchema.parse(body).plans[0]?.limits).toEqual(
      usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).limits
    )
  })

  it('refuses a second bot with 403 bot_limit, and allows it once an admin raised the limit for that user only', async () => {
    const first = await createBot(ANN)
    const second = await createBot(ANN)

    expect([first.status, second.status, code(second)]).toEqual([200, 403, 'bot_limit'])
    // A copy is a new bot: refused as one is
    const copy = await call(ANN, 'POST', `/bots/${botSchema.parse(first.body).id}/duplicate`, { name: 'News (copy)' })
    expect([copy.status, code(copy)]).toEqual([403, 'bot_limit'])
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body).botsUsed).toBe(1)

    expect((await app.get<UserLimits>(USER_LIMITS).setOverride(ANN.id, { bots: 2 })).ok).toBe(true)
    const raised = await createBot(ANN)
    const third = await createBot(ANN)

    expect(raised.status).toBe(200)
    expect([third.status, code(third)]).toEqual([403, 'bot_limit'])
    expect(usageSchema.parse((await call(ANN, 'GET', '/account/limits')).body)).toMatchObject({
      limits: { bots: 2 },
      botsUsed: 2
    })
    // Another user's limits are their plan's
    expect(usageSchema.parse((await call(BOB, 'GET', '/account/limits')).body).limits.bots).toBe(1)
  })

  it('refuses a bot of more topics, fixed items or retention than the plan, and saves one the plan allows', async () => {
    const topics = await createBot(BOB, shaped(['economy', 'armed-forces', 'mobilisation']))
    const fixed = await createBot(BOB, shaped(['economy', 'energy'], true))
    const retention = await createBot(BOB, shaped(['energy'], false, { enabled: true, days: 15 }))

    expect([topics.status, code(topics)]).toEqual([403, 'topic_limit'])
    expect([fixed.status, code(fixed)]).toEqual([403, 'fixed_item_limit'])
    expect([retention.status, code(retention)]).toEqual([403, 'retention_limit'])
    const bot = botSchema.parse((await createBot(BOB)).body)
    const grown = await call(BOB, 'PUT', `/bots/${bot.id}`, {
      name: 'News',
      version: bot.version,
      configuration: shaped(['economy', 'armed-forces', 'mobilisation'])
    })
    expect([grown.status, code(grown)]).toEqual([403, 'topic_limit'])
    expect(
      (
        await call(BOB, 'PUT', `/bots/${bot.id}`, {
          name: 'Renamed',
          version: bot.version,
          configuration: freeConfiguration
        })
      ).status
    ).toBe(200)
  })

  it("refuses the third run of the plan's two in 24 hours, shows the runs left, and counts only the last 24 hours", async () => {
    const cat = await signedIn(url, cognito, 'cat@example.com')
    const bot = botSchema.parse((await createBot(cat)).body)
    const finishRuns = (): Promise<unknown> =>
      database.run.updateMany({ where: { state: 'queued' }, data: { state: 'published' } })
    const runNow = (): ReturnType<typeof call> => call(cat, 'POST', `/bots/${bot.id}/runs`)

    expect((await runNow()).status).toBe(200)
    await finishRuns()
    now = new Date(now.getTime() + HOUR)
    expect((await runNow()).status).toBe(200)
    await finishRuns()
    now = new Date(now.getTime() + HOUR)
    const refused = await runNow()

    expect([refused.status, code(refused)]).toEqual([429, 'run_limit'])
    expect(usageSchema.parse((await call(cat, 'GET', '/account/limits')).body)).toMatchObject({
      runsUsed: 2,
      runsLeft: 0
    })
    expect((await app.get<UserLimits>(USER_LIMITS).setOverride(cat.id, { runsPer24Hours: 3 })).ok).toBe(true)
    expect((await runNow()).status).toBe(200)
    await finishRuns()
    now = new Date(now.getTime() + 23 * HOUR)
    expect(usageSchema.parse((await call(cat, 'GET', '/account/limits')).body)).toMatchObject({
      runsUsed: 1,
      runsLeft: 2
    })
  })
  it('lets a user with every limit unlimited have more bots, topics, fixed items, retention and runs than the plan, and holds the bounds of the service', async () => {
    const dan = await signedIn(url, cognito, 'dan@example.com')
    const limits = app.get<UserLimits>(USER_LIMITS)
    expect(
      (
        await limits.setOverride(dan.id, {
          bots: 'unlimited',
          topicsPerBot: 'unlimited',
          fixedItemsPerBot: 'unlimited',
          retentionDays: 'unlimited',
          runsPer24Hours: 'unlimited'
        })
      ).ok
    ).toBe(true)
    const wide = shaped(['economy', 'armed-forces', 'mobilisation'], true, { enabled: true, days: 365 })

    const made = [await createBot(dan, wide), await createBot(dan, wide), await createBot(dan, wide)]
    expect(made.map(({ status }) => status)).toEqual([200, 200, 200])
    const bot = botSchema.parse(made[0]?.body)
    for (let run = 0; run < 4; run += 1) {
      expect((await call(dan, 'POST', `/bots/${bot.id}/runs`)).status).toBe(200)
      await database.run.updateMany({ where: { state: 'queued' }, data: { state: 'published' } })
    }
    expect(usageSchema.parse((await call(dan, 'GET', '/account/limits')).body)).toMatchObject({
      botsUsed: 3,
      runsUsed: 4,
      runsLeft: 'unlimited',
      limits: { bots: 'unlimited', runsPer24Hours: 'unlimited' }
    })

    // The two hours between the scheduled runs of a bot is the service's own bound, which no unlimited limit lifts
    const closeTimes = { ...wide, schedule: { ...(owner['schedule'] as object), times: ['07:00', '08:00'] } }
    expect(
      (await call(dan, 'PUT', `/bots/${bot.id}`, { version: bot.version, configuration: closeTimes })).status
    ).toBe(400)

    // Taken back, the user over the plan keeps what they have and adds nothing
    expect((await limits.setOverride(dan.id, {})).ok).toBe(true)
    expect(code(await createBot(dan))).toBe('bot_limit')
    // A new bot as wide as the old ones is refused for its topics, and the old ones keep theirs
    expect(code(await createBot(dan, wide))).toBe('topic_limit')
    expect(usageSchema.parse((await call(dan, 'GET', '/account/limits')).body)).toMatchObject({
      botsUsed: 3,
      limits: { bots: 1 }
    })
    expect(code(await call(dan, 'POST', `/bots/${bot.id}/runs`))).toBe('run_limit')
  })
})
