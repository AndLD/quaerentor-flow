import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  apiErrorSchema,
  BOT_STATE,
  botSchema,
  copiedBotSchema,
  copyCheckSchema,
  type Bot
} from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>

/** What no copy may hold, whatever its source had: the channel, and the old form of the secrets of a request. */
const NEVER = ['owner_channel', 'secretHeaders']

describe("the API's copy of a public bot (task 25.6)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  let CAT: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; text: string }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return { status: response.status, body: JSON.parse(text) as unknown, text }
  }

  /** A public bot of Ann's, made with the fixture's settings: its channel, its data requests and its eight topics. */
  async function publishedBot(): Promise<Bot> {
    const made = botSchema.parse(
      (
        await call(ANN, 'POST', '/bots', {
          name: 'News',
          configuration: { ...owner, tags: ['news'], language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )
    const published = await call(ANN, 'PUT', `/bots/${made.id}/profile`, { published: true, anonymous: true })
    expect(published.status).toBe(200)
    return made
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_bots_library_copy')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    CAT = await signedIn(url, cognito, 'cat@example.com')
    await raiseLimits(database, ANN.id)
    await raiseLimits(database, BOB.id)
  })

  beforeEach(async () => {
    await database.botCopy.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('needs a sign-in, for the check and for the copy', async () => {
    const bot = await publishedBot()

    expect((await call(null, 'GET', `/bots-library/bots/${bot.id}/copy`)).status).toBe(401)
    expect((await call(null, 'POST', `/bots-library/bots/${bot.id}/copy`, {})).status).toBe(401)
    expect(await database.botCopy.count()).toBe(0)
  })

  it("makes the user a paused bot of what the public sees, and keeps the source's channel out of it, and keeps its requests and its templates (I-193)", async () => {
    const source = await publishedBot()

    const copied = await call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, {})

    expect(copied.status).toBe(200)
    const { botId } = copiedBotSchema.parse(copied.body)
    const read = await call(BOB, 'GET', `/bots/${botId}`)
    const copy = botSchema.parse(read.body)
    expect(copy).toMatchObject({ state: BOT_STATE.Paused, tokens: [], name: source.name })
    expect(copy.configuration.destinations).toEqual([])
    expect(copy.configuration.topics.flatMap(({ fixedItems }) => fixedItems)).toEqual(
      source.configuration.topics.flatMap(({ fixedItems }) => fixedItems)
    )
    expect(copy.configuration.keptTemplates?.map(({ template }) => template)).toEqual(
      source.configuration.destinations.map(({ template }) => template)
    )
    expect(copy.configuration.exclude).toEqual(source.configuration.exclude)
    for (const word of NEVER) expect(read.text).not.toContain(word)
    expect((await call(ANN, 'GET', `/bots/${botId}`)).status).toBe(404)
    expect(await database.botCopy.findMany({ select: { sourceBotId: true, userId: true } })).toEqual([
      { sourceBotId: source.id, userId: BOB.id }
    ])
  })

  it('makes one copy of two presses with one id, even at once, and says the same of both', async () => {
    const source = await publishedBot()
    const id = randomUUID()

    const both = await Promise.all([
      call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, { id }),
      call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, { id })
    ])

    expect(both.map(({ status }) => status)).toEqual([200, 200])
    expect(both.map(({ body }) => copiedBotSchema.parse(body).botId)).toEqual([id, id])
    expect(await database.bot.count({ where: { userId: BOB.id } })).toBe(1)
    expect(await database.botCopy.count()).toBe(1)
  })

  it('tells the owner that the bot is theirs and refuses its copy, counting nothing', async () => {
    const source = await publishedBot()

    expect(copyCheckSchema.parse((await call(ANN, 'GET', `/bots-library/bots/${source.id}/copy`)).body).own).toBe(true)
    const refused = await call(ANN, 'POST', `/bots-library/bots/${source.id}/copy`, {})

    expect(refused.status).toBe(409)
    expect(apiErrorSchema.parse(refused.body).code).toBe(API_ERROR_CODE.OwnBotCopy)
    expect(await database.botCopy.count()).toBe(0)
  })

  it('says before the copy that a plan with fewer topics refuses it, and refuses the press with the limit it passes', async () => {
    const source = await publishedBot()

    const check = copyCheckSchema.parse((await call(CAT, 'GET', `/bots-library/bots/${source.id}/copy`)).body)
    const refused = await call(CAT, 'POST', `/bots-library/bots/${source.id}/copy`, {})

    expect(check).toMatchObject({
      own: false,
      fits: false,
      breaches: expect.arrayContaining([{ limit: 'topicsPerBot', needed: 8, allowed: 2 }])
    })
    expect(refused.status).toBe(403)
    expect(apiErrorSchema.parse(refused.body).code).toBe(API_ERROR_CODE.TopicLimit)
    expect(await database.bot.count({ where: { userId: CAT.id } })).toBe(0)
    expect(await database.botCopy.count()).toBe(0)
  })

  it('answers as for a bot that does not exist once the bot stops being public, and for any bot that is not there', async () => {
    const source = await publishedBot()
    const first = await call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, {})
    await call(ANN, 'PUT', `/bots/${source.id}/profile`, { published: false })

    const check = await call(BOB, 'GET', `/bots-library/bots/${source.id}/copy`)
    const press = await call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, {})

    expect(first.status).toBe(200)
    expect([check.status, press.status]).toEqual([404, 404])
    expect((await call(BOB, 'POST', `/bots-library/bots/${randomUUID()}/copy`, {})).status).toBe(404)
    expect((await call(BOB, 'POST', '/bots-library/bots/not-an-id/copy', {})).status).toBe(404)
    expect(await database.bot.count({ where: { userId: BOB.id } })).toBe(1)
  })

  it('refuses a body that is not a press of the button', async () => {
    const source = await publishedBot()

    expect((await call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, { id: 'x' })).status).toBe(400)
    expect((await call(BOB, 'POST', `/bots-library/bots/${source.id}/copy`, { name: 'x' })).status).toBe(400)
  })
})
