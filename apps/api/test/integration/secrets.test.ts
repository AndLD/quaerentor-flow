import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Writable } from 'node:stream'
import { readFileSync } from 'node:fs'
import type { INestApplication } from '@nestjs/common'
import { apiErrorSchema, botSchema } from '@quaerentor/contracts'
import type { Database } from '@quaerentor/modules/database'
import { createLogger, NestLogger } from '@quaerentor/modules/logging'
import { SECRET_ENCRYPTER } from '@quaerentor/modules/nest'
import { generateSecretKeyPair, HybridSecretCipher, HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { tokenPlace } from '@quaerentor/modules/bots'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { raiseLimits } from '../../../../packages/modules/test/support/plans/raise-limits.js'
import { signedIn, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { testServices } from '../support/services.js'
import { createTestDatabase } from './support/test-database.js'

// Needs Node.js 24.7 or later, as the service runs on (record 0008)

const owner = JSON.parse(
  readFileSync(
    new URL('../../../../packages/contracts/test/fixtures/owner-configuration.json', import.meta.url),
    'utf8'
  )
) as Record<string, unknown>
const TOKEN = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw'
const REFUSED = '987654321:BBHdqTcvCH1vGWJxfSeofSAs0K5PALDzzz'
const KEY = 'AIzaSyD-a-users-own-key-of-the-model-xyz'
const keys = generateSecretKeyPair('2026-12')

describe("the API's secrets", () => {
  let app: INestApplication
  let url: string
  let telegram: Server
  let drop: () => Promise<void>
  let ANN: SignedInUser
  const cognito = new CognitoStub()
  let database: Database
  const lines: string[] = []
  const answers: string[] = []

  async function call(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie: ANN.cookie },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    answers.push(text)
    return { status: response.status, body: JSON.parse(text) as unknown }
  }

  beforeAll(async () => {
    // Telegram's stub: one token is a bot's, any other is refused as Telegram refuses it
    telegram = createServer((request, response) => {
      const good = request.url === `/bot${TOKEN}/getMe`
      response
        .writeHead(good ? 200 : 401, { 'content-type': 'application/json' })
        .end(JSON.stringify(good ? { ok: true, result: { is_bot: true } } : { ok: false, error_code: 401 }))
    })
    await new Promise<void>((resolve) => telegram.listen(0, resolve))
    const test = await createTestDatabase('api_secrets')
    drop = test.drop
    database = test.database
    const destination = new Writable({
      write(chunk: Buffer, _encoding, done): void {
        lines.push(chunk.toString())
        done()
      }
    })
    const logger = new NestLogger(createLogger({ service: 'api', level: 'trace', destination }))
    await cognito.start()
    app = await createApp(
      { logger },
      testServices({
        database: test.database,
        identity: stubIdentity(cognito),
        encrypter: new HybridSecretEncrypter(keys.publicKey),
        telegramApiUrl: `http://localhost:${String((telegram.address() as AddressInfo).port)}`
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    ANN = await signedIn(url, cognito, 'ann@example.com')
    await raiseLimits(database, ANN.id)
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    telegram.close()
    await drop()
  })

  it("keeps a destination's token checked and encrypted, and no answer and no log line holds it", async () => {
    const bot = botSchema.parse((await call('POST', '/bots', { name: 'News', configuration: owner })).body)

    const saved = await call('PUT', `/bots/${bot.id}/destinations/main/token`, { token: TOKEN })
    const refused = await call('PUT', `/bots/${bot.id}/destinations/main/token`, { token: REFUSED })
    const malformed = await call('PUT', `/bots/${bot.id}/destinations/main/token`, { token: 'nonsense' })
    const read = botSchema.parse((await call('GET', `/bots/${bot.id}`)).body)
    await call('GET', '/bots')
    await call('PUT', '/account/keys/gemini', { key: KEY })
    await call('GET', '/account/keys')

    expect(saved.body).toMatchObject({ destinationId: 'main', hint: '…Dsaw' })
    expect([refused.status, apiErrorSchema.parse(refused.body).code]).toEqual([422, 'secret_refused'])
    expect(malformed.status).toBe(400)
    expect(read.tokens).toEqual([expect.objectContaining({ destinationId: 'main', hint: '…Dsaw' })])
    const { record: row } = await database.botSecret.findUniqueOrThrow({
      where: { botId_destinationId: { botId: bot.id, destinationId: 'main' } }
    })
    expect(row).not.toContain(TOKEN)
    expect(new HybridSecretCipher(keys.publicKey, keys.privateKey).decrypt(row, tokenPlace(bot.id, 'main'))).toBe(TOKEN)
    expect(lines.length).toBeGreaterThan(0)
    for (const text of [...answers, ...lines]) {
      expect(text).not.toContain(TOKEN)
      expect(text).not.toContain(REFUSED)
      expect(text).not.toContain(KEY)
    }
  })

  it('holds an encrypter that cannot open what it stored', () => {
    expect('decrypt' in app.get<object>(SECRET_ENCRYPTER)).toBe(false)
  })
})
