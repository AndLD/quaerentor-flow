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
import { botKeyPlace } from '@quaerentor/modules/accounts'
import { createApp } from '../../src/create-app.js'
import { keyCheckOf } from '@quaerentor/modules/search'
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
/** A key made for one bot alone: no other value holds a part of it but its last four characters. */
const BOT_KEY = 'AIzaSy-MARKED-own-key-of-a-bot-only-qrst'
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
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        // The providers of the users' keys: they know one key, and the model's answers an unknown one as Gemini does
        const key = request.headers['x-goog-api-key'] ?? request.headers.authorization?.replace('Bearer ', '')
        if (request.url === '/usage' || String(request.url).startsWith('/v1beta/')) {
          const unknown = { error: { details: [{ reason: 'API_KEY_INVALID' }] } }
          const known = key === KEY || key === BOT_KEY
          response
            .writeHead(known ? 200 : 400, { 'content-type': 'application/json' })
            .end(JSON.stringify(known ? {} : unknown))
          return
        }
        const good = String(request.url).startsWith(`/bot${TOKEN}/`)
        const { chat_id: chat } = JSON.parse(Buffer.concat(chunks).toString()) as { chat_id?: string }
        // In a channel of this name the token's bot may not delete messages
        const member = { status: 'administrator', can_post_messages: true, can_delete_messages: chat !== '@no_delete' }
        const result = request.url?.endsWith('/getMe') === true ? { id: 7, is_bot: true } : member
        response
          .writeHead(good ? 200 : 401, { 'content-type': 'application/json' })
          .end(JSON.stringify(good ? { ok: true, result } : { ok: false, error_code: 401 }))
      })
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
    const stubUrl = `http://localhost:${String((telegram.address() as AddressInfo).port)}`
    app = await createApp(
      { logger },
      testServices({
        database: test.database,
        identity: stubIdentity(cognito),
        encrypter: new HybridSecretEncrypter(keys.publicKey),
        telegramApiUrl: stubUrl,
        keyCheck: keyCheckOf({ tavilyApiUrl: stubUrl, geminiApiUrl: stubUrl })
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

  it("keeps a data request's secret by its name, shows its hint only, and tests a request under the guards", async () => {
    const configuration = {
      ...owner,
      topics: (owner as unknown as { topics: { fixedItems?: { kind: string; requests?: object[] }[] }[] }).topics.map(
        (topic) => ({
          ...topic,
          fixedItems: (topic.fixedItems ?? []).map((item) =>
            item.kind === 'api'
              ? {
                  ...item,
                  requests: (item.requests ?? []).map((one) => ({ ...one, headers: { 'X-Key': '{secret:API_KEY}' } }))
                }
              : item
          )
        })
      )
    }
    const bot = botSchema.parse((await call('POST', '/bots', { name: 'Keyed', configuration })).body)
    const path = `/bots/${bot.id}/request-secrets`

    const saved = await call('PUT', `${path}/API_KEY`, { value: KEY, origins: ['https://bank.gov.ua'] })
    const spare = await call('PUT', `${path}/SPARE`, { value: KEY, origins: [] })
    const listed = await call('GET', path)
    const badName = await call('PUT', `${path}/nbu-rates%2Fusd`, { value: KEY, origins: [] })
    const inUse = await call('DELETE', `${path}/API_KEY`)
    const unused = await call('DELETE', `${path}/SPARE`)
    const elsewhere = await call('PUT', '/bots/00000000-0000-4000-8000-000000000000/request-secrets/API_KEY', {
      value: KEY,
      origins: []
    })
    const tested = await call('POST', `/bots/${bot.id}/fixed-item-tests`, {
      requests: [{ url: 'https://127.0.0.1/rates?k={secret:API_KEY}', headers: { 'X-Key': '{secret:API_KEY}' } }],
      secrets: [{ name: 'API_KEY', value: KEY }]
    })
    const missing = await call('POST', `/bots/${bot.id}/fixed-item-tests`, {
      requests: [{ url: 'https://example.com/{secret:API_KEY}' }]
    })
    const unknown = await call('POST', '/bots/00000000-0000-4000-8000-000000000000/fixed-item-tests', {
      requests: [{ url: 'https://example.com/' }]
    })

    expect(saved.body).toMatchObject({
      name: 'API_KEY',
      hint: '…-xyz',
      origins: ['https://bank.gov.ua'],
      unbound: []
    })
    expect(spare.status).toBe(200)
    expect(listed.body).toMatchObject({ secrets: [{ name: 'API_KEY', hint: '…-xyz' }, { name: 'SPARE' }] })
    expect(badName.status).toBe(400)
    expect([inUse.status, apiErrorSchema.parse(inUse.body).code]).toEqual([409, 'request_secret_in_use'])
    expect(apiErrorSchema.parse(inUse.body).message).toContain('nbu-rates/usd')
    expect(unused.body).toEqual({ deleted: true })
    expect(((await call('GET', path)).body as { secrets: unknown[] }).secrets).toHaveLength(1)
    expect([elsewhere.status, unknown.status]).toEqual([404, 404])
    expect(tested.body).toMatchObject({
      answers: [{ requestId: 'main', problem: { code: 'refused', detail: 'forbidden-address' } }]
    })
    expect(missing.body).toMatchObject({
      answers: [{ requestId: 'main', problem: { code: 'key_missing', detail: 'API_KEY' } }]
    })
    const row = await database.requestSecret.findUniqueOrThrow({
      where: { botId_name: { botId: bot.id, name: 'API_KEY' } }
    })
    expect(row.record).not.toContain(KEY)
    expect(`${answers.join()}${lines.join()}`).not.toContain(KEY)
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

  it('adds a channel with its token only when the token may delete there, and no answer or log line holds it', async () => {
    const bot = botSchema.parse((await call('POST', '/bots', { name: 'Channels', configuration: owner })).body)
    const [first] = bot.configuration.destinations
    const add = (channel: string, token = TOKEN): Promise<{ status: number; body: unknown }> =>
      call('POST', `/bots/${bot.id}/destinations`, {
        version: bot.version,
        token,
        destination: { ...first, id: 'second', channel }
      })

    const wrong = await add('@second_news', REFUSED)
    const keeps = await add('@no_delete')
    const added = botSchema.parse((await add('@second_news')).body)

    expect([wrong.status, apiErrorSchema.parse(wrong.body).code]).toEqual([422, 'secret_refused'])
    expect([keeps.status, apiErrorSchema.parse(keeps.body).code]).toEqual([422, 'channel_no_delete_right'])
    expect(added.configuration.destinations.map(({ channel }) => channel)).toContain('@second_news')
    expect(added.tokens).toEqual([expect.objectContaining({ destinationId: 'second', hint: '…Dsaw' })])
    expect(botSchema.parse((await call('GET', `/bots/${bot.id}`)).body).version).toBe(bot.version + 1)
    for (const text of [...answers, ...lines]) expect(text).not.toContain(TOKEN)
  })

  it('checks a key with its provider, keeps it encrypted with its state, and no answer or log line holds it', async () => {
    const unknown = `AIzaSy-${'u'.repeat(30)}`

    const refused = await call('PUT', '/account/keys/gemini', { key: unknown })
    const saved = await call('PUT', '/account/keys/gemini', { key: KEY })
    const listed = await call('GET', '/account/keys')

    expect([refused.status, apiErrorSchema.parse(refused.body).code]).toEqual([422, 'secret_refused'])
    expect(saved.body).toMatchObject({ provider: 'gemini', hint: '…-xyz', state: 'valid' })
    expect(listed.body).toMatchObject({ keys: [{ provider: 'gemini', state: 'valid' }] })
    const { record } = await database.userApiKey.findUniqueOrThrow({
      where: { userId_provider: { userId: ANN.id, provider: 'gemini' } }
    })
    expect(record).not.toContain(KEY)
    for (const text of [...answers, ...lines]) {
      expect(text).not.toContain(KEY)
      expect(text).not.toContain(unknown)
    }
  })

  it("keeps a bot's own key as the account's is, and no answer, log line, export, copy or public view holds it", async () => {
    await database.user.update({ where: { id: ANN.id }, data: { name: 'Ann Smith' } })
    const bot = botSchema.parse(
      (await call('POST', '/bots', { name: 'Own keys', configuration: { ...owner, tags: ['News'] } })).body
    )
    const wrongPlace = botSchema.parse((await call('POST', '/bots', { name: 'Other', configuration: owner })).body)
    const unknown = `AIzaSy-${'w'.repeat(30)}`

    const refused = await call('PUT', `/bots/${bot.id}/keys/gemini`, { key: unknown })
    const saved = await call('PUT', `/bots/${bot.id}/keys/gemini`, { key: BOT_KEY })
    const listed = await call('GET', `/bots/${bot.id}/keys`)
    const others = await call('GET', `/bots/${wrongPlace.id}/keys`)
    const ofUser = await call('GET', '/account/keys/bots')
    const strange = await call('GET', '/bots/not-an-id/keys')
    const nobody = await call('PUT', '/bots/00000000-0000-4000-8000-000000000000/keys/gemini', { key: BOT_KEY })
    const noProvider = await call('PUT', `/bots/${bot.id}/keys/bing`, { key: BOT_KEY })

    expect([refused.status, apiErrorSchema.parse(refused.body).code]).toEqual([422, 'secret_refused'])
    expect(saved.body).toMatchObject({ provider: 'gemini', hint: '…qrst', state: 'valid' })
    expect(listed.body).toMatchObject({ keys: [{ provider: 'gemini', hint: '…qrst', state: 'valid' }] })
    expect(others.body).toEqual({ keys: [], serviceKeys: false, accountProviders: ['gemini'] })
    expect(ofUser.body).toEqual({ bots: [{ botId: bot.id, name: 'Own keys', providers: ['gemini'] }] })
    expect([strange.status, nobody.status, noProvider.status]).toEqual([404, 404, 404])
    // The account's own key is a record of its own, and the bot's another that opens at its place only
    const { record } = await database.botApiKey.findUniqueOrThrow({
      where: { botId_provider: { botId: bot.id, provider: 'gemini' } }
    })
    const cipher = new HybridSecretCipher(keys.publicKey, keys.privateKey)
    expect(record).not.toContain(BOT_KEY)
    expect(cipher.decrypt(record, botKeyPlace(bot.id, 'gemini'))).toBe(BOT_KEY)
    expect(() => cipher.decrypt(record, botKeyPlace(wrongPlace.id, 'gemini'))).toThrow()

    // Every other way the bot leaves the service: its read, its list, its copy, the export and the public view
    await call('GET', `/bots/${bot.id}`)
    await call('GET', '/bots')
    const copy = botSchema.parse((await call('POST', `/bots/${bot.id}/duplicate`, { name: 'Copied' })).body)
    expect((await call('PUT', `/bots/${bot.id}/profile`, { published: true })).status).toBe(200)
    const publicView = await fetch(`${url}/api/bots-library/bots/${bot.id}`)
    const publicText = await publicView.text()
    const exported = await call('GET', '/account/export')
    expect(exported.status).toBe(200)
    expect(publicView.status).toBe(200)
    expect(JSON.stringify(exported.body)).toContain('"provider":"gemini"')
    expect(await database.botApiKey.count({ where: { botId: copy.id } })).toBe(0)
    expect(publicText).not.toContain('qrst')
    for (const text of [...answers, ...lines, publicText]) {
      expect(text).not.toContain(BOT_KEY)
      expect(text).not.toContain(unknown)
    }

    // Another user's bot is not reachable, and a deleted bot's keys are erased with it, the account's staying
    const BOB = await signedIn(url, cognito, 'bob@example.com')
    const asBob = (method: string, path: string): Promise<Response> =>
      fetch(`${url}/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie: BOB.cookie },
        ...(method === 'PUT' && { body: JSON.stringify({ key: BOT_KEY }) })
      })
    const path = `/bots/${bot.id}/keys/gemini`
    expect([
      (await asBob('PUT', path)).status,
      (await asBob('GET', `/bots/${bot.id}/keys`)).status,
      (await asBob('DELETE', path)).status
    ]).toEqual([404, 404, 404])
    expect(await database.botApiKey.count({ where: { botId: bot.id } })).toBe(1)
    await call('PUT', '/account/keys/gemini', { key: KEY })
    expect((await call('DELETE', `/bots/${bot.id}`)).status).toBe(200)
    expect(await database.botApiKey.count({ where: { botId: bot.id } })).toBe(0)
    expect(await database.userApiKey.count({ where: { userId: ANN.id, provider: 'gemini' } })).toBe(1)
  })

  it('holds an encrypter that cannot open what it stored', () => {
    expect('decrypt' in app.get<object>(SECRET_ENCRYPTER)).toBe(false)
  })
})
