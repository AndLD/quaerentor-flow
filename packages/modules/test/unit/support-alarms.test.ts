import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { jest } from '@jest/globals'
import { type AlarmKind, alarmQueue, INCIDENT_SEVERITY, type IncidentSeverity } from '@quaerentor/contracts'
import { INCIDENT_SOURCE, type IncidentSignal, type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { alarmOf, alarmPathOfNotice } from '../../src/notifications/application/alarms.js'
import { AlarmSwitches, type AlarmSwitchStore } from '../../src/notifications/application/alarm-switches.js'
import { Notifications } from '../../src/notifications/application/notifications.js'
import { createAlarmChannel } from '../../src/notifications/infrastructure/telegram-alarm-channel.js'
import { AlarmConsumer } from '../../src/notifications/interfaces/alarm.consumer.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import { Incidents } from '../../src/support/application/incidents.js'
import {
  INCIDENT_COUNTED,
  type IncidentCounted,
  type IncidentStore,
  type RecordedIncident,
  type StoredIncident
} from '../../src/support/application/incident-store.js'
import { everyoneWants, MemoryNotifications, noMail } from '../support/notifications/memory-notifications.js'

const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
const SITE = 'https://service.example'
const NOW = new Date('2027-01-05T10:00:00Z')
const INCIDENT_ID = '11111111-1111-4111-8111-111111111111'

const incidentOf = (severity: IncidentSeverity, overrides: Partial<StoredIncident> = {}): StoredIncident => ({
  id: INCIDENT_ID,
  source: INCIDENT_SOURCE.Request,
  kind: 'TypeError',
  place: 'GET:/bots/:botId',
  fingerprint: 'f',
  status: 'open',
  severity,
  severityByHand: false,
  count: 1,
  firstAt: NOW,
  lastAt: NOW,
  closedAt: null,
  sentryIssue: null,
  assigneeId: null,
  users: 2,
  bots: 1,
  ...overrides
})

/** A store that answers what the test scripts, and closes what it is told. */
class ScriptedStore {
  next: RecordedIncident = { counted: INCIDENT_COUNTED.New, severityBefore: null, incident: incidentOf('critical') }
  closing: StoredIncident[] = []

  record(): Promise<RecordedIncident> {
    return Promise.resolve(this.next)
  }

  closeQuiet(): Promise<StoredIncident[]> {
    return Promise.resolve(this.closing)
  }

  cleanup(): Promise<{ enabled: boolean; days: number }> {
    return Promise.resolve({ enabled: false, days: 90 })
  }
}

describe('the alarm chat and the support (task 18.5)', () => {
  let server: Server
  let apiUrl: string
  const sent: string[] = []

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = ''
      request.on('data', (chunk) => (body += String(chunk)))
      request.on('end', () => {
        sent.push((JSON.parse(body) as { text: string }).text)
        response.writeHead(200).end('{}')
      })
    })
    await new Promise<void>((listening) => server.listen(0, listening))
    apiUrl = `http://localhost:${String((server.address() as AddressInfo).port)}`
  })

  afterAll(() => {
    server.close()
  })

  beforeEach(() => {
    sent.length = 0
  })

  async function setUp(switched: readonly { kind: AlarmKind; enabled: boolean }[] = []): Promise<{
    incidents: Incidents
    notifications: Notifications
    store: ScriptedStore
    queue: InMemoryJobQueue
  }> {
    const queue = new InMemoryJobQueue()
    const switchStore: AlarmSwitchStore = {
      all: () => Promise.resolve(switched.map((each) => ({ ...each, changedAt: NOW, changedBy: null }))),
      set: () => Promise.reject(new Error('not used'))
    }
    let made = 0
    const notifications = new Notifications(
      new MemoryNotifications(),
      () => Promise.resolve(['ann']),
      everyoneWants,
      (id, text, path) => queue.send(alarmQueue, { text, ...(path !== undefined && { path }) }, { id }),
      () => Promise.resolve(),
      noMail,
      () => Promise.resolve(),
      { now: () => NOW },
      () => `id-${String(++made)}`,
      log,
      2000,
      undefined,
      new AlarmSwitches(switchStore, { now: () => NOW }, log)
    )
    await new AlarmConsumer(
      queue,
      createAlarmChannel({ token: 'T', chatId: '-1', apiUrl, siteUrl: SITE }, log)
    ).onApplicationBootstrap()
    const store = new ScriptedStore()
    return {
      incidents: new Incidents(store as unknown as IncidentStore, { now: () => NOW }, notifications),
      notifications,
      store,
      queue
    }
  }

  const signal: IncidentSignal = {
    source: INCIDENT_SOURCE.Request,
    kind: 'TypeError',
    place: 'GET:/bots/:botId',
    at: NOW
  }

  const recorded = (
    counted: IncidentCounted,
    severity: IncidentSeverity,
    severityBefore: IncidentSeverity | null,
    overrides: Partial<StoredIncident> = {}
  ): RecordedIncident => ({ counted, severityBefore, incident: incidentOf(severity, overrides) })

  it('tells a critical and a high incident at once, once, with the link to its page, and a medium and a low one not at all', async () => {
    const { incidents, store, queue } = await setUp()

    for (const [severity, id] of [
      [INCIDENT_SEVERITY.Critical, '21111111-1111-4111-8111-111111111111'],
      [INCIDENT_SEVERITY.High, '31111111-1111-4111-8111-111111111111'],
      [INCIDENT_SEVERITY.Medium, '41111111-1111-4111-8111-111111111111'],
      [INCIDENT_SEVERITY.Low, '51111111-1111-4111-8111-111111111111']
    ] as const) {
      store.next = recorded(INCIDENT_COUNTED.New, severity, null, {
        id,
        sentryIssue: severity === 'critical' ? 'ev-1' : null
      })
      await incidents.record(signal)
    }
    await queue.runPending()

    expect(sent).toEqual([
      '🔴 🛟 A critical incident: request TypeError at GET:/bots/:botId, 2 users hit. Sentry: ev-1.\nhttps://service.example/en/admin/support/incidents/21111111-1111-4111-8111-111111111111',
      '🟡 🛟 A high incident: request TypeError at GET:/bots/:botId, 2 users hit.\nhttps://service.example/en/admin/support/incidents/31111111-1111-4111-8111-111111111111'
    ])
  })

  it('tells a repeated incident of the same severity no more, one that rises once more, and the end of a told one when the sweep closes it', async () => {
    const { incidents, store, queue } = await setUp()

    store.next = recorded(INCIDENT_COUNTED.New, 'medium', null)
    await incidents.record(signal)
    store.next = recorded(INCIDENT_COUNTED.Repeated, 'medium', 'medium', { count: 2 })
    await incidents.record(signal)
    store.next = recorded(INCIDENT_COUNTED.Repeated, 'high', 'medium', { count: 3 })
    await incidents.record(signal)
    store.next = recorded(INCIDENT_COUNTED.Repeated, 'high', 'high', { count: 4 })
    await incidents.record(signal)
    await queue.runPending()

    expect(sent).toHaveLength(1)
    expect(sent[0]).toContain('🟡 🛟 A high incident')
  })

  it('says once that a told incident is closed, and nothing of one the chat never heard of', async () => {
    const { incidents, store, queue } = await setUp()
    const heard = incidentOf('critical')
    const unheard = incidentOf('low', { id: '61111111-1111-4111-8111-111111111111' })

    store.next = recorded(INCIDENT_COUNTED.New, 'critical', null)
    await incidents.record(signal)
    store.next = recorded(INCIDENT_COUNTED.New, 'low', null, { id: unheard.id })
    await incidents.record(signal)
    store.closing = [heard, unheard]
    await incidents.sweep()
    await queue.runPending()

    expect(sent).toHaveLength(2)
    expect(sent[1]).toContain('🟢 🛟 The critical incident is closed: request TypeError at GET:/bots/:botId.')
  })

  it('tells what an admin switched on, and nothing of what they switched off', async () => {
    const { incidents, store, queue } = await setUp([
      { kind: 'incident_medium', enabled: true },
      { kind: 'incident_critical', enabled: false }
    ])

    store.next = recorded(INCIDENT_COUNTED.New, 'critical', null, { id: '71111111-1111-4111-8111-111111111111' })
    await incidents.record(signal)
    store.next = recorded(INCIDENT_COUNTED.New, 'medium', null, { id: '81111111-1111-4111-8111-111111111111' })
    await incidents.record(signal)
    await queue.runPending()

    expect(sent).toHaveLength(1)
    expect(sent[0]).toContain('🟡 🛟 A medium incident')
  })

  it('tells an event that has a kind of its own once, by its own kind, and not as an incident too', async () => {
    const { incidents, notifications, store, queue } = await setUp()

    store.next = recorded(INCIDENT_COUNTED.New, 'high', null)
    await incidents.record({ ...signal, alarmed: true })
    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.RunsFailingInARow, params: { botId: 'b', runId: 'r' } })
    store.closing = [incidentOf('high')]
    await incidents.sweep()
    await queue.runPending()

    expect(sent).toEqual([
      expect.stringContaining('🟡 🤖 The scheduled runs of a bot failed in a row, and the bot is paused.')
    ])
  })

  it('tells a new report with no name and no word of its text, and leads to its page', async () => {
    const { notifications, queue } = await setUp()

    await notifications.tellAdmins({
      kind: NOTIFICATION_KIND.ReportCreated,
      params: { reportId: '91111111-1111-4111-8111-111111111111', kind: 'payment' },
      key: 'admin.report_created:91111111-1111-4111-8111-111111111111'
    })
    await queue.runPending()

    expect(sent).toEqual([
      '🔵 🛟 A user sent a new report: payment.\nhttps://service.example/en/admin/support/reports/91111111-1111-4111-8111-111111111111'
    ])
  })

  it('words an incident that hit no one, or whose page is not named, and links nothing then', () => {
    const notice = {
      kind: NOTIFICATION_KIND.Incident,
      params: { severity: 'low', source: 'job', kind: 'Error', place: 'runs', users: 0 }
    }

    expect(alarmOf(notice)).toBe('🔵 🛟 A low incident: job Error at runs.')
    expect(alarmPathOfNotice(notice)).toBeUndefined()
    expect(alarmPathOfNotice({ kind: NOTIFICATION_KIND.ReportCreated, params: { kind: 'idea' } })).toBeUndefined()
    expect(alarmPathOfNotice({ kind: NOTIFICATION_KIND.UserJoined })).toBeUndefined()
    expect(alarmOf({ kind: NOTIFICATION_KIND.Incident, params: { severity: 'unheard' } })).toBeUndefined()
  })
})
