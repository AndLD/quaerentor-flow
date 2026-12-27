import { botIdeaSchema, botIdeaQueue } from '@quaerentor/contracts'
import type { INestApplication } from '@nestjs/common'
import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createTestDatabase } from '../../../../packages/modules/test/integration/support/test-database.js'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'

describe('the routes of a bot set up from a sentence', () => {
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let app: INestApplication
  let database: Database
  let drop: () => Promise<void>
  let url: string
  let ann: SignedInUser

  beforeAll(async () => {
    const test = await createTestDatabase('api_bot_ideas')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, queue, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    ann = await signedIn(url, cognito, 'ann@example.com')
  })

  beforeEach(async () => {
    await database.botIdea.deleteMany()
    await database.serviceKey.deleteMany()
    await database.testResidenceAnswer.deleteMany()
    await database.userApiKey.deleteMany()
    await database.user.update({ where: { id: ann.id }, data: { timeZone: 'Europe/Kyiv' } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await database.$disconnect()
    await drop()
  })

  async function call(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: ann.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const ask = (): Promise<{ status: number; body: unknown }> =>
    call('POST', '/bot-ideas', { sentence: 'discounts on bikes in Kyiv', timeZone: 'Europe/Kyiv' })

  const serviceKey = (): Promise<unknown> =>
    database.serviceKey.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000e1',
        provider: 'gemini',
        label: 'one',
        record: 'sealed',
        hint: '…1234',
        fingerprint: 'f',
        keyId: 'k',
        cap: 10,
        createdAt: new Date()
      }
    })

  it("asks where the user lives before the service's key is spent, and then keeps and queues the request", async () => {
    await serviceKey()
    expect(await ask()).toMatchObject({ status: 403, body: { code: 'test_residence_needed' } })
    await call('PUT', '/test-mode/residence', { outside: true })

    const asked = await ask()
    expect(asked.status).toBe(200)
    const idea = botIdeaSchema.parse(asked.body)
    expect(idea.state).toBe('thinking')
    expect(await database.botIdea.findUniqueOrThrow({ where: { id: idea.id } })).toMatchObject({ ownKey: false })
    expect(await queue.holds(botIdeaQueue, idea.id)).toBe(true)
    expect((await call('GET', `/bot-ideas/${idea.id}`)).body).toEqual(idea)
  })

  it("asks the model on the user's own key with no service key and no question of where they live", async () => {
    expect(await ask()).toMatchObject({ status: 403 })
    await database.userApiKey.create({
      data: {
        userId: ann.id,
        provider: 'gemini',
        record: 'sealed',
        hint: '…1234',
        keyId: 'k',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    })
    expect(await ask()).toMatchObject({ status: 200, body: { state: 'thinking' } })
  })

  it("refuses the eleventh sentence of a day, and an idea that is not the user's", async () => {
    await serviceKey()
    await call('PUT', '/test-mode/residence', { outside: true })
    for (let count = 0; count < 10; count += 1) expect((await ask()).status).toBe(200)
    expect(await ask()).toMatchObject({ status: 429, body: { code: 'ideas_used' } })
    expect((await call('GET', '/bot-ideas/00000000-0000-4000-8000-000000000999')).status).toBe(404)
    expect((await call('GET', '/bot-ideas/nonsense')).status).toBe(400)
  })

  it('takes no sentence that is too short, or longer than the contract holds for anyone', async () => {
    for (const sentence of ['a', 'x'.repeat(4001)]) {
      expect((await call('POST', '/bot-ideas', { sentence, timeZone: 'Europe/Kyiv' })).status).toBe(400)
    }
  })

  describe("the longest sentence, a limit of the user's plan (I-227)", () => {
    const sentenceOf = (length: number): Promise<{ status: number; body: unknown }> =>
      call('POST', '/bot-ideas', { sentence: 'x'.repeat(length), timeZone: 'Europe/Kyiv' })
    const raise = (sentenceLength: number | null): Promise<unknown> =>
      database.userLimitOverride.upsert({
        where: { userId: ann.id },
        create: { userId: ann.id, sentenceLength, updatedAt: new Date() },
        update: { sentenceLength, updatedAt: new Date() }
      })

    beforeEach(async () => {
      await serviceKey()
      await call('PUT', '/test-mode/residence', { outside: true })
      await database.userLimitOverride.deleteMany()
      await database.serviceDefaults.deleteMany()
    })

    it('takes 500 characters of a user of the plan and refuses 501, naming the limit', async () => {
      expect((await sentenceOf(500)).status).toBe(200)
      expect(await sentenceOf(501)).toMatchObject({
        status: 422,
        body: { code: 'sentence_limit', message: expect.stringContaining('500') as string }
      })
      // The refused sentence is kept nowhere, and no day's request was spent on it
      expect(await database.botIdea.count()).toBe(1)
    })

    it('takes a longer sentence of a user whose limit was raised, up to 4000 and no more', async () => {
      await raise(2000)
      expect((await sentenceOf(2000)).status).toBe(200)
      expect(await sentenceOf(2001)).toMatchObject({ status: 422, body: { code: 'sentence_limit' } })
      await raise(4000)
      expect((await sentenceOf(4000)).status).toBe(200)
      expect((await sentenceOf(4001)).status).toBe(400)
    })

    it("takes the plan's limit that an admin set, which a user's lower number never lowers", async () => {
      await database.serviceDefaults.create({
        data: {
          planLimits: {
            free: {
              bots: 1,
              topicsPerBot: 2,
              runsPer24Hours: 2,
              fixedItemsPerBot: 0,
              retentionDays: 14,
              dataRequestTestsPerDay: 20,
              sentenceLength: 800
            }
          },
          updatedAt: new Date()
        }
      })
      expect((await sentenceOf(800)).status).toBe(200)
      expect((await sentenceOf(801)).status).toBe(422)
      await raise(100)
      expect((await sentenceOf(800)).status).toBe(200)
    })

    it('holds 500 where the limits of the plan were stored before the limit existed', async () => {
      await database.serviceDefaults.create({
        data: {
          planLimits: {
            free: {
              bots: 3,
              topicsPerBot: 2,
              runsPer24Hours: 2,
              fixedItemsPerBot: 0,
              retentionDays: 14,
              dataRequestTestsPerDay: 20
            }
          },
          updatedAt: new Date()
        }
      })
      expect((await sentenceOf(500)).status).toBe(200)
      expect((await sentenceOf(501)).status).toBe(422)
      expect(((await call('GET', '/account/limits')).body as { limits: { bots: number } }).limits.bots).toBe(3)
    })
  })
})
