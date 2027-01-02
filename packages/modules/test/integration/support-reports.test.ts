import { randomUUID } from 'node:crypto'
import { dataExportSchema, REPORT_AUTHOR, REPORT_KIND, REPORT_RULES, REPORT_STATUS } from '@quaerentor/contracts'
import { AccountErasure } from '../../src/account-data/application/account-erasure.js'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { PrismaDeletionRepository } from '../../src/account-data/infrastructure/prisma-deletion-repository.js'
import { PrismaErasureStore } from '../../src/account-data/infrastructure/prisma-erasure-store.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { REPORT_FAILURE, Reports } from '../../src/support/application/reports.js'
import { REPORT_WRITE } from '../../src/support/application/report-store.js'
import { PrismaReportStore } from '../../src/support/infrastructure/prisma-report-store.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'
import { createUser } from '../support/accounts/create-user.js'
import { FakeCipher } from '../support/fake-cipher.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { createTestDatabase } from './support/test-database.js'

// The reports of the users, against PostgreSQL (task 18.2): that a user reads and writes only their own, and reads only their own pictures; the ten a day,
// the opening again within 14 days; the answer and the status that an admin sets, as the user reads them; the export and the erasure of an account.

const at = new Date('2027-01-02T10:00:00Z')
const DAY_MS = 86_400_000
const ANN = '00000000-0000-4000-8000-0000000000a1'
const BOB = '00000000-0000-4000-8000-0000000000b2'
const ADMIN = '00000000-0000-4000-8000-0000000000c3'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const PICTURE = JPEG.toString('base64')
const context = { page: '/app/bots', browser: 'Firefox on Linux', botId: null, runId: null }
const problem = (text: string, pictures: string[] = []): Parameters<Reports['create']>[1] => ({
  kind: REPORT_KIND.Problem,
  text,
  pictures,
  context
})

describe('the reports of the users', () => {
  let database: Database
  let drop: () => Promise<void>
  let files: MemoryFiles
  let now: Date
  let reports: Reports

  const advance = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }

  /** What an admin does on the board (task 18.4), written as the board will: an answer and a status. */
  async function adminWrites(reportId: string, status: string, text: string, closedAt: Date | null): Promise<void> {
    await database.supportMessage.create({
      data: { id: randomUUID(), reportId, author: REPORT_AUTHOR.Admin, authorId: ADMIN, text, createdAt: now }
    })
    await database.supportReport.update({ where: { id: reportId }, data: { status, closedAt, updatedAt: now } })
  }

  const created = async (user: string, text: string, pictures: string[] = []): Promise<string> => {
    const result = await reports.create(user, problem(text, pictures))
    if (!result.ok) throw new Error(`not created: ${result.error}`)
    return result.value.id
  }

  beforeAll(async () => {
    const test = await createTestDatabase('support_reports')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    for (const user of [ANN, BOB, ADMIN]) await createUser(database, user, at)
  })

  beforeEach(async () => {
    // A test erases an account, another an admin's
    for (const user of [ANN, BOB, ADMIN]) {
      if ((await database.user.count({ where: { id: user } })) === 0) await createUser(database, user, at)
    }
    now = at
    files = new MemoryFiles()
    reports = new Reports(
      new PrismaReportStore(database),
      files,
      { now: () => now },
      { warn: () => undefined },
      { tellAdmins: () => Promise.resolve() }
    )
  })

  afterEach(async () => {
    await database.supportReport.deleteMany()
    await database.run.deleteMany()
    await database.bot.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('gives a user their own reports and pictures, and no one else’s: not to read, not to answer, not to see the picture', async () => {
    const id = await created(ANN, 'The run fails', [PICTURE, PICTURE])
    const report = await reports.report(ANN, id)
    const urls = report?.messages[0]?.pictures.map(({ url }) => url) ?? []
    expect(urls).toHaveLength(2)
    const keys = urls.map((url) => url.replace('/api/files/', ''))

    expect(report).toMatchObject({ kind: 'problem', status: 'new', page: '/app/bots', answered: false })
    expect((await reports.list(ANN)).reports.map((each) => each.id)).toEqual([id])
    // Bob, who knows the id and the keys, reads nothing of it
    expect((await reports.list(BOB)).reports).toEqual([])
    expect(await reports.report(BOB, id)).toBeNull()
    expect(await reports.reply(BOB, id, { text: 'I want in', pictures: [] })).toEqual({
      ok: false,
      error: REPORT_FAILURE.NotFound
    })
    for (const key of keys) {
      expect(await reports.pictureOf(BOB, key)).toBeNull()
      expect(await reports.pictureOf(ANN, key)).toEqual(JPEG)
    }
    expect(await database.supportMessage.count({ where: { reportId: id } })).toBe(1)
  })

  it('keeps the bot and the run of the context only where they are the user’s, or shared with them', async () => {
    const [mine, others, shared, run, gone] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()]
    for (const [botId, userId, deletedAt] of [
      [mine, ANN, null],
      [others, BOB, null],
      [shared, BOB, null],
      [gone, ANN, at]
    ] as const) {
      await database.bot.create({
        data: {
          id: botId,
          userId,
          name: 'News',
          state: 'active',
          version: 1,
          runnerGroup: 'web',
          createdAt: at,
          updatedAt: at,
          deletedAt
        }
      })
    }
    await database.botGuest.create({
      data: { botId: shared, userId: ANN, access: 'viewer', createdAt: at, updatedAt: at }
    })
    await database.run.create({
      data: {
        id: run,
        botId: mine,
        userId: ANN,
        botVersion: 1,
        trigger: 'manual',
        state: 'failed',
        stages: {},
        createdAt: at,
        updatedAt: at
      }
    })

    const on = async (botId: string | null, runId: string | null): Promise<unknown> => {
      const result = await reports.create(ANN, { ...problem('It fails'), context: { ...context, botId, runId } })
      if (!result.ok) throw new Error('not created')
      return { botId: result.value.botId, runId: result.value.runId }
    }

    expect(await on(mine, null)).toEqual({ botId: mine, runId: null })
    expect(await on(null, run)).toEqual({ botId: mine, runId: run })
    expect(await on(shared, null)).toEqual({ botId: shared, runId: null })
    // A bot of another, a deleted one, and a run that is not the user's name nothing
    expect(await on(others, null)).toEqual({ botId: null, runId: null })
    expect(await on(gone, null)).toEqual({ botId: null, runId: null })
    expect(await on(null, randomUUID())).toEqual({ botId: null, runId: null })
    expect(await database.supportReport.count({ where: { userId: BOB } })).toBe(0)
  })

  it('takes at most ten new reports in a day of one user, also when they come at once, and a day later ten more', async () => {
    const results = await Promise.all(
      Array.from({ length: REPORT_RULES.reportsPerDay + 3 }, (_each, number) =>
        reports.create(ANN, problem(`Report ${String(number)}`, [PICTURE]))
      )
    )

    expect(results.filter(({ ok }) => ok)).toHaveLength(10)
    expect(results.flatMap((each) => (each.ok ? [] : [each.error]))).toEqual([
      REPORT_FAILURE.ReportsUsed,
      REPORT_FAILURE.ReportsUsed,
      REPORT_FAILURE.ReportsUsed
    ])
    // The pictures of the three refused are not kept
    expect(files.files.size).toBe(10)
    expect(await reports.allowance(ANN)).toMatchObject({ left: 0, limit: 10 })
    // It is the user's own: Bob writes
    expect(await created(BOB, 'Mine')).toBeTruthy()

    advance(DAY_MS + 1000)
    expect(await reports.allowance(ANN)).toMatchObject({ left: 10 })
    expect(await created(ANN, 'The next day')).toBeTruthy()
  })

  it('shows the answer and the status that an admin sets, and the user’s message opens a closed report again within 14 days, not after', async () => {
    const id = await created(ANN, 'The run fails')
    advance(60_000)
    await adminWrites(id, REPORT_STATUS.InProgress, 'We are looking', null)
    let report = await reports.report(ANN, id)
    expect(report).toMatchObject({ status: 'in_progress', answered: true, reopenableUntil: null })
    expect(report?.messages.map(({ author, text }) => [author, text])).toEqual([
      ['user', 'The run fails'],
      ['admin', 'We are looking']
    ])
    expect((await reports.list(ANN)).reports[0]).toMatchObject({ answered: true, title: 'The run fails' })

    // A message to an open report keeps its status
    advance(60_000)
    expect((await reports.reply(ANN, id, { text: 'Thank you', pictures: [PICTURE] })).ok).toBe(true)
    expect((await reports.report(ANN, id))?.status).toBe('in_progress')

    advance(60_000)
    const closedAt = new Date(now)
    await adminWrites(id, REPORT_STATUS.Resolved, 'Fixed', closedAt)
    report = await reports.report(ANN, id)
    expect(report?.reopenableUntil).toBe(new Date(closedAt.getTime() + 14 * DAY_MS).toISOString())

    advance(13 * DAY_MS)
    const reopened = await reports.reply(ANN, id, { text: 'It is back', pictures: [] })
    expect(reopened.ok && reopened.value).toMatchObject({
      status: 'new',
      closedAt: null,
      reopenableUntil: null,
      answered: false
    })

    await adminWrites(id, REPORT_STATUS.WontFix, 'No', now)
    advance(15 * DAY_MS)
    expect(await reports.reply(ANN, id, { text: 'Again', pictures: [PICTURE] })).toEqual({
      ok: false,
      error: REPORT_FAILURE.Closed
    })
    expect((await reports.report(ANN, id))?.status).toBe('wont_fix')
    // The picture of the refused message is not kept
    expect(files.files.size).toBe(1)
  })

  it('takes a limited number of messages in a day of one user, all reports together', async () => {
    const first = await created(ANN, 'One')
    const second = await created(ANN, 'Two')
    const written = await Promise.all(
      Array.from({ length: REPORT_RULES.messagesPerDay + 2 }, (_each, number) =>
        reports.reply(ANN, number % 2 === 0 ? first : second, { text: `More ${String(number)}`, pictures: [] })
      )
    )

    // Two of the thirty were the first messages of the reports
    expect(written.filter(({ ok }) => ok)).toHaveLength(REPORT_RULES.messagesPerDay - 2)
    expect(new Set(written.flatMap((each) => (each.ok ? [] : [each.error])))).toEqual(
      new Set([REPORT_FAILURE.MessagesUsed])
    )
    expect(await reports.reply(BOB, first, { text: 'Not mine', pictures: [] })).toEqual({
      ok: false,
      error: REPORT_FAILURE.NotFound
    })
  })

  it('puts the reports in the export with their conversation and pictures, Ann’s and no one else’s, and names no admin', async () => {
    const id = await created(ANN, 'The run fails', [PICTURE])
    advance(60_000)
    await adminWrites(id, REPORT_STATUS.InProgress, 'We are looking', null)
    await created(BOB, 'Bob’s own problem')
    const reader = new PrismaDataExportReader(database, files)

    const ann = dataExportSchema.parse(await reader.read(ANN, now))
    const bob = dataExportSchema.parse(await reader.read(BOB, now))

    expect(ann.supportReports).toHaveLength(1)
    expect(ann.supportReports?.[0]).toMatchObject({ id, kind: 'problem', status: 'in_progress', page: '/app/bots' })
    expect(ann.supportReports?.[0]?.messages.map(({ author, text }) => [author, text])).toEqual([
      ['user', 'The run fails'],
      ['admin', 'We are looking']
    ])
    expect(ann.supportReports?.[0]?.messages[0]?.pictures).toEqual([{ contentType: 'image/jpeg', data: PICTURE }])
    expect(JSON.stringify(ann)).not.toContain(ADMIN)
    expect(JSON.stringify(ann)).not.toContain('Bob’s own problem')
    expect(bob.supportReports?.map(({ messages }) => messages[0]?.text)).toEqual(['Bob’s own problem'])
    expect(JSON.stringify(bob)).not.toContain('The run fails')
    // A user with no report has no such part, and a picture whose file is gone is in the file as missing
    expect(dataExportSchema.parse(await reader.read(ADMIN, now))).not.toHaveProperty('supportReports')
    // A storage that gives no answer fails no export either: the pictures are missing in it
    files.failing.add('get')
    const down = dataExportSchema.parse(await reader.read(ANN, now))
    expect(down.supportReports?.[0]?.messages[0]?.pictures).toEqual([{ contentType: 'image/jpeg', data: null }])
    files.failing.delete('get')
    files.files.clear()
    const lost = dataExportSchema.parse(await reader.read(ANN, now))
    expect(lost.supportReports?.[0]?.messages[0]?.pictures).toEqual([{ contentType: 'image/jpeg', data: null }])
  })

  it('erases the reports of an account with their messages, rows of pictures and files, and leaves the others’ whole', async () => {
    const ann = await created(ANN, 'The run fails', [PICTURE, PICTURE])
    await adminWrites(ann, REPORT_STATUS.InProgress, 'We are looking', null)
    await database.supportMessage.update({
      where: { id: (await database.supportMessage.findFirstOrThrow({ where: { reportId: ann, author: 'admin' } })).id },
      data: { pictures: { create: { id: randomUUID(), key: `support/${randomUUID()}.jpg`, position: 0 } } }
    })
    const bob = await created(BOB, 'Bob’s', [PICTURE])
    const annKeys = (await database.supportPicture.findMany({ where: { message: { reportId: ann } } })).map(
      ({ key }) => key
    )
    const bobKey = (await database.supportPicture.findFirstOrThrow({ where: { message: { reportId: bob } } })).key
    for (const key of annKeys) files.files.set(key, { bytes: JPEG, contentType: 'image/jpeg' })
    const deletions = new PrismaDeletionRepository(database)
    await deletions.request({ userId: ANN, requestedAt: at, eraseAt: at, refreshToken: null })
    const erasure = new AccountErasure(
      deletions,
      new PrismaErasureStore(database),
      {
        cipher: new FakeCipher(),
        provider: { refresh: () => Promise.reject(new Error('unused')) },
        own: { deleteIdentity: () => Promise.resolve() }
      },
      files,
      new InMemoryJobQueue(),
      { now: () => now },
      { warn: () => undefined },
      new RecordingNotifier()
    )

    expect(await new PrismaErasureStore(database).supportPictureKeysOf(ANN)).toHaveLength(3)
    expect(await erasure.eraseNow(ANN)).toBe(true)

    expect(await database.user.count({ where: { id: ANN } })).toBe(0)
    expect(await database.supportReport.findMany({ select: { id: true } })).toEqual([{ id: bob }])
    expect(await database.supportMessage.count({ where: { reportId: ann } })).toBe(0)
    expect(await database.supportPicture.findMany({ select: { key: true } })).toEqual([{ key: bobKey }])
    for (const key of annKeys) expect(files.files.has(key)).toBe(false)
    expect(files.files.has(bobKey)).toBe(true)
  })

  it('tells the store’s own refusals: a report that is not the user’s, a key that is no picture’s, a report with no message yet', async () => {
    const store = new PrismaReportStore(database)
    const id = await created(ANN, 'The run fails')

    expect(
      await store.addMessage(BOB, id, { id: randomUUID(), text: 'Mine', pictures: [] }, now, {
        perDay: 30,
        since: new Date(now.getTime() - DAY_MS),
        reopenSince: new Date(now.getTime() - 14 * DAY_MS)
      })
    ).toBe(REPORT_WRITE.NotFound)
    expect(await store.pictureOwnerOf('support/nothing.jpg')).toBeNull()
    // A row that an admin's tool made with no message: the list still reads it
    await database.supportReport.create({
      data: {
        id: randomUUID(),
        userId: BOB,
        kind: 'question',
        status: 'new',
        page: '/app',
        browser: '',
        createdAt: now,
        updatedAt: now
      }
    })
    expect((await reports.list(BOB)).reports.map(({ title, answered }) => [title, answered])).toEqual([['', false]])
  })

  it('keeps what an admin wrote, with no name, when the admin’s account is erased', async () => {
    const id = await created(ANN, 'The run fails')
    advance(60_000)
    await adminWrites(id, REPORT_STATUS.InProgress, 'We are looking', null)

    await database.user.delete({ where: { id: ADMIN } })

    const report = await reports.report(ANN, id)
    expect(report?.messages.map(({ author, text }) => [author, text])).toEqual([
      ['user', 'The run fails'],
      ['admin', 'We are looking']
    ])
  })
})
