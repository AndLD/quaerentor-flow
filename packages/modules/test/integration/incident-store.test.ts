import { randomUUID } from 'node:crypto'
import { INCIDENT_SEVERITY } from '@quaerentor/contracts'
import { INCIDENT_SOURCE, type IncidentSignal } from '@quaerentor/kernel'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { Incidents } from '../../src/support/application/incidents.js'
import { INCIDENT_COUNTED } from '../../src/support/application/incident-store.js'
import { PrismaIncidentStore } from '../../src/support/infrastructure/prisma-incident-store.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { createTestDatabase } from './support/test-database.js'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

describe('the incidents in the store (task 18.3)', () => {
  let database: Database
  let drop: () => Promise<void>
  let now: Date
  let incidents: Incidents
  let store: PrismaIncidentStore
  const clock = { now: (): Date => now }
  const notifier = new RecordingNotifier()

  async function user(): Promise<string> {
    const id = randomUUID()
    await database.user.create({
      data: { id, email: `${id}@example.com`, language: 'en', timeZone: 'Europe/Kyiv', createdAt: now }
    })
    return id
  }

  async function bot(userId: string, state = 'active'): Promise<string> {
    const id = randomUUID()
    await database.bot.create({
      data: { id, userId, name: 'News', state, version: 1, createdAt: now, updatedAt: now }
    })
    return id
  }

  /** A failure of the test's place, seen now; each test takes a place of its own, so that its incidents are its own. */
  const signal = (place: string, hit: Partial<IncidentSignal> = {}): IncidentSignal => ({
    source: INCIDENT_SOURCE.Stage,
    kind: 'TypeError',
    place,
    at: now,
    ...hit
  })

  const later = (ms: number): void => {
    now = new Date(now.getTime() + ms)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('incidents')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    store = new PrismaIncidentStore(database)
    incidents = new Incidents(store, clock, notifier)
  })

  beforeEach(async () => {
    now = new Date(Date.UTC(2027, 0, 10, 12, 0))
    await database.incident.deleteMany()
    await database.incidentCleanup.deleteMany()
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  it('counts one failure as one incident, with its counter, its times and the users and bots it hit once each', async () => {
    const ann = await user()
    const news = await bot(ann)

    const first = await incidents.record(signal('grouping', { userId: ann, botId: news }))
    later(HOUR)
    const second = await incidents.record(signal('grouping', { userId: ann, botId: news, sentryIssue: 'sentry-1' }))

    expect(first.counted).toBe(INCIDENT_COUNTED.New)
    expect(second).toMatchObject({
      counted: INCIDENT_COUNTED.Repeated,
      severityBefore: INCIDENT_SEVERITY.Medium,
      incident: {
        id: first.incident.id,
        count: 2,
        firstAt: new Date(Date.UTC(2027, 0, 10, 12, 0)),
        lastAt: now,
        sentryIssue: 'sentry-1',
        users: 1,
        bots: 1,
        severity: INCIDENT_SEVERITY.Medium
      }
    })
    await expect(database.incidentHit.count()).resolves.toBe(1)
    const third = await incidents.record(signal('grouping', { userId: ann, sentryIssue: 'sentry-2' }))
    expect(third.incident.sentryIssue).toBe('sentry-1')
  })

  it('makes one incident of one failure that two processes count at once', async () => {
    const users = await Promise.all([user(), user(), user(), user()])

    const recorded = await Promise.all(users.map((userId) => incidents.record(signal('at-once', { userId }))))

    expect(new Set(recorded.map(({ incident }) => incident.id)).size).toBe(1)
    await expect(database.incident.findMany({ where: { place: 'at-once' } })).resolves.toMatchObject([{ count: 4 }])
  })

  it('makes a failure at another place another incident', async () => {
    const one = await incidents.record(signal('one-place'))
    const other = await incidents.record(signal('another-place'))

    expect(other.incident.id).not.toBe(one.incident.id)
  })

  it('is low with no bot hit, and critical once three users are hit within the hour', async () => {
    const [ann, bob, cid] = [await user(), await user(), await user()]

    expect((await incidents.record(signal('many', { userId: ann }))).incident.severity).toBe(INCIDENT_SEVERITY.Low)
    expect((await incidents.record(signal('many', { userId: bob }))).incident.severity).toBe(INCIDENT_SEVERITY.Low)
    const third = await incidents.record(signal('many', { userId: cid }))

    expect(third).toMatchObject({
      severityBefore: INCIDENT_SEVERITY.Low,
      incident: { severity: INCIDENT_SEVERITY.Critical }
    })
  })

  it('does not count users hit more than an hour before as many', async () => {
    const [ann, bob, cid] = [await user(), await user(), await user()]
    await incidents.record(signal('spread', { userId: ann }))
    later(2 * HOUR)
    await incidents.record(signal('spread', { userId: bob }))
    const third = await incidents.record(signal('spread', { userId: cid }))

    expect(third.incident).toMatchObject({ severity: INCIDENT_SEVERITY.Low, users: 3 })
  })

  it('is high when every bot of a user fails, and not while one of them does not', async () => {
    const ann = await user()
    const [news, sport] = [await bot(ann), await bot(ann)]
    await bot(ann, 'paused')

    const one = await incidents.record(signal('every-bot', { userId: ann, botId: news }))
    const both = await incidents.record(signal('every-bot', { userId: ann, botId: sport }))

    expect(one.incident.severity).toBe(INCIDENT_SEVERITY.Medium)
    expect(both.incident.severity).toBe(INCIDENT_SEVERITY.High)
  })

  it('is left as an admin set it by hand, whoever is hit', async () => {
    const [ann, bob, cid] = [await user(), await user(), await user()]
    const { incident } = await incidents.record(signal('by-hand', { userId: ann }))
    await database.incident.update({ where: { id: incident.id }, data: { severityByHand: true } })

    await incidents.record(signal('by-hand', { userId: bob }))
    const third = await incidents.record(signal('by-hand', { userId: cid }))

    expect(third.incident).toMatchObject({ severity: INCIDENT_SEVERITY.Low, severityByHand: true })
  })

  it('holds a hit of a user and a bot that are still there only: a bot of another user or deleted is left out', async () => {
    const [ann, bob] = [await user(), await user()]
    const bobsBot = await bot(bob)

    const recorded = await incidents.record(signal('foreign-bot', { userId: ann, botId: bobsBot }))
    expect(recorded.incident.severity).toBe(INCIDENT_SEVERITY.Low)
    const gone = await incidents.record(signal('foreign-bot', { userId: randomUUID() }))

    expect(gone.incident).toMatchObject({ count: 2, users: 1, bots: 0 })
    expect(recorded.incident.id).toBe(gone.incident.id)
  })

  it('closes an incident after 24 quiet hours, and not before', async () => {
    const { incident } = await incidents.record(signal('quiet'))

    later(23 * HOUR)
    expect((await incidents.sweep()).closed).toEqual([])
    later(2 * HOUR)
    const { closed } = await incidents.sweep()

    expect(closed).toMatchObject([{ id: incident.id, status: 'closed', closedAt: now }])
  })

  it('opens a closed incident again when its failure comes back within a week, and makes a new one after it', async () => {
    const { incident } = await incidents.record(signal('back'))
    later(25 * HOUR)
    await incidents.sweep()

    later(6 * DAY)
    const reopened = await incidents.record(signal('back'))
    expect(reopened).toMatchObject({
      counted: INCIDENT_COUNTED.Reopened,
      incident: { id: incident.id, status: 'open', closedAt: null, count: 2 }
    })

    later(25 * HOUR)
    await incidents.sweep()
    later(8 * DAY)
    const fresh = await incidents.record(signal('back'))
    expect(fresh).toMatchObject({ counted: INCIDENT_COUNTED.New, incident: { count: 1 } })
    expect(fresh.incident.id).not.toBe(incident.id)
  })

  it('keeps open an incident that a late failure opened again, though the failure is older than the quiet hours', async () => {
    const seenAt = now
    await incidents.record(signal('late'))
    later(25 * HOUR)
    await incidents.sweep()

    const reopened = await incidents.record(signal('late', { at: seenAt }))
    expect(reopened.incident).toMatchObject({ status: 'open', lastAt: now })
    expect((await incidents.sweep()).closed).toEqual([])
  })

  it('keeps the first event of Sentry of an incident, a new one or one opened again, and none when Sentry is off', async () => {
    const first = await incidents.record(signal('sentry-new', { sentryIssue: 'event-1' }))
    expect(first.incident.sentryIssue).toBe('event-1')
    const off = await incidents.record(signal('sentry-off'))
    expect(off.incident.sentryIssue).toBeNull()
    later(25 * HOUR)
    await incidents.sweep()

    const kept = await incidents.record(signal('sentry-new', { sentryIssue: 'event-2' }))
    const given = await incidents.record(signal('sentry-off', { sentryIssue: 'event-3' }))

    expect(kept.incident).toMatchObject({ status: 'open', sentryIssue: 'event-1' })
    expect(given.incident).toMatchObject({ status: 'open', sentryIssue: 'event-3' })
  })

  it('raises the alarm of a new incident and of one opened again, once each, never of a repeat, and ends it when the sweep closes it', async () => {
    notifier.admins.length = 0
    notifier.raisings.length = 0
    notifier.ended.length = 0
    const { incident } = await incidents.record(signal('told', { sentryIssue: 'event-7' }))
    await incidents.record(signal('told'))
    later(25 * HOUR)
    await incidents.sweep()
    await incidents.record(signal('told'))

    const notice = {
      kind: 'admin.incident',
      params: {
        incidentId: incident.id,
        source: 'stage',
        severity: 'low',
        kind: 'TypeError',
        place: 'told',
        users: 0,
        sentry: 'event-7'
      }
    }
    expect(notifier.raisings).toEqual([
      { name: `incident:${incident.id}`, notice },
      { name: `incident:${incident.id}`, notice }
    ])
    expect(notifier.ended).toEqual([`incident:${incident.id}`])
    expect(notifier.admins).toEqual([])
  })

  it('tells the admins once more of an incident that rises to a higher severity, and of no other repeat', async () => {
    notifier.admins.length = 0
    const ann = await user()
    const bots = [await bot(ann), await bot(ann)]
    const { incident } = await incidents.record(signal('rises', { userId: ann, botId: bots[0] }))
    await incidents.record(signal('rises', { userId: ann, botId: bots[0] }))
    const all = await incidents.record(signal('rises', { userId: ann, botId: bots[1] }))
    await incidents.record(signal('rises', { userId: ann, botId: bots[1] }))

    expect(all.incident.severity).toBe('high')
    expect(notifier.admins).toEqual([
      {
        kind: 'admin.incident',
        params: expect.objectContaining({ incidentId: incident.id, severity: 'high' }) as unknown,
        key: `admin.incident:${incident.id}:high`
      }
    ])
  })

  it('cleans up a closed incident 90 days after its end at first, with its hits, and never an open one', async () => {
    const ann = await user()
    await incidents.record(signal('old', { userId: ann }))
    later(25 * HOUR)
    await incidents.sweep()
    const open = await incidents.record(signal('still-open'))

    later(89 * DAY)
    expect((await incidents.sweep()).deleted).toBe(0)
    later(2 * DAY)
    await incidents.record(signal('still-open'))
    const swept = await incidents.sweep()

    expect(swept.deleted).toBe(1)
    await expect(database.incident.findMany({ select: { id: true } })).resolves.toEqual([{ id: open.incident.id }])
    await expect(database.incidentHit.count()).resolves.toBe(0)
  })

  it('cleans up after the days an admin set, and deletes nothing while the clean-up is off', async () => {
    const admin = await user()
    await incidents.record(signal('days'))
    later(25 * HOUR)
    await incidents.sweep()

    await expect(incidents.setCleanup({ enabled: false, days: 1 }, admin)).resolves.toEqual({ enabled: false, days: 1 })
    later(400 * DAY)
    expect((await incidents.sweep()).deleted).toBe(0)

    await incidents.setCleanup({ enabled: true, days: 30 }, admin)
    await expect(incidents.cleanup()).resolves.toEqual({ enabled: true, days: 30 })
    expect((await incidents.sweep()).deleted).toBe(1)
    await expect(database.incidentCleanup.findUnique({ where: { id: 1 } })).resolves.toMatchObject({ changedBy: admin })
  })

  it('lists the incidents for the board, the last seen first, by status and severity, and finds one', async () => {
    const ann = await user()
    const one = await incidents.record(signal('list-one', { userId: ann }))
    later(HOUR)
    const two = await incidents.record(signal('list-two'))

    await expect(incidents.list({ limit: 10 })).resolves.toMatchObject([
      { id: two.incident.id },
      { id: one.incident.id }
    ])
    await expect(incidents.list({ status: 'closed', limit: 10 })).resolves.toEqual([])
    await expect(incidents.list({ severity: 'low', limit: 1 })).resolves.toHaveLength(1)
    await expect(incidents.find(one.incident.id)).resolves.toMatchObject({ users: 1, bots: 0 })
    await expect(incidents.find(randomUUID())).resolves.toBeNull()
  })
})
