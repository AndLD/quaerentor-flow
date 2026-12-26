import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  botLikeSchema,
  botSchema,
  myLikesSchema,
  publicBotSchema,
  type Bot
} from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { LIKE_WRITES_PER_WINDOW } from '@quaerentor/modules/bots-library'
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

describe("the API's likes of the bots library (task 25.5)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let ANN: SignedInUser
  let BOB: SignedInUser
  let CAT: SignedInUser
  let DAN: SignedInUser
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: JSON.parse(await response.text()) as unknown, headers: response.headers }
  }

  /** A bot of Ann, published to the library unless `publish` is false. */
  async function botOf(user: SignedInUser, publish = true): Promise<Bot> {
    const bot = botSchema.parse(
      (
        await call(user, 'POST', '/bots', {
          name: 'News',
          configuration: { ...owner, language: 'uk', timeZone: 'Europe/Kyiv' }
        })
      ).body
    )
    if (publish) expect((await call(user, 'PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    return bot
  }

  const likesOf = async (botId: string): Promise<number> =>
    publicBotSchema.parse((await call(null, 'GET', `/bots-library/bots/${botId}`)).body).likes

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_likes')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    CAT = await signedIn(url, cognito, 'cat@example.com')
    DAN = await signedIn(url, cognito, 'dan@example.com')
    await raiseLimits(database, ANN.id)
    await database.user.update({ where: { id: ANN.id }, data: { name: 'Ann Smith', mayPublish: true } })
  })

  beforeEach(async () => {
    await database.botLike.deleteMany()
    await database.delivery.deleteMany()
    await database.run.deleteMany()
    await database.botProfile.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('needs a sign-in to like, to take a like back and to ask what one liked, and shows the count to a visitor', async () => {
    const bot = await botOf(ANN)

    expect((await call(null, 'PUT', `/bots-library/bots/${bot.id}/like`)).status).toBe(401)
    expect((await call(null, 'DELETE', `/bots-library/bots/${bot.id}/like`)).status).toBe(401)
    expect((await call(null, 'POST', '/bots-library/likes/mine', { botIds: [bot.id] })).status).toBe(401)
    expect(await likesOf(bot.id)).toBe(0)
  })

  it('likes once for a user and counts it for everyone, and takes it back by the second press', async () => {
    const bot = await botOf(ANN)

    const liked = await call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`)
    expect(liked.status).toBe(200)
    expect(liked.headers.get('cache-control')).toBe('no-store')
    expect(botLikeSchema.parse(liked.body)).toEqual({ liked: true, likes: 1 })
    expect(botLikeSchema.parse((await call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`)).body).likes).toBe(1)
    expect(botLikeSchema.parse((await call(CAT, 'PUT', `/bots-library/bots/${bot.id}/like`)).body).likes).toBe(2)
    expect(await likesOf(bot.id)).toBe(2)

    expect(botLikeSchema.parse((await call(BOB, 'DELETE', `/bots-library/bots/${bot.id}/like`)).body)).toEqual({
      liked: false,
      likes: 1
    })
    expect(botLikeSchema.parse((await call(BOB, 'DELETE', `/bots-library/bots/${bot.id}/like`)).body).likes).toBe(1)
    expect(await database.botLike.count()).toBe(1)
  })

  it('leaves one like when the same user presses many times at once', async () => {
    const bot = await botOf(ANN)

    const answers = await Promise.all(
      Array.from({ length: 10 }, () => call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`))
    )

    expect(answers.map(({ status }) => status)).toEqual(Array.from({ length: 10 }, () => 200))
    expect(await database.botLike.count({ where: { botId: bot.id } })).toBe(1)
    expect(await likesOf(bot.id)).toBe(1)
  })

  it('refuses the like of the owner, whose like counts for nothing', async () => {
    const bot = await botOf(ANN)

    expect(await call(ANN, 'PUT', `/bots-library/bots/${bot.id}/like`)).toMatchObject({
      status: 409,
      body: { code: API_ERROR_CODE.OwnBotLike }
    })
    expect(await database.botLike.count()).toBe(0)
    expect(
      myLikesSchema.parse((await call(ANN, 'POST', '/bots-library/likes/mine', { botIds: [bot.id] })).body)
    ).toEqual({
      liked: [],
      own: [bot.id]
    })
  })

  it('answers a bot that is not public as one that does not exist, whoever asks, and keeps the likes for its return', async () => {
    const hidden = await botOf(ANN, false)
    const bot = await botOf(ANN)
    const unknown = '00000000-0000-4000-8000-0000000000ff'
    await call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`)

    const missing = await call(BOB, 'PUT', `/bots-library/bots/${unknown}/like`)
    for (const id of [hidden.id, unknown, 'not-an-id']) {
      expect((await call(BOB, 'PUT', `/bots-library/bots/${id}/like`)).status).toBe(404)
      expect((await call(BOB, 'DELETE', `/bots-library/bots/${id}/like`)).status).toBe(404)
    }
    expect((await call(BOB, 'PUT', `/bots-library/bots/${hidden.id}/like`)).body).toEqual(missing.body)

    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: false })
    expect((await call(CAT, 'PUT', `/bots-library/bots/${bot.id}/like`)).status).toBe(404)
    expect((await call(BOB, 'DELETE', `/bots-library/bots/${bot.id}/like`)).status).toBe(404)
    expect(await database.botLike.count({ where: { botId: bot.id } })).toBe(1)

    await call(ANN, 'PUT', `/bots/${bot.id}/profile`, { published: true })
    expect(await likesOf(bot.id)).toBe(1)
  })

  it('tells a user which of the asked bots they liked, and nothing of who else did', async () => {
    const bot = await botOf(ANN)
    const hidden = await botOf(ANN, false)
    await call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`)
    await call(CAT, 'PUT', `/bots-library/bots/${bot.id}/like`)

    const asked = { botIds: [bot.id, hidden.id, '00000000-0000-4000-8000-0000000000ff'] }
    const mine = await call(BOB, 'POST', '/bots-library/likes/mine', asked)

    expect(mine.status).toBe(200)
    expect(mine.headers.get('cache-control')).toBe('no-store')
    expect(myLikesSchema.parse(mine.body)).toEqual({ liked: [bot.id], own: [] })
    expect(myLikesSchema.parse((await call(DAN, 'POST', '/bots-library/likes/mine', asked)).body)).toEqual({
      liked: [],
      own: []
    })
    for (const body of [{}, { botIds: [] }, { botIds: ['x'] }, { botIds: Array.from({ length: 25 }, () => bot.id) }]) {
      expect((await call(BOB, 'POST', '/bots-library/likes/mine', body)).status).toBe(400)
    }
  })

  it('loses the likes of an erased account with it', async () => {
    const bot = await botOf(ANN)
    await call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`)
    await call(CAT, 'PUT', `/bots-library/bots/${bot.id}/like`)
    expect(await likesOf(bot.id)).toBe(2)

    await database.user.delete({ where: { id: CAT.id } })

    expect(await likesOf(bot.id)).toBe(1)
  })

  it('turns a user away who asks too often, with 429, and no other user', async () => {
    const bot = await botOf(ANN)

    const statuses: number[] = []
    for (let press = 0; press < LIKE_WRITES_PER_WINDOW + 3; press += 1) {
      statuses.push((await call(DAN, press % 2 === 0 ? 'PUT' : 'DELETE', `/bots-library/bots/${bot.id}/like`)).status)
    }

    expect(statuses.slice(0, LIKE_WRITES_PER_WINDOW).every((status) => status === 200)).toBe(true)
    expect(statuses.slice(LIKE_WRITES_PER_WINDOW)).toEqual([429, 429, 429])
    const refused = await call(DAN, 'PUT', `/bots-library/bots/${bot.id}/like`)
    expect(refused.body).toMatchObject({ code: API_ERROR_CODE.TooManyAttempts })
    expect((await call(BOB, 'PUT', `/bots-library/bots/${bot.id}/like`)).status).toBe(200)
  })
})
