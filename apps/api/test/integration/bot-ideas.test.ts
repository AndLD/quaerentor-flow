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

  it('takes no sentence that is too short or too long', async () => {
    for (const sentence of ['a', 'x'.repeat(501)]) {
      expect((await call('POST', '/bot-ideas', { sentence, timeZone: 'Europe/Kyiv' })).status).toBe(400)
    }
  })
})
