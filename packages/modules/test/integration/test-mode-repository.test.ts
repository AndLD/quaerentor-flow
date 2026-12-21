import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { PrismaTestModeRepository } from '../../src/test-mode/infrastructure/prisma-test-mode-repository.js'
import { createServiceKeyRoom } from '../../src/service-keys/index.js'
import { createUser } from '../support/accounts/create-user.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const at = new Date('2026-12-12T10:00:00Z')

describe('the store of the test mode', () => {
  let database: Database
  let drop: () => Promise<void>
  let repository: PrismaTestModeRepository

  beforeAll(async () => {
    const test = await createTestDatabase('test_mode')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    repository = new PrismaTestModeRepository(database)
    await createUser(database, ANN, at)
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('keeps what a user answered, the newest answer in place of the earlier, and nothing before that', async () => {
    expect(await repository.residenceOf(ANN)).toBeNull()
    await repository.saveResidence(ANN, false, at)
    await repository.saveResidence(ANN, true, at)
    expect(await repository.residenceOf(ANN)).toBe(true)
  })

  it('knows who waits to be told', async () => {
    expect(await repository.isWaiting(ANN)).toBe(false)
    await repository.wait(ANN, at)
    await repository.wait(ANN, new Date(at.getTime() + 1000))
    expect(await repository.isWaiting(ANN)).toBe(true)
    expect(await repository.waitingSince(new Date(at.getTime() - 1), 10)).toEqual([])
    expect(await repository.waitingSince(at, 10)).toEqual([{ userId: ANN, askedAt: at }])
    await repository.stopWaiting(ANN)
    expect(await repository.isWaiting(ANN)).toBe(false)
  })

  it('takes the sending of a test post once, and again after a failure, a broken one or a new chat', async () => {
    const run = '00000000-0000-4000-8000-0000000000c1'
    const bot = '00000000-0000-4000-8000-0000000000b1'
    await database.bot.create({
      data: { id: bot, userId: ANN, name: 'News', state: 'active', version: 1, createdAt: at, updatedAt: at }
    })
    await database.run.create({
      data: {
        id: run,
        botId: bot,
        userId: ANN,
        botVersion: 1,
        trigger: 'test',
        state: 'previewed',
        stages: {},
        createdAt: at,
        updatedAt: at
      }
    })
    const later = (ms: number): Date => new Date(at.getTime() + ms)
    const before = new Date(0)

    expect(await repository.sendOf(run)).toBeNull()
    expect(await repository.claimSend(run, at, before, before)).toBe(0)
    expect(await repository.claimSend(run, later(1), before, before)).toBeNull()
    await repository.sentUpTo(run, 2, later(1))
    // Broken off: taken again, with what the chat has got
    expect(await repository.claimSend(run, later(3), before, later(2))).toBe(2)
    await repository.finishSend(run, 'failed', later(4))
    expect(await repository.claimSend(run, later(5), before, before)).toBe(2)
    await repository.finishSend(run, 'sent', later(6))
    expect(await repository.sendOf(run)).toEqual({ state: 'sent', at: later(6) })
    expect(await repository.claimSend(run, later(7), later(6), before)).toBeNull()
    // A chat joined since has got nothing of it
    expect(await repository.claimSend(run, later(9), later(8), before)).toBe(0)
  })

  it("is in the user's export: where they live, and that they wait", async () => {
    await repository.saveResidence(ANN, true, at)
    await repository.wait(ANN, at)

    expect(await new PrismaDataExportReader(database).read(ANN, at)).toMatchObject({
      testResidence: { outside: true, answeredAt: at.toISOString() },
      testWait: { askedAt: at.toISOString() }
    })
    await repository.stopWaiting(ANN)
    expect(await new PrismaDataExportReader(database).read(ANN, at)).not.toHaveProperty('testWait')
  })

  it('has no key with room where the service has no key, and one where it has', async () => {
    const room = createServiceKeyRoom(database, { now: () => at })

    expect(await room.hasRoom('gemini')).toBe(false)
    await database.serviceKey.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000e1',
        provider: 'gemini',
        label: 'one',
        record: 'sealed',
        hint: '…1234',
        fingerprint: 'f',
        keyId: 'k',
        cap: 10,
        createdAt: at
      }
    })
    expect(await room.hasRoom('gemini')).toBe(true)
  })
})
