import {
  apiErrorSchema,
  channelConnectionAnswerSchema,
  userTelegramBotSchema,
  userTelegramBotsSchema
} from '@quaerentor/contracts'
import type { INestApplication } from '@nestjs/common'
import { createDatabase, migrateDatabase, type Database } from '@quaerentor/modules/database'
import { HybridSecretEncrypter, generateSecretKeyPair } from '@quaerentor/modules/secrets'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createTestDatabase } from '../../../../packages/modules/test/integration/support/test-database.js'
import { TelegramBotsStub } from '../../../../packages/modules/test/support/telegram-bots/telegram-stub.js'
import { createApp } from '../../src/create-app.js'
import { environmentSchema } from '../../src/environment.js'
import { testServices } from '../support/services.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'

const TOKEN = `50000:${'own'.repeat(11)}`

describe("the routes of a user's Telegram bots and of the connecting of a channel", () => {
  const cognito = new CognitoStub()
  const telegram = new TelegramBotsStub()
  let app: INestApplication
  let database: Database
  let drop: () => Promise<void>
  let url: string
  let ann: SignedInUser
  let botId: string

  beforeAll(async () => {
    const test = await createTestDatabase('api_telegram_bots')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await cognito.start()
    await telegram.start()
    telegram.add({ id: 50000, username: 'ann_news_bot', name: 'Ann news', token: TOKEN })
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        serviceBotName: 'flow_test_bot',
        telegramApiUrl: telegram.url,
        encrypter: new HybridSecretEncrypter(generateSecretKeyPair('test').publicKey)
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    ann = await signedIn(url, cognito, 'ann@example.com')
    const created = await call('POST', '/bots', 200, {
      name: 'News',
      configuration: {
        description: 'News of the city',
        topics: [{ id: 'city', name: 'City', icon: '🏙' }],
        include: [{ topicId: 'city', queries: ['city news'], words: ['city'] }],
        sources: { sources: [] },
        schedule: { times: ['09:00'] },
        retention: { enabled: false, days: 30 }
      }
    })
    botId = (created as { id: string }).id
  })

  afterAll(async () => {
    await app.close()
    await telegram.stop()
    await cognito.stop()
    await database.$disconnect()
    await drop()
  })

  async function call(
    method: string,
    path: string,
    status: number,
    body?: unknown,
    cookie = ann.cookie
  ): Promise<unknown> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const answer: unknown = await response.json()
    expect([method, path, response.status, response.status === status ? '' : answer]).toEqual([
      method,
      path,
      status,
      ''
    ])
    return answer
  }

  const codeOf = async (method: string, path: string, status: number, body?: unknown): Promise<string> =>
    apiErrorSchema.parse(await call(method, path, status, body)).code

  it("keeps a pasted bot, answers its hint only, and tells whether the user's Telegram is joined", async () => {
    expect(userTelegramBotsSchema.parse(await call('GET', '/account/telegram-bots', 200))).toEqual({
      manager: 'flow_test_bot',
      joined: false,
      bots: []
    })
    expect(await codeOf('POST', '/account/telegram-bots', 400, { token: `1:${'z'.repeat(35)}` })).toBe(
      'validation_failed'
    )
    expect(await codeOf('POST', '/account/telegram-bots', 422, { token: `10000:${'z'.repeat(35)}` })).toBe(
      'secret_refused'
    )

    const kept = userTelegramBotSchema.parse(await call('POST', '/account/telegram-bots', 201, { token: TOKEN }))

    expect(kept).toMatchObject({ username: 'ann_news_bot', kind: 'own' })
    const answer = JSON.stringify(await call('GET', '/account/telegram-bots', 200))
    expect(answer).not.toContain(TOKEN)
  })

  it('starts, confirms and ends the connecting of a channel', async () => {
    const [bot] = userTelegramBotsSchema.parse(await call('GET', '/account/telegram-bots', 200)).bots
    const body = { telegramBotId: bot?.id }
    expect(channelConnectionAnswerSchema.parse(await call('GET', `/bots/${botId}/channel-connection`, 200))).toEqual({})
    expect(await codeOf('POST', `/bots/${botId}/channel-connection`, 409, body)).toBe('telegram_not_joined')
    await database.telegramChat.create({ data: { userId: ann.id, chatId: 111n, name: '@ann', joinedAt: new Date() } })

    const started = channelConnectionAnswerSchema.parse(
      await call('POST', `/bots/${botId}/channel-connection`, 200, body)
    )

    expect(started.connection).toMatchObject({ state: 'waiting', bot: { username: 'ann_news_bot' } })
    await call('POST', `/bots/${botId}/channel-connection/confirm`, 404)
    await database.channelConnection.update({ where: { botId }, data: { state: 'shared', sharedWith: ['Sport'] } })
    const confirmed = channelConnectionAnswerSchema.parse(
      await call('POST', `/bots/${botId}/channel-connection/confirm`, 200)
    )
    expect(confirmed.connection).toMatchObject({ state: 'confirmed', sharedWith: ['Sport'] })
    expect(await call('DELETE', `/bots/${botId}/channel-connection`, 200)).toEqual({ deleted: true })
    await call('DELETE', `/bots/${botId}/channel-connection`, 404)
  })

  it('serves a signed-in user alone, and no bot of another', async () => {
    await call('GET', '/account/telegram-bots', 401, undefined, '')
    await call('GET', `/bots/${botId}/channel-connection`, 401, undefined, '')
    const eve = await signedIn(url, cognito, 'eve@example.com')
    await call('GET', `/bots/${botId}/channel-connection`, 404, undefined, eve.cookie)
    await call('POST', `/bots/${botId}/channel-connection`, 404, { telegramBotId: ann.id }, eve.cookie)
    await call('DELETE', `/bots/${botId}/channel-connection`, 404, undefined, eve.cookie)
  })

  it("has no place for the service's bot's token: the API's environment knows its name alone", () => {
    expect(Object.keys(environmentSchema.shape)).toContain('SERVICE_TELEGRAM_BOT_NAME')
    expect(Object.keys(environmentSchema.shape)).not.toContain('SERVICE_TELEGRAM_BOT_TOKEN')
  })
})
