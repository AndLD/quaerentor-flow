import { randomUUID } from 'node:crypto'
import { INCIDENT_SEVERITY, REPORT_AUTHOR, REPORT_KIND, REPORT_STATUS } from '@quaerentor/contracts'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { Incidents } from '../../src/support/application/incidents.js'
import { PrismaIncidentStore } from '../../src/support/infrastructure/prisma-incident-store.js'
import { PrismaSupportAdminStore } from '../../src/support/infrastructure/prisma-support-admin-store.js'
import { createUser } from '../support/accounts/create-user.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { createTestDatabase } from './support/test-database.js'

// The admins' side of the reports and the incidents, against PostgreSQL (task 18.4).

const at = new Date('2027-01-02T10:00:00Z')
const LATER = new Date('2027-01-02T11:00:00Z')
const ANN = '00000000-0000-4000-8000-0000000000a1'
const ADMIN = '00000000-0000-4000-8000-0000000000c3'

describe("the admins' side of the reports and the incidents (task 18.4)", () => {
  let database: Database
  let drop: () => Promise<void>
  let store: PrismaSupportAdminStore

  async function report(status: string = REPORT_STATUS.New, botId: string | null = null): Promise<string> {
    const id = randomUUID()
    await database.supportReport.create({
      data: {
        id,
        userId: ANN,
        kind: REPORT_KIND.Problem,
        status,
        page: '/app',
        browser: 'Firefox',
        botId,
        createdAt: at,
        updatedAt: at,
        messages: {
          create: {
            id: randomUUID(),
            author: REPORT_AUTHOR.User,
            authorId: ANN,
            text: 'It fails',
            createdAt: at,
            pictures: { create: { id: randomUUID(), key: `support/${id}.jpg`, position: 0 } }
          }
        }
      }
    })
    return id
  }

  beforeAll(async () => {
    const test = await createTestDatabase('support_admin_store')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    await createUser(database, ANN, at)
    await createUser(database, ADMIN, at)
    store = new PrismaSupportAdminStore(database)
  })

  afterEach(async () => {
    await database.supportReport.deleteMany()
    await database.incident.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('lists every user’s reports, the last changed first, for a status and a kind, with the account and who wrote last', async () => {
    const first = await report()
    const second = await report(REPORT_STATUS.InProgress)
    await store.addAnswer(first, ADMIN, { id: randomUUID(), text: 'Looking' }, LATER)

    const all = await store.list({ limit: 10 })
    expect(all.map(({ id }) => id)).toEqual([first, second])
    expect(all[0]).toMatchObject({ lastAuthor: REPORT_AUTHOR.Admin, firstText: 'It fails', account: { id: ANN } })
    expect((await store.list({ status: REPORT_STATUS.InProgress, limit: 10 })).map(({ id }) => id)).toEqual([second])
    expect(await store.list({ kind: REPORT_KIND.Idea, limit: 10 })).toEqual([])
    expect(await store.list({ limit: 1 })).toHaveLength(1)
  })

  it('reads a report with its bot, its pictures and its conversation, and nothing for one that is not there', async () => {
    const botId = randomUUID()
    await database.bot.create({
      data: { id: botId, userId: ANN, name: 'News', state: 'active', version: 1, createdAt: at, updatedAt: at }
    })
    const id = await report(REPORT_STATUS.New, botId)

    const found = await store.find(id)

    expect(found).toMatchObject({ bot: { id: botId, name: 'News' }, account: { id: ANN } })
    expect(found?.messages[0]?.pictures).toEqual([expect.objectContaining({ key: `support/${id}.jpg`, position: 0 })])
    await expect(store.find(randomUUID())).resolves.toBeNull()
  })

  it('writes an answer that moves the report, and says when there is none', async () => {
    const id = await report()

    await expect(store.addAnswer(id, ADMIN, { id: randomUUID(), text: 'Hello' }, LATER)).resolves.toBe(true)
    await expect(store.addAnswer(randomUUID(), ADMIN, { id: randomUUID(), text: 'Hello' }, LATER)).resolves.toBe(false)

    const found = await store.find(id)
    expect(found?.updatedAt).toEqual(LATER)
    expect(found?.status).toBe(REPORT_STATUS.New)
    expect(found?.messages.map(({ author }) => author)).toEqual([REPORT_AUTHOR.User, REPORT_AUTHOR.Admin])
    expect(await database.supportMessage.count({ where: { authorId: ADMIN } })).toBe(1)
  })

  it('sets a status: a closed one takes the time of its closing and keeps it while closed, an open one none; the status before comes back', async () => {
    const id = await report()

    await expect(store.setStatus(id, REPORT_STATUS.Resolved, at)).resolves.toBe(REPORT_STATUS.New)
    await expect(store.setStatus(id, REPORT_STATUS.WontFix, LATER)).resolves.toBe(REPORT_STATUS.Resolved)
    expect(await store.find(id)).toMatchObject({ status: REPORT_STATUS.WontFix, closedAt: at, updatedAt: LATER })
    await expect(store.setStatus(id, REPORT_STATUS.InProgress, LATER)).resolves.toBe(REPORT_STATUS.WontFix)
    expect((await store.find(id))?.closedAt).toBeNull()
    await expect(store.setStatus(randomUUID(), REPORT_STATUS.Resolved, LATER)).resolves.toBeNull()
  })

  it('sets an incident’s severity by hand, and lists the users and bots it hit, the last first', async () => {
    const incidents = new Incidents(new PrismaIncidentStore(database), { now: () => at }, new RecordingNotifier())
    const id = randomUUID()
    const botId = randomUUID()
    await database.bot.create({
      data: { id: botId, userId: ANN, name: 'News', state: 'active', version: 1, createdAt: at, updatedAt: at }
    })
    await database.incident.create({
      data: {
        id,
        source: 'stage',
        kind: 'TypeError',
        place: 'search',
        fingerprint: 'stage:TypeError:search',
        status: 'open',
        severity: INCIDENT_SEVERITY.Low,
        count: 1,
        firstAt: at,
        lastAt: at
      }
    })
    await database.incidentHit.createMany({
      data: [
        { id: randomUUID(), incidentId: id, userId: ANN, botId, firstAt: at, lastAt: at },
        { id: randomUUID(), incidentId: id, userId: ADMIN, botId: null, firstAt: at, lastAt: LATER }
      ]
    })

    const set = await incidents.setSeverity(id, INCIDENT_SEVERITY.High)
    const reach = await incidents.reach(id, 10)

    expect(set).toMatchObject({ severity: INCIDENT_SEVERITY.High, severityByHand: true, users: 2 })
    expect(reach.map(({ userId }) => userId)).toEqual([ADMIN, ANN])
    expect(reach[1]).toMatchObject({ bot: { id: botId, name: 'News' } })
    expect(await incidents.reach(id, 1)).toHaveLength(1)
    await expect(incidents.setSeverity(randomUUID(), INCIDENT_SEVERITY.Low)).resolves.toBeNull()
  })

  it('lists and reads a report that has no message as one of the user’s, with no text', async () => {
    const id = randomUUID()
    await database.supportReport.create({
      data: {
        id,
        userId: ANN,
        kind: REPORT_KIND.Idea,
        status: REPORT_STATUS.New,
        page: '/',
        browser: 'x',
        createdAt: at,
        updatedAt: at
      }
    })

    expect((await store.list({ limit: 10 }))[0]).toMatchObject({ id, firstText: '', lastAuthor: REPORT_AUTHOR.User })
    expect(await store.find(id)).toMatchObject({ firstText: '', lastAuthor: REPORT_AUTHOR.User, messages: [] })
  })
})
