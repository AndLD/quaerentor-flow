import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema, botListSchema, botSchema, type Bot } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

/** The owner's configuration of 0.1.0, as one bot's. */
const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const ownerWithoutDefaults = Object.fromEntries(
  Object.entries(owner).filter(([key]) => key !== 'language' && key !== 'timeZone')
)

describe("the API's bots", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()
  let now = new Date('2026-12-12T10:00:00Z')
  const clock: Clock = { now: () => now }

  /** A request of a user (none: not signed in), and its status and parsed body. */
  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(user && { cookie: user.cookie })
      },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const create = async (user: SignedInUser, name = 'News'): Promise<Bot> =>
    botSchema.parse((await call(user, 'POST', '/bots', { name, configuration: ownerWithoutDefaults })).body)

  beforeAll(async () => {
    const test = await createTestDatabase('api_bots')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), clock }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    await raiseLimits(database, ANN.id)
    await raiseLimits(database, BOB.id)
  })

  beforeEach(async () => {
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it("creates a bot with the owner's configuration of 0.1.0, in its user's language and time zone, and makes the user's record", async () => {
    const bot = await create(ANN)

    expect(bot).toMatchObject({ name: 'News', state: 'active', version: 1, createdAt: now.toISOString() })
    expect(bot.configuration).toMatchObject({
      language: 'uk',
      timeZone: 'Europe/Kyiv',
      schedule: { times: ['07:00', '16:00'] }
    })
    expect(await database.user.findUnique({ where: { id: ANN.id } })).toMatchObject({ language: 'uk' })
    expect(botListSchema.parse((await call(ANN, 'GET', '/bots')).body).bots).toEqual([
      { id: bot.id, name: 'News', state: 'active', version: 1, updatedAt: now.toISOString() }
    ])
  })

  it('saves a new version over the newest one only, and keeps every version', async () => {
    const bot = await create(ANN)
    now = new Date('2026-12-12T11:00:00Z')
    const changed = { ...bot.configuration, schedule: { times: ['08:00'] } }

    const saved = await call(ANN, 'PUT', `/bots/${bot.id}`, { name: 'Renamed', version: 1, configuration: changed })
    const stale = await call(ANN, 'PUT', `/bots/${bot.id}`, {
      name: 'Other tab',
      version: 1,
      configuration: bot.configuration
    })

    expect(botSchema.parse(saved.body)).toMatchObject({ name: 'Renamed', version: 2, updatedAt: now.toISOString() })
    expect(stale.status).toBe(409)
    expect(apiErrorSchema.parse(stale.body).code).toBe('version_conflict')
    expect(botSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}`)).body)).toMatchObject({
      name: 'Renamed',
      version: 2,
      configuration: { schedule: { times: ['08:00'] } }
    })
    expect(await database.botVersion.count({ where: { botId: bot.id } })).toBe(2)
  })

  it('refuses a bot of another user as if there were none, and a request of no one', async () => {
    const bot = await create(ANN)
    const update = { name: 'Mine now', version: 1, configuration: bot.configuration }

    const answers = [
      await call(BOB, 'GET', `/bots/${bot.id}`),
      await call(BOB, 'PUT', `/bots/${bot.id}`, update),
      await call(BOB, 'DELETE', `/bots/${bot.id}`),
      await call(ANN, 'GET', '/bots/not-an-id'),
      await call(ANN, 'PUT', '/bots/not-an-id', update),
      await call(ANN, 'DELETE', '/bots/not-an-id')
    ]

    expect(answers.map((answer) => [answer.status, apiErrorSchema.parse(answer.body).code])).toEqual(
      Array.from({ length: 6 }, () => [404, 'not_found'])
    )
    expect(botListSchema.parse((await call(BOB, 'GET', '/bots')).body).bots).toEqual([])
    const anonymous = await call(null, 'GET', '/bots')
    expect([anonymous.status, apiErrorSchema.parse(anonymous.body).code]).toEqual([401, 'unauthenticated'])
    expect((await call({ id: '', cookie: 'session=unknown' }, 'GET', '/bots')).status).toBe(401)
  })

  it('refuses a configuration that breaks the rules of 0.1.0, naming the field', async () => {
    const answer = await call(ANN, 'POST', '/bots', {
      name: 'News',
      configuration: { ...ownerWithoutDefaults, schedule: { times: ['07:00', '08:00'] } }
    })

    expect(answer.status).toBe(400)
    expect(apiErrorSchema.parse(answer.body).issues).toEqual([
      { path: 'configuration.schedule.times', message: 'must be at least 2 hours apart' }
    ])
  })

  it('deletes a bot, which then is found no more', async () => {
    const bot = await create(ANN)

    expect((await call(ANN, 'DELETE', `/bots/${bot.id}`)).body).toEqual({ deleted: true })
    expect((await call(ANN, 'GET', `/bots/${bot.id}`)).status).toBe(404)
    expect(
      (await call(ANN, 'PUT', `/bots/${bot.id}`, { name: 'x', version: 1, configuration: bot.configuration })).status
    ).toBe(404)
    expect(botListSchema.parse((await call(ANN, 'GET', '/bots')).body).bots).toEqual([])
  })
})
