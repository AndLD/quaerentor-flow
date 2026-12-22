import { runSchema, testModeSchema, botSchema } from '@quaerentor/contracts'
import type { INestApplication } from '@nestjs/common'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { ownerConfiguration } from '../../../../packages/modules/test/support/owner-configuration.js'
import { createTestDatabase } from '../../../../packages/modules/test/integration/support/test-database.js'
import { migrateDatabase, createDatabase } from '@quaerentor/modules/database'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { PrismaTopicJudgements, settingsHashOf } from '@quaerentor/modules/test-mode'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'

describe('the routes of the test mode', () => {
  const cognito = new CognitoStub()
  let app: INestApplication
  let database: Database
  let drop: () => Promise<void>
  let url: string
  let ann: SignedInUser

  beforeAll(async () => {
    const test = await createTestDatabase('api_test_mode')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database, queue: new InMemoryJobQueue(), identity: stubIdentity(cognito) })
    )
    await app.listen(0)
    url = await app.getUrl()
    ann = await signedIn(url, cognito, 'ann@example.com')
    await raiseLimits(database, ann.id)
  })

  beforeEach(async () => {
    await database.run.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.serviceKey.deleteMany()
    await database.testResidenceAnswer.deleteMany()
    await database.testTopicJudgement.deleteMany()
    await database.testClosure.deleteMany()
    await database.user.update({ where: { id: ann.id }, data: { timeZone: 'Europe/Kyiv' } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await database.$disconnect()
    await drop()
  })

  async function call(
    method: string,
    path: string,
    body?: unknown,
    { user = ann, address }: { user?: SignedInUser; address?: string } = {}
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        cookie: user.cookie,
        ...(address !== undefined && { 'x-forwarded-for': address })
      },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json() }
  }

  const status = async (): Promise<ReturnType<typeof testModeSchema.parse>> =>
    testModeSchema.parse((await call('GET', '/test-mode')).body)

  const createBot = async (): Promise<string> => {
    const created = await call('POST', '/bots', {
      name: 'News',
      configuration: { ...ownerConfiguration, destinations: [] }
    })
    expect(created).toMatchObject({ status: 200 })
    return botSchema.parse(created.body).id
  }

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

  const startTest = (botId: string, timeZone = 'Europe/Kyiv'): Promise<{ status: number; body: unknown }> =>
    call('POST', `/bots/${botId}/runs/test`, { timeZone })

  it('asks where the user lives before the first test run, and keeps the answer', async () => {
    const botId = await createBot()
    await serviceKey()

    expect(await status()).toMatchObject({ residence: 'unanswered', ready: true, left: 5, leftToday: 3 })
    expect(await startTest(botId)).toMatchObject({ status: 403, body: { code: 'test_residence_needed' } })
    const answered = testModeSchema.parse((await call('PUT', '/test-mode/residence', { outside: true })).body)
    expect(answered.residence).toBe('outside')
    const started = await startTest(botId)
    expect(started.status).toBe(200)
    expect(runSchema.parse(started.body)).toMatchObject({ trigger: 'test', state: 'queued' })
    expect(await status()).toMatchObject({ left: 4, leftToday: 2 })
    expect((await call('GET', '/account/export')).body).toMatchObject({ testResidence: { outside: true } })
  })

  it('searches the web too where the service has a key of Tavily, and says whether it can', async () => {
    const botId = await createBot()
    await serviceKey()
    await call('PUT', '/test-mode/residence', { outside: true })
    const wider = (): Promise<{ status: number; body: unknown }> =>
      call('POST', `/bots/${botId}/runs/test`, { timeZone: 'Europe/Kyiv', wider: true })

    expect((await status()).wider).toBe(false)
    expect(runSchema.parse((await wider()).body)).not.toHaveProperty('wider')
    await database.run.updateMany({ data: { state: 'previewed' } })
    await database.serviceKey.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000e2',
        provider: 'tavily',
        label: 'web',
        record: 'sealed',
        hint: '…1234',
        fingerprint: 't',
        keyId: 'k',
        cap: 70,
        createdAt: new Date()
      }
    })

    expect((await status()).wider).toBe(true)
    expect(runSchema.parse((await wider()).body)).toMatchObject({ trigger: 'test', wider: true })
  })

  it('refuses a test run in a refused country, by the browser, the account or the user’s own word', async () => {
    const botId = await createBot()
    await serviceKey()
    await call('PUT', '/test-mode/residence', { outside: false })
    expect(await startTest(botId)).toMatchObject({ status: 403, body: { code: 'test_region' } })

    await call('PUT', '/test-mode/residence', { outside: true })
    expect(await startTest(botId, 'Europe/Berlin')).toMatchObject({ status: 403, body: { code: 'test_region' } })
    await database.user.update({ where: { id: ann.id }, data: { timeZone: 'Europe/London' } })
    expect((await status()).regionRefused).toBe(true)
    expect(await startTest(botId)).toMatchObject({ status: 403, body: { code: 'test_region' } })
  })

  it('starts no test run without a key of the service with room, and says so', async () => {
    const botId = await createBot()
    await call('PUT', '/test-mode/residence', { outside: true })

    expect((await status()).ready).toBe(false)
    expect(await startTest(botId)).toMatchObject({ status: 503, body: { code: 'test_busy' } })
  })

  it('refuses a second run of a bot while one runs, and a fourth in a day, saying when it opens', async () => {
    const botId = await createBot()
    await serviceKey()
    await call('PUT', '/test-mode/residence', { outside: true })

    expect((await startTest(botId)).status).toBe(200)
    expect(await startTest(botId)).toMatchObject({ status: 409, body: { code: 'preview_in_progress' } })
    for (let count = 0; count < 2; count += 1) {
      await database.run.updateMany({ where: { state: 'queued' }, data: { state: 'previewed' } })
      expect((await startTest(botId)).status).toBe(200)
    }
    await database.run.updateMany({ where: { state: 'queued' }, data: { state: 'previewed' } })
    expect(await startTest(botId)).toMatchObject({ status: 429, body: { code: 'test_runs_today' } })
    const after = await status()
    expect(after).toMatchObject({ left: 2, leftToday: 0 })
    expect(after.opensAt).toBeDefined()
    expect((await call('GET', '/bots/unknown/runs')).status).toBe(404)
  })

  it('keeps the limits of the test mode for a user whose every limit is unlimited: they guard the service’s own keys', async () => {
    await database.userLimitOverride.update({
      where: { userId: ann.id },
      data: { unlimited: ['bots', 'topicsPerBot', 'runsPer24Hours', 'fixedItemsPerBot', 'retentionDays'] }
    })
    try {
      const botId = await createBot()
      await serviceKey()
      await call('PUT', '/test-mode/residence', { outside: true })
      for (let count = 0; count < 3; count += 1) {
        expect((await startTest(botId)).status).toBe(200)
        await database.run.updateMany({ where: { state: 'queued' }, data: { state: 'previewed' } })
      }

      expect(await startTest(botId)).toMatchObject({ status: 429, body: { code: 'test_runs_today' } })
    } finally {
      await database.userLimitOverride.update({ where: { userId: ann.id }, data: { unlimited: [] } })
    }
  })

  it('gives no test run to a user an admin closed the test mode for', async () => {
    const botId = await createBot()
    await serviceKey()
    await call('PUT', '/test-mode/residence', { outside: true })
    await database.testClosure.create({ data: { userId: ann.id, closedAt: new Date() } })

    expect((await status()).closed).toBe(true)
    expect(await startTest(botId)).toMatchObject({ status: 403, body: { code: 'test_closed' } })
  })

  it("refuses a bot whose topics are not served, says which and why, and takes the user's report", async () => {
    const botId = await createBot()
    await serviceKey()
    await call('PUT', '/test-mode/residence', { outside: true })
    expect((await call('GET', `/bots/${botId}/test-refusal`)).body).toEqual({})
    const { configuration } = botSchema.parse((await call('GET', `/bots/${botId}`)).body)
    await new PrismaTopicJudgements(database).decide(
      ann.id,
      settingsHashOf(configuration),
      { refused: true, kind: 'sales', topic: 'Weapons' },
      new Date()
    )

    expect(await startTest(botId)).toMatchObject({ status: 422, body: { code: 'test_topic_refused' } })
    expect((await call('GET', `/bots/${botId}/test-refusal`)).body).toEqual({
      refusal: { kind: 'sales', topic: 'Weapons', reported: false }
    })
    expect((await call('POST', `/bots/${botId}/test-refusal/report`)).body).toEqual({
      refusal: { kind: 'sales', topic: 'Weapons', reported: true }
    })
  })

  it('limits the test runs of two accounts from one address, of which only a keyed hash is kept', async () => {
    const ben = await signedIn(url, cognito, 'ben@example.com')
    await raiseLimits(database, ben.id)
    await serviceKey()
    const address = '203.0.113.7'
    const statuses: number[] = []
    for (const user of [ann, ben]) {
      await call('PUT', '/test-mode/residence', { outside: true }, { user })
      const created = await call('POST', '/bots', { name: 'News', configuration: ownerConfiguration }, { user })
      const botId = botSchema.parse(created.body).id
      for (let count = 0; count < 3; count += 1) {
        const path = `/bots/${botId}/runs/test`
        const started = await call('POST', path, { timeZone: 'Europe/Kyiv' }, { user, address })
        statuses.push(started.status)
        if (started.status !== 200) expect(started.body).toMatchObject({ code: 'test_address_used' })
        await database.run.updateMany({ where: { state: 'queued' }, data: { state: 'previewed' } })
      }
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 429])
    const kept = await database.testRunAddress.findMany()
    expect(kept).toHaveLength(5)
    expect(JSON.stringify(kept)).not.toContain(address)
    await database.run.deleteMany()
    await database.botVersion.deleteMany()
    await database.bot.deleteMany()
    await database.user.delete({ where: { id: ben.id } })
  })

  it('gives a person of the waiting list no test run', async () => {
    await database.user.update({ where: { id: ann.id }, data: { access: 'waiting' } })

    expect(await call('GET', '/test-mode')).toMatchObject({ status: 403, body: { code: 'awaiting_approval' } })
    await database.user.update({ where: { id: ann.id }, data: { access: 'active' } })
  })

  it('is for a signed-in user alone', async () => {
    const response = await fetch(`${url}/api/test-mode`)

    expect(response.status).toBe(401)
  })
})
