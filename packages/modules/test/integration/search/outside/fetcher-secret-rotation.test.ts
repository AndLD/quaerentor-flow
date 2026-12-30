import { createDatabase, type Database, migrateDatabase } from '../../../../src/database/index.js'
import { PrismaKeyCensus } from '../../../../src/secret-rotation/infrastructure/prisma-key-census.js'
import { fetcherSecretPlace } from '../../../../src/search/domain/fetching-servers.js'
import { createFetcherSecretRotation } from '../../../../src/search/infrastructure/outside/fetcher-secret-rotation.js'
import { generateSecretKeyPair, HybridSecretCipher } from '../../../../src/secrets/index.js'
import { createTestDatabase } from '../../support/test-database.js'

describe('the secrets of the fetching servers at the rotation of the key pair', () => {
  let database: Database
  let drop: () => Promise<void>
  const first = generateSecretKeyPair('first')
  const second = generateSecretKeyPair('second')
  const sealedByFirst = new HybridSecretCipher(first.publicKey, first.privateKey)
  const both = new HybridSecretCipher(second.publicKey, `${first.privateKey},${second.privateKey}`)
  const secondOnly = new HybridSecretCipher(second.publicKey, second.privateKey)

  beforeAll(async () => {
    const test = await createTestDatabase('fetcher_secret_rotation')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts them by the key pair that sealed them, moves them to the current one, and keeps what a changed secret holds', async () => {
    for (const name of ['second-server', 'third-server']) {
      await database.outsideFetcher.create({
        data: {
          name,
          address: `http://${name}:3003`,
          publicAddress: 'main',
          sealedSecret: sealedByFirst.encrypt(`secret-of-${name}`, fetcherSecretPlace(name)),
          createdAt: new Date()
        }
      })
    }
    const census = new PrismaKeyCensus(database)
    expect((await census.count()).filter(({ store }) => store === 'outside_fetchers')).toEqual([
      { store: 'outside_fetchers', keyId: 'first', records: 2 }
    ])

    expect(
      await createFetcherSecretRotation(database, both)(both.keyIdOf(both.encrypt('x', fetcherSecretPlace('a'))), 1)
    ).toBe(1)
    expect(await createFetcherSecretRotation(database, both)('second', 10)).toBe(1)
    expect(await createFetcherSecretRotation(database, both)('second', 10)).toBe(0)

    expect((await census.count()).filter(({ store }) => store === 'outside_fetchers')).toEqual([
      { store: 'outside_fetchers', keyId: 'second', records: 2 }
    ])
    for (const { name, sealedSecret } of await database.outsideFetcher.findMany()) {
      expect(secondOnly.decrypt(sealedSecret, fetcherSecretPlace(name))).toBe(`secret-of-${name}`)
    }
  })
})
