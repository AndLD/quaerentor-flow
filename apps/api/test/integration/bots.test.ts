import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  apiErrorSchema,
  botListSchema,
  botSchema,
  botVersionDetailSchema,
  botVersionPageSchema,
  postPreviewSchema,
  type Bot
} from '@quaerentor/contracts'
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
    // 07:00 and 16:00 in Kyiv, which is 05:00 and 14:00 UTC in December: the next run after 10:00 UTC is at 14:00
    expect(bot.nextRunAt).toBe('2026-12-12T14:00:00.000Z')
    expect(botListSchema.parse((await call(ANN, 'GET', '/bots')).body).bots).toEqual([
      { id: bot.id, name: 'News', state: 'active', version: 1, updatedAt: now.toISOString(), nextRunAt: bot.nextRunAt }
    ])
  })

  it('lists a bot whose stored settings it cannot read, marked, and answers the bot itself with its own code (I-179)', async () => {
    const good = await create(ANN, 'Good')
    const broken = await create(ANN, 'Broken')
    await database.botVersion.update({
      where: { botId_version: { botId: broken.id, version: 1 } },
      data: { configuration: { ...owner, language: 'klingon' } }
    })

    const list = botListSchema.parse((await call(ANN, 'GET', '/bots')).body)
    const read = await call(ANN, 'GET', `/bots/${broken.id}`)

    expect(list.bots.map(({ name, unreadable }) => [name, unreadable])).toEqual([
      ['Good', undefined],
      ['Broken', true]
    ])
    expect(list.bots.find(({ id }) => id === broken.id)).not.toHaveProperty('nextRunAt')
    expect(read.status).toBe(409)
    expect(apiErrorSchema.parse(read.body).code).toBe('bot_unreadable')
    expect((await call(ANN, 'GET', `/bots/${good.id}`)).status).toBe(200)
    await database.botVersion.deleteMany({ where: { botId: broken.id } })
    await database.bot.delete({ where: { id: broken.id } })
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

    // An editor's save gives no name: the bot keeps the one it has
    const edited = await call(ANN, 'PUT', `/bots/${bot.id}`, {
      version: 2,
      configuration: { ...changed, itemLimit: 7 }
    })
    expect(botSchema.parse(edited.body)).toMatchObject({ name: 'Renamed', version: 3 })
  })

  it('previews a post of a template that is not saved, for a signed-in user only', async () => {
    const { language, timeZone, topics, destinations } = (await create(ANN)).configuration
    const template = destinations[0]?.template
    const body = { language, timeZone, topics, template }

    const preview = await call(ANN, 'POST', '/post-previews', body)
    expect(preview.status).toBe(200)
    expect(postPreviewSchema.parse(preview.body).messages[0]).toMatchObject({
      kind: 'text',
      body: expect.stringContaining('ГОЛОВНЕ ЗА') as string
    })

    const long = { ...template, header: { text: 'x'.repeat(5000), style: 'plain' } }
    const refused = await call(ANN, 'POST', '/post-previews', { ...body, template: long })
    expect(refused.status).toBe(400)
    expect(apiErrorSchema.parse(refused.body).code).toBe('validation_failed')
    expect((await call(ANN, 'POST', '/post-previews', { ...body, template: {} })).status).toBe(400)
    expect((await call(null, 'POST', '/post-previews', body)).status).toBe(401)
  })

  it('renames a bot as a version of its own with the settings it had, and tells it in the list', async () => {
    const bot = await create(ANN)
    now = new Date('2026-12-12T11:00:00Z')

    const renamed = await call(ANN, 'PATCH', `/bots/${bot.id}`, { name: '  Daily news  ' })

    expect(botSchema.parse(renamed.body)).toMatchObject({
      name: 'Daily news',
      version: 2,
      updatedAt: now.toISOString(),
      configuration: bot.configuration
    })
    expect(await database.botVersion.count({ where: { botId: bot.id } })).toBe(2)
    // The same name again is no change: it makes no version
    await call(ANN, 'PATCH', `/bots/${bot.id}`, { name: 'Daily news' })
    expect(await database.botVersion.count({ where: { botId: bot.id } })).toBe(2)
    expect(botListSchema.parse((await call(ANN, 'GET', '/bots')).body).bots).toMatchObject([{ name: 'Daily news' }])
    expect((await call(ANN, 'PATCH', `/bots/${bot.id}`, { name: ' ' })).status).toBe(400)
    expect((await call(ANN, 'PATCH', `/bots/${bot.id}`, { name: 'x', version: 1 })).status).toBe(400)
  })

  it('copies a bot with its configuration and none of its token, and gives the next run of an active bot only', async () => {
    const bot = await create(ANN)
    await call(ANN, 'POST', `/bots/${bot.id}/pause`)

    const copy = botSchema.parse((await call(ANN, 'POST', `/bots/${bot.id}/duplicate`, { name: 'News 2' })).body)

    expect(copy.id).not.toBe(bot.id)
    expect(copy).toMatchObject({ name: 'News 2', state: 'active', version: 1, tokens: [] })
    expect(copy.configuration).toEqual(bot.configuration)
    const listed = botListSchema.parse((await call(ANN, 'GET', '/bots')).body).bots
    expect(listed.map(({ name, state, nextRunAt }) => [name, state, nextRunAt])).toEqual([
      ['News', 'paused', undefined],
      ['News 2', 'active', '2026-12-12T14:00:00.000Z']
    ])
    expect(botSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}`)).body)).not.toHaveProperty('nextRunAt')
  })

  it("gives a copy the sites of the library that its original has, and leaves the original's (I-60)", async () => {
    const bot = await create(ANN)
    const entryId = '00000000-0000-4000-8000-0000000000e1'
    await database.libraryEntry.create({
      data: {
        id: entryId,
        kind: 'site',
        address: 'site.example',
        name: 'Site',
        visibility: 'approved',
        createdAt: now,
        updatedAt: now
      }
    })
    await database.libraryUse.create({ data: { entryId, botId: bot.id, feedLanguage: 'uk', createdAt: now } })

    const copy = botSchema.parse((await call(ANN, 'POST', `/bots/${bot.id}/duplicate`, { name: 'News 2' })).body)

    const uses = await database.libraryUse.findMany({ where: { entryId }, select: { botId: true, feedLanguage: true } })
    expect(uses).toHaveLength(2)
    expect(uses).toEqual(
      expect.arrayContaining([
        { botId: bot.id, feedLanguage: 'uk' },
        { botId: copy.id, feedLanguage: 'uk' }
      ])
    )
  })

  it('refuses a bot of another user as if there were none, and a request of no one', async () => {
    const bot = await create(ANN)
    const update = { name: 'Mine now', version: 1, configuration: bot.configuration }

    const answers = [
      await call(BOB, 'GET', `/bots/${bot.id}`),
      await call(BOB, 'PUT', `/bots/${bot.id}`, update),
      await call(BOB, 'DELETE', `/bots/${bot.id}`),
      await call(BOB, 'PATCH', `/bots/${bot.id}`, { name: 'Mine' }),
      await call(BOB, 'POST', `/bots/${bot.id}/duplicate`, { name: 'Mine' }),
      await call(ANN, 'GET', '/bots/not-an-id'),
      await call(ANN, 'PUT', '/bots/not-an-id', update),
      await call(ANN, 'DELETE', '/bots/not-an-id'),
      await call(ANN, 'PATCH', '/bots/not-an-id', { name: 'Mine' }),
      await call(ANN, 'POST', '/bots/not-an-id/duplicate', { name: 'Mine' })
    ]

    expect(answers.map((answer) => [answer.status, apiErrorSchema.parse(answer.body).code])).toEqual(
      Array.from({ length: 10 }, () => [404, 'not_found'])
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

  it('refuses a save that adds a feed address over HTTP (I-49)', async () => {
    const bot = await create(ANN)
    const insecure = {
      ...bot.configuration,
      topics: bot.configuration.topics.map((topic) => ({ ...topic, fixedItems: [] })),
      sources: {
        ...bot.configuration.sources,
        sources: [
          {
            id: 'rss',
            kind: 'rss',
            enabled: true,
            maxCandidates: 10,
            feeds: [{ domain: 'a.example', url: 'http://a.example/rss' }]
          }
        ]
      }
    }

    const saved = await call(ANN, 'PUT', `/bots/${bot.id}`, { version: bot.version, configuration: insecure })
    const made = await call(ANN, 'POST', '/bots', { name: 'Feeds', configuration: insecure })

    for (const answer of [saved, made]) {
      expect([answer.status, apiErrorSchema.parse(answer.body).code]).toEqual([422, 'feed_not_https'])
    }
    expect(botSchema.parse((await call(ANN, 'GET', `/bots/${bot.id}`)).body).version).toBe(bot.version)
  })

  it('tells the versions of a bot, and one opened, to its user only (I-204)', async () => {
    const bot = await create(ANN)
    await call(ANN, 'PUT', `/bots/${bot.id}`, {
      version: 1,
      configuration: { ...bot.configuration, itemLimit: 12 }
    })

    const page = await call(ANN, 'POST', `/bots/${bot.id}/versions/search`, {})
    const opened = await call(ANN, 'GET', `/bots/${bot.id}/versions/2`)

    expect(botVersionPageSchema.parse(page.body)).toMatchObject({
      next: null,
      versions: [
        { version: 2, maker: 'user', first: false, areas: ['limits'], unreadable: false },
        { version: 1, maker: 'unknown', first: true, areas: [] }
      ]
    })
    expect(botVersionDetailSchema.parse(opened.body).changes).toMatchObject([
      { area: 'limits', added: [{ key: 'itemLimit', value: '12' }] }
    ])
    // Another user, no one, a version that is not there and a request that is not one
    expect((await call(BOB, 'POST', `/bots/${bot.id}/versions/search`, {})).status).toBe(404)
    expect((await call(BOB, 'GET', `/bots/${bot.id}/versions/2`)).status).toBe(404)
    expect((await call(null, 'POST', `/bots/${bot.id}/versions/search`, {})).status).toBe(401)
    expect((await call(null, 'GET', `/bots/${bot.id}/versions/2`)).status).toBe(401)
    for (const version of ['3', '0', '-1', 'abc', '2.5', '2147483648', '9999999999']) {
      expect((await call(ANN, 'GET', `/bots/${bot.id}/versions/${version}`)).status).toBe(404)
    }
    expect((await call(ANN, 'POST', `/bots/${bot.id}/versions/search`, { after: 0 })).status).toBe(400)
    expect((await call(ANN, 'POST', `/bots/${bot.id}/versions/search`, { after: 3_000_000_000 })).status).toBe(400)
    expect((await call(ANN, 'POST', `/bots/${bot.id}/versions/search`, { other: 1 })).status).toBe(400)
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
