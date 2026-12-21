import { telegramChatSchema, telegramLinkSchema } from '@quaerentor/contracts'
import type { INestApplication } from '@nestjs/common'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from '../../../../packages/modules/test/integration/support/test-database.js'
import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'

describe("the routes of a user's Telegram chat", () => {
  const cognito = new CognitoStub()
  let app: INestApplication
  let database: Database
  let drop: () => Promise<void>
  let url: string
  let ann: SignedInUser

  beforeAll(async () => {
    const test = await createTestDatabase('api_telegram_chat')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database, identity: stubIdentity(cognito), serviceBotName: 'flow_test_bot' })
    )
    await app.listen(0)
    url = await app.getUrl()
    ann = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await database.$disconnect()
    await drop()
  })

  const call = async (
    method: string,
    path: string,
    status: number,
    body?: unknown,
    cookie = ann.cookie
  ): Promise<unknown> => {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    expect([method, path, response.status]).toEqual([method, path, status])
    return response.json()
  }

  it('gives a link to the bot, tells what became of it, and leaves', async () => {
    expect(telegramChatSchema.parse(await call('GET', '/account/telegram', 200))).toEqual({ available: true })

    const link = telegramLinkSchema.parse(await call('POST', '/account/telegram/link', 201, {}))

    expect(link.url).toMatch(/^https:\/\/t\.me\/flow_test_bot\?start=[A-Za-z0-9_-]{22}$/)
    expect(telegramChatSchema.parse(await call('GET', '/account/telegram', 200)).link?.state).toBe('waiting')
    await call('DELETE', '/account/telegram', 404)
    await database.telegramChat.create({
      data: { userId: ann.id, chatId: 1n, name: '@ann', joinedAt: new Date() }
    })
    expect(await call('DELETE', '/account/telegram', 200)).toEqual({ deleted: true })
  })

  it('is for a signed-in user alone', async () => {
    await call('GET', '/account/telegram', 401, undefined, '')
    await call('POST', '/account/telegram/link', 401, {}, '')
  })

  it('offers nothing where the service has no bot', async () => {
    const bare = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito) }))
    await bare.listen(0)
    const bareUrl = await bare.getUrl()
    const bob = await signedIn(bareUrl, cognito, 'bob@example.com')

    const response = await fetch(`${bareUrl}/api/account/telegram/link`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: bob.cookie },
      body: '{}'
    })

    expect(response.status).toBe(503)
    await bare.close()
  })
})
