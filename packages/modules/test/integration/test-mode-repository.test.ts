import { SETUP_STEP } from '@quaerentor/contracts'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { PrismaTopicJudgements } from '../../src/test-mode/infrastructure/prisma-topic-judgements.js'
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

  it('keeps each step of the first setup once, with its first time, and gives it in the export', async () => {
    await repository.markSetup(ANN, SETUP_STEP.Opened, at)
    await repository.markSetup(ANN, SETUP_STEP.Opened, new Date(at.getTime() + 1000))
    await repository.markSetup(ANN, SETUP_STEP.PostSeen, new Date(at.getTime() + 2000))

    expect(await new PrismaDataExportReader(database).read(ANN, at)).toMatchObject({
      setupSteps: [
        { step: 'opened', reachedAt: at.toISOString() },
        { step: 'post-seen', reachedAt: new Date(at.getTime() + 2000).toISOString() }
      ]
    })
    await database.setupMark.deleteMany({ where: { userId: ANN } })
    expect(await new PrismaDataExportReader(database).read(ANN, at)).not.toHaveProperty('setupSteps')
  })

  it('closes the test mode for a user, and forgets the hashes of the addresses older than their day', async () => {
    expect(await repository.isClosed(ANN)).toBe(false)
    await database.testClosure.create({ data: { userId: ANN, closedAt: at } })
    expect(await repository.isClosed(ANN)).toBe(true)
    expect(await new PrismaDataExportReader(database).read(ANN, at)).toMatchObject({
      testModeClosedAt: at.toISOString()
    })
    await database.testClosure.delete({ where: { userId: ANN } })

    // The bots put on the service's keys are in the export too, with the day, and not once they are put back
    await database.serviceKeyUser.create({ data: { userId: ANN, enabledAt: at } })
    expect(await new PrismaDataExportReader(database).read(ANN, at)).toMatchObject({
      serviceKeysSince: at.toISOString()
    })
    await database.serviceKeyUser.delete({ where: { userId: ANN } })
    expect(await new PrismaDataExportReader(database).read(ANN, at)).not.toHaveProperty('serviceKeysSince')

    const runId = '00000000-0000-4000-8000-0000000000c1'
    await database.testRunAddress.create({ data: { runId, addressHash: 'h', at } })
    await repository.forgetAddressesBefore(new Date(at.getTime() - 1))
    expect(await database.testRunAddress.count()).toBe(1)
    await repository.forgetAddressesBefore(at)
    expect(await database.testRunAddress.count()).toBe(0)
  })

  it('takes a judgement of the day once for the settings, within the limit, and counts and reports the refusals', async () => {
    const judgements = new PrismaTopicJudgements(database)
    const unjudged = { refused: null, kind: null, topic: null, reported: false }

    expect(await judgements.find(ANN, 'one', at)).toBeNull()
    expect(await judgements.claim(ANN, 'one', at, 2)).toEqual(unjudged)
    expect(await judgements.claim(ANN, 'one', at, 2)).toEqual(unjudged)
    const both = await Promise.all([judgements.claim(ANN, 'two', at, 2), judgements.claim(ANN, 'three', at, 2)])
    expect(both.filter((claimed) => claimed === null)).toHaveLength(1)
    expect(await judgements.countSince(ANN, at)).toBe(2)
    expect(await judgements.countSince(ANN, new Date(at.getTime() + 25 * 60 * 60 * 1000))).toBe(0)

    await judgements.decide(ANN, 'one', { refused: true, kind: 'sales', topic: 'Weapons' }, at)
    await judgements.decide(ANN, 'four', { refused: true, kind: 'fraud', topic: 'Scams' }, at)
    await judgements.decide(ANN, 'two', { refused: false }, at)
    // A report of what is not refused changes nothing
    await judgements.report(ANN, 'two', at)
    await judgements.report(ANN, 'one', at)

    expect(await judgements.find(ANN, 'one', at)).toEqual({
      refused: true,
      kind: 'sales',
      topic: 'Weapons',
      reported: true
    })
    expect(await judgements.refusals()).toEqual({
      counts: [
        { kind: 'sales', refused: 1, reported: 1 },
        { kind: 'fraud', refused: 1, reported: 0 }
      ],
      reports: [{ userId: ANN, kind: 'sales', reportedAt: at.toISOString() }]
    })
    const exported = await new PrismaDataExportReader(database).read(ANN, at)
    // A refusal of the provider lapses after a day, and is judged again then; a refusal of the judge stays
    const nextDay = new Date(at.getTime() + 24 * 60 * 60 * 1000)
    await judgements.decide(ANN, 'five', { refused: true, kind: 'provider', topic: '' }, at)
    expect(await judgements.find(ANN, 'five', new Date(nextDay.getTime() - 1))).toMatchObject({ refused: true })
    expect(await judgements.find(ANN, 'five', nextDay)).toBeNull()
    expect(await judgements.find(ANN, 'one', nextDay)).toMatchObject({ refused: true })
    expect(await judgements.claim(ANN, 'five', nextDay, 0)).toBeNull()
    expect(await judgements.claim(ANN, 'five', nextDay, 2)).toEqual(unjudged)
    expect(exported.topicJudgements).toContainEqual({
      judgedAt: at.toISOString(),
      refused: true,
      kind: 'sales',
      topic: 'Weapons',
      reportedAt: at.toISOString()
    })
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
