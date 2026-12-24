import { randomUUID } from 'node:crypto'
import { SecretRefused, type SecretCipher, type SecretPlace } from '@quaerentor/kernel'
import { apiKeyPlace, botKeyPlace } from '../../src/accounts/application/api-keys.js'
import { PrismaApiKeyRepository } from '../../src/accounts/infrastructure/prisma-api-key-repository.js'
import { PrismaBotKeyRepository } from '../../src/accounts/infrastructure/prisma-bot-key-repository.js'
import { requestSecretName, requestSecretPlace, tokenPlace } from '../../src/bots/application/token-place.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { PrismaDestinationTokenRepository } from '../../src/bots/infrastructure/prisma-destination-token-repository.js'
import { PrismaRequestSecretRepository } from '../../src/bots/infrastructure/prisma-request-secret-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { rotationCommand, createSecretRotation, type SecretRotation } from '../../src/secret-rotation/index.js'
import { generateSecretKeyPair, HybridSecretCipher } from '../../src/secrets/index.js'
import { serviceKeyPlace } from '../../src/service-keys/application/service-key.js'
import { PrismaServiceKeyRepository } from '../../src/service-keys/infrastructure/prisma-service-key-repository.js'
import { userBotPlace } from '../../src/telegram-bots/application/token-place.js'
import { PrismaUserBotRepository } from '../../src/telegram-bots/infrastructure/prisma-user-bot-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const at = new Date('2026-12-31T10:00:00Z')
const SILENT = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const PROBE = 'secret_rotation'

/** A cipher that counts the records it opens and seals, and can fail at the n-th opening, as a process killed in a batch does. */
class CountingCipher implements SecretCipher {
  sealed = 0
  opened = 0
  failAt: number | null = null

  constructor(private readonly inner: HybridSecretCipher) {}

  encrypt(value: string, place: SecretPlace): string {
    if (place.table !== PROBE) this.sealed += 1
    return this.inner.encrypt(value, place)
  }

  keyIdOf(record: string): string {
    return this.inner.keyIdOf(record)
  }

  decrypt(record: string, place: SecretPlace): string {
    if (place.table === PROBE) return this.inner.decrypt(record, place)
    this.opened += 1
    if (this.failAt === this.opened) throw new SecretRefused('the process was killed here')
    return this.inner.decrypt(record, place)
  }
}

describe('the job that moves the stored secrets to a new key pair', () => {
  let database: Database
  let drop: () => Promise<void>
  const oldPair = generateSecretKeyPair('first')
  const newPair = generateSecretKeyPair('second')
  const sealedByOld = new HybridSecretCipher(oldPair.publicKey, oldPair.privateKey)
  /** Opens with the second key pair alone: what the service holds once the first is retired */
  const secondOnly = new HybridSecretCipher(newPair.publicKey, newPair.privateKey)
  const expected = new Map<string, { place: SecretPlace; value: string }>()

  const keep = (
    cipher: SecretCipher,
    value: string,
    place: SecretPlace
  ): { record: string; keyId: string; hint: string } => {
    const record = cipher.encrypt(value, place)
    expected.set(record, { place, value })
    return { record, keyId: cipher.keyIdOf(record), hint: `…${value.slice(-4)}` }
  }

  /** The rotating process: the new public key, and the private keys of both pairs */
  const rotationWith = (cipher: SecretCipher, batch = 2): SecretRotation =>
    createSecretRotation(database, cipher, SILENT, batch)
  const rotatingCipher = (): CountingCipher =>
    new CountingCipher(new HybridSecretCipher(newPair.publicKey, `${oldPair.privateKey},${newPair.privateKey}`))

  const seed = async (cipher: SecretCipher): Promise<number> => {
    const tokens = new PrismaDestinationTokenRepository(database)
    const requests = new PrismaRequestSecretRepository(database)
    const keys = new PrismaApiKeyRepository(database)
    const botKeys = new PrismaBotKeyRepository(database)
    const userBots = new PrismaUserBotRepository(database)
    const serviceKeys = new PrismaServiceKeyRepository(database)
    for (const destinationId of ['d1', 'd2', 'd3']) {
      await tokens.save({
        botId: BOT,
        destinationId,
        ...keep(cipher, `token-${destinationId}-abcd`, tokenPlace(BOT, destinationId)),
        at
      })
    }
    for (const header of ['x-api-key', 'authorization']) {
      const name = requestSecretName('fixed', 'r1', header)
      await requests.save({
        botId: BOT,
        name,
        ...keep(cipher, `header-${header}-wxyz`, requestSecretPlace(BOT, name)),
        at
      })
    }
    for (const userId of [ANN, BOB]) {
      for (const provider of ['tavily', 'gemini'] as const) {
        const sealed = keep(cipher, `${provider}-key-of-${userId.slice(-1)}`, apiKeyPlace(userId, provider))
        await keys.save({ userId, provider, ...sealed, state: 'valid', at })
      }
    }
    // A bot's own keys, of both providers, apart from the account's
    for (const provider of ['tavily', 'gemini'] as const) {
      const sealed = keep(cipher, `${provider}-own-key-of-the-bot`, botKeyPlace(BOT, provider))
      await botKeys.save(ANN, { botId: BOT, provider, ...sealed, state: 'valid', at })
    }
    for (const [number, userId] of [ANN, BOB].entries()) {
      const id = randomUUID()
      await userBots.save({
        id,
        userId,
        telegramBotId: String(7000 + number),
        username: `user_${String(number)}_bot`,
        name: 'Bot',
        kind: 'own',
        ...keep(cipher, `${String(number)}:telegram-token-lmno`, userBotPlace(id)),
        createdAt: at,
        updatedAt: at
      })
    }
    for (const provider of ['gemini', 'tavily'] as const) {
      const id = randomUUID()
      await serviceKeys.add({
        id,
        provider,
        label: `the service's ${provider}`,
        ...keep(cipher, `service-${provider}-key`, serviceKeyPlace(id)),
        fingerprint: randomUUID(),
        cap: 3,
        prices: { inputPerMillionTokens: 0, outputPerMillionTokens: 0, perRequest: 0 },
        createdAt: at
      })
    }
    return expected.size
  }

  /** Every stored record, with the place it was made for */
  const stored = async (): Promise<string[]> => [
    ...(await database.botSecret.findMany()).map((row) => row.record),
    ...(await database.requestSecret.findMany()).map((row) => row.record),
    ...(await database.userApiKey.findMany()).map((row) => row.record),
    ...(await database.botApiKey.findMany()).map((row) => row.record),
    ...(await database.userTelegramBot.findMany()).map((row) => row.record),
    ...(await database.serviceKey.findMany()).map((row) => row.record)
  ]

  /** The place of each stored record is found again from the table, so that no record is judged by what the test remembers of it */
  const placeOfRow = async (): Promise<Map<string, SecretPlace>> => {
    const places = new Map<string, SecretPlace>()
    for (const row of await database.botSecret.findMany())
      places.set(row.record, tokenPlace(row.botId, row.destinationId))
    for (const row of await database.requestSecret.findMany())
      places.set(row.record, requestSecretPlace(row.botId, row.name))
    for (const row of await database.userApiKey.findMany())
      places.set(row.record, apiKeyPlace(row.userId, row.provider))
    for (const row of await database.botApiKey.findMany()) places.set(row.record, botKeyPlace(row.botId, row.provider))
    for (const row of await database.userTelegramBot.findMany()) places.set(row.record, userBotPlace(row.id))
    for (const row of await database.serviceKey.findMany()) places.set(row.record, serviceKeyPlace(row.id))
    return places
  }

  /** Every stored record opens with the second key pair alone, at its place, to the value that was kept: none lost, none of the first pair */
  const expectAllOnTheSecond = async (count: number): Promise<void> => {
    const records = await stored()
    const places = await placeOfRow()
    expect(records).toHaveLength(count)
    const values = [...expected.values()].map(({ value }) => value).sort()
    expect(records.map((record) => secondOnly.decrypt(record, places.get(record) as SecretPlace)).sort()).toEqual(
      values
    )
    expect(new Set(records.map((record) => secondOnly.keyIdOf(record)))).toEqual(new Set(['second']))
    expect(() =>
      new HybridSecretCipher(oldPair.publicKey, oldPair.privateKey).decrypt(
        records[0] ?? '',
        places.get(records[0] ?? '') as SecretPlace
      )
    ).toThrow(SecretRefused)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('secret_rotation')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
    await createUser(database, BOB, at)
    await new PrismaBotRepository(database).create(
      {
        id: BOT,
        userId: ANN,
        name: 'News',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: ownerConfiguration,
        tokens: [],
        createdAt: at,
        updatedAt: at
      },
      10
    )
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  let total = 0
  beforeEach(async () => {
    await database.botSecret.deleteMany()
    await database.requestSecret.deleteMany()
    await database.userApiKey.deleteMany()
    await database.botApiKey.deleteMany()
    await database.userTelegramBot.deleteMany()
    await database.serviceKey.deleteMany()
    expected.clear()
    total = await seed(sealedByOld)
  })

  it('moves the users keys and the services keys to the second key pair, and the first is retired', async () => {
    const rotation = rotationWith(rotatingCipher())
    const lines: string[] = []

    expect(await rotationCommand(['check', 'first'], rotation, (line) => lines.push(line))).toBe(1)
    // A mistyped id does not make the check clear while records still name the first pair
    expect(await rotationCommand(['check', 'frist'], rotation, () => undefined)).toBe(1)
    expect(await rotationCommand(['run'], rotation, (line) => lines.push(line))).toBe(0)

    await expectAllOnTheSecond(total)
    lines.length = 0
    expect(await rotationCommand(['check', 'first'], rotation, (line) => lines.push(line))).toBe(0)
    expect(lines.at(-1)).toContain(
      'clear: no record names a key pair other than the current "second"; "first" can be retired'
    )
    expect(lines).toContain('service_keys: 2 on "second"')
    expect(lines).toContain('bot_api_keys: 2 on "second"')
    expect(await rotationCommand(['check'], rotation, () => undefined)).toBe(0)
    expect(JSON.stringify(lines)).not.toMatch(/v1\.x25519|token-d1|service-gemini-key/)
  })

  it('does not touch a record that already names the second key pair, and moves each record once', async () => {
    const tokens = new PrismaDestinationTokenRepository(database)
    await tokens.save({
      botId: BOT,
      destinationId: 'later',
      ...keep(secondOnly, 'saved-after-it-all', tokenPlace(BOT, 'later')),
      at
    })
    const cipher = rotatingCipher()

    const result = await rotationWith(cipher, 3).run()

    expect(result.failed.size).toBe(0)
    expect(cipher.opened).toBe(total)
    expect(cipher.sealed).toBe(total)
    await expectAllOnTheSecond(total + 1)
  })

  it('finishes a job that was stopped midway, with no record lost and none sealed twice', async () => {
    const first = rotatingCipher()
    let batches = 0
    // The job is asked to stop after its second batch, as a SIGTERM does between batches
    const stopped = await rotationWith(first).run(() => batches++ >= 2)
    expect(stopped.stopped).toBe(true)
    expect(first.sealed).toBeGreaterThan(0)
    expect(first.sealed).toBeLessThan(total)

    const second = rotatingCipher()
    const resumed = await rotationWith(second).run()

    expect(resumed.stopped).toBe(false)
    expect(first.sealed + second.sealed).toBe(total)
    expect(first.opened + second.opened).toBe(total)
    await expectAllOnTheSecond(total)
  })

  it('finishes a job that was killed in the middle of a batch, with no record lost and none sealed twice', async () => {
    const dying = rotatingCipher()
    dying.failAt = 4
    const killed = await rotationWith(dying).run()
    expect(killed.failed.size).toBe(1)
    const [reason] = [...killed.failed.values()]
    expect(reason).toContain('the process was killed here')
    // The store it died in keeps what is left, the other stores are moved
    expect(dying.sealed).toBe(total - 1)

    const healthy = rotatingCipher()
    await rotationWith(healthy).run()

    // Only the record that was being opened when the job died is opened again, and every other one once
    expect(healthy.opened).toBe(1)
    expect(dying.sealed + healthy.sealed).toBe(total)
    await expectAllOnTheSecond(total)
  })

  it('leaves a record that does not open where it is, says which store and why, and moves the others', async () => {
    await database.requestSecret.deleteMany()
    await new PrismaDestinationTokenRepository(database).save({
      botId: BOT,
      destinationId: 'lost',
      record: 'v1.x25519-mlkem768-hkdfsha256-aes256gcm.third.AAAA.BBBB.CCCC.DDDD',
      hint: '…zzzz',
      keyId: 'third',
      at
    })
    const lines: string[] = []

    const code = await rotationCommand(['run'], rotationWith(rotatingCipher()), (line) => lines.push(line))

    expect(code).toBe(1)
    expect(lines.join('\n')).toContain(
      'bot_secrets: FAILED, The secret does not open: no private key of the key id "third"'
    )
    expect(lines.join('\n')).not.toContain('AAAA')
    expect(await database.serviceKey.count({ where: { keyId: 'second' } })).toBe(2)
    expect(await database.userApiKey.count({ where: { keyId: 'second' } })).toBe(4)
    const check: string[] = []
    expect(await rotationCommand(['check', 'third'], rotationWith(rotatingCipher()), (line) => check.push(line))).toBe(
      1
    )
    expect(check.at(-1)).toContain('1 records name "third", not the current "second"')
  })

  it('refuses to start when its private keys cannot open what its public key seals', async () => {
    const mismatched = new HybridSecretCipher(newPair.publicKey, oldPair.privateKey)

    // The batch of the job as the runner makes it
    await expect(createSecretRotation(database, mismatched, SILENT).run()).rejects.toThrow(
      /cannot open what its public key seals/
    )
    await expect(rotationWith(mismatched).check()).rejects.toThrow(/cannot open/)
    expect(await database.userApiKey.count({ where: { keyId: 'first' } })).toBe(4)
  })
})
