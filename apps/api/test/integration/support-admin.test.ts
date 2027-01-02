import { randomUUID } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import {
  AUDIT_ACTION,
  auditListSchema,
  incidentCleanupSchema,
  INCIDENT_SEVERITY,
  PERMISSION,
  REPORT_AUTHOR,
  REPORT_STATUS,
  roleSchema,
  supportIncidentListSchema,
  supportIncidentSchema,
  supportReportListSchema,
  supportReportSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe("the API's board of support (task 18.4)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  let OWNER: SignedInUser
  let READER: SignedInUser
  let OUTSIDER: SignedInUser
  let ANN: SignedInUser
  const now = new Date('2027-01-02T10:00:00.000Z')

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json().catch(() => ({})) }
  }

  async function report(text = 'The bot posts nothing'): Promise<string> {
    const id = randomUUID()
    await database.supportReport.create({
      data: {
        id,
        userId: ANN.id,
        kind: 'problem',
        status: REPORT_STATUS.New,
        page: '/app/bots',
        browser: 'Firefox on Linux',
        createdAt: now,
        updatedAt: now,
        messages: { create: { id: randomUUID(), author: REPORT_AUTHOR.User, authorId: ANN.id, text, createdAt: now } }
      }
    })
    return id
  }

  async function incident(): Promise<string> {
    const id = randomUUID()
    await database.incident.create({
      data: {
        id,
        source: 'stage',
        kind: 'TypeError',
        place: 'search',
        fingerprint: `stage:TypeError:search:${id}`,
        status: 'open',
        severity: INCIDENT_SEVERITY.Medium,
        count: 2,
        firstAt: now,
        lastAt: now
      }
    })
    return id
  }

  async function grant(user: SignedInUser, name: string, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_support_admin')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    READER = await signedInWithSecondFactor(url, cognito, 'reader@example.com')
    await grant(READER, 'support readers', [PERMISSION.SupportView])
    OUTSIDER = await signedInWithSecondFactor(url, cognito, 'outsider@example.com')
    await grant(
      OUTSIDER,
      'everything but support',
      Object.values(PERMISSION).filter((p) => p !== PERMISSION.SupportView && p !== PERMISSION.SupportManage)
    )
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterEach(async () => {
    await database.supportReport.deleteMany()
    await database.incident.deleteMany()
    await database.incidentCleanup.deleteMany()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('is closed to an admin with neither permission, to a user and to a visitor, on every route', async () => {
    const id = await report()
    const incidentId = await incident()
    const routes: [string, string, unknown?][] = [
      ['POST', '/admin/support/reports/search', {}],
      ['GET', `/admin/support/reports/${id}`],
      ['POST', `/admin/support/reports/${id}/messages`, { text: 'Hello' }],
      ['PUT', `/admin/support/reports/${id}/status`, { status: 'resolved' }],
      ['POST', '/admin/support/incidents/search', {}],
      ['GET', `/admin/support/incidents/${incidentId}`],
      ['PUT', `/admin/support/incidents/${incidentId}/severity`, { severity: 'low' }],
      ['GET', '/admin/support/cleanup'],
      ['PUT', '/admin/support/cleanup', { enabled: false, days: 30 }]
    ]
    for (const [method, path, body] of routes) {
      expect((await call(OUTSIDER, method, path, body)).status).toBe(403)
      expect((await call(ANN, method, path, body)).status).toBe(403)
      expect((await call(null, method, path, body)).status).toBe(401)
    }
    // Nothing changed
    expect((await database.supportReport.findUniqueOrThrow({ where: { id } })).status).toBe(REPORT_STATUS.New)
    expect(await database.supportMessage.count({ where: { author: REPORT_AUTHOR.Admin } })).toBe(0)
  })

  it('reads with support.view, with the account that sent the report, and changes nothing', async () => {
    const id = await report()

    const list = supportReportListSchema.parse((await call(READER, 'POST', '/admin/support/reports/search', {})).body)
    expect(list.reports).toMatchObject([{ id, title: 'The bot posts nothing', lastAuthor: 'user' }])
    expect(list.reports[0]?.account).toMatchObject({ id: ANN.id, email: 'ann@example.com' })
    const found = supportReportSchema.parse((await call(READER, 'GET', `/admin/support/reports/${id}`)).body)
    expect(found).toMatchObject({ page: '/app/bots', browser: 'Firefox on Linux', bot: null })
    expect(found.messages).toHaveLength(1)

    expect((await call(READER, 'POST', `/admin/support/reports/${id}/messages`, { text: 'Hi' })).status).toBe(403)
    expect((await call(READER, 'PUT', `/admin/support/reports/${id}/status`, { status: 'resolved' })).status).toBe(403)
    expect((await call(READER, 'PUT', '/admin/support/cleanup', { enabled: false, days: 7 })).status).toBe(403)
  })

  it('filters the reports by status and kind, and refuses a filter that is none', async () => {
    const id = await report()
    await report('Another')
    await database.supportReport.update({ where: { id }, data: { status: REPORT_STATUS.InProgress } })

    const by = async (filter: unknown): Promise<string[]> =>
      supportReportListSchema
        .parse((await call(READER, 'POST', '/admin/support/reports/search', filter)).body)
        .reports.map((row) => row.id)
    expect(await by({ status: 'in_progress' })).toEqual([id])
    expect(await by({ kind: 'idea' })).toEqual([])
    expect(await by({})).toHaveLength(2)
    expect((await call(READER, 'POST', '/admin/support/reports/search', { status: 'gone' })).status).toBe(400)
  })

  it('answers a report as the service, moves it, refuses a key, and writes the report into the audit log and never a word of the text', async () => {
    const id = await report()

    const answered = await call(OWNER, 'POST', `/admin/support/reports/${id}/messages`, {
      text: 'We are looking at it'
    })
    expect(answered.status).toBe(201)
    const conversation = supportReportSchema.parse(answered.body)
    expect(conversation.lastAuthor).toBe('admin')
    expect(conversation.messages.map(({ author }) => author)).toEqual(['user', 'admin'])
    const message = await database.supportMessage.findFirstOrThrow({ where: { reportId: id, author: 'admin' } })
    expect(message.authorId).toBe(OWNER.id)

    const secret = await call(OWNER, 'POST', `/admin/support/reports/${id}/messages`, {
      text: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789'
    })
    expect(secret.status).toBe(422)
    expect(secret.body).toMatchObject({ code: 'report_secret' })
    expect((await call(OWNER, 'POST', `/admin/support/reports/${randomUUID()}/messages`, { text: 'Hi' })).status).toBe(
      404
    )
    expect((await call(OWNER, 'POST', `/admin/support/reports/${id}/messages`, { text: '  ' })).status).toBe(400)

    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.SupportAnswer, target: id })).body
    )
    expect(log.entries).toHaveLength(1)
    expect(JSON.stringify(log.entries[0])).not.toContain('looking at it')
    expect(log.entries[0]?.actor?.email).toBe('owner@example.com')
  })

  it('sets the status: a closed one takes its closing time, which stays while it is closed, and an open one takes none', async () => {
    const id = await report()
    const set = (status: string): ReturnType<typeof call> =>
      call(OWNER, 'PUT', `/admin/support/reports/${id}/status`, { status })

    const resolved = supportReportSchema.parse((await set('resolved')).body)
    expect(resolved.status).toBe('resolved')
    expect(resolved.closedAt).not.toBeNull()
    const closedAt = resolved.closedAt
    expect(supportReportSchema.parse((await set('wont_fix')).body)).toMatchObject({ status: 'wont_fix', closedAt })
    expect(supportReportSchema.parse((await set('in_progress')).body)).toMatchObject({
      status: 'in_progress',
      closedAt: null
    })
    expect((await set('done')).status).toBe(400)
    expect(
      (await call(OWNER, 'PUT', `/admin/support/reports/${randomUUID()}/status`, { status: 'resolved' })).status
    ).toBe(404)

    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.SupportReportStatus, target: id })).body
    )
    expect(log.entries.map(({ change }) => change)).toEqual([
      { status: 'in_progress' },
      { status: 'wont_fix' },
      { status: 'resolved' }
    ])
  })

  it('tells the user of an answer and of a status change in the app, once for an answer that sets the status, with the report’s id and no word of the answer', async () => {
    const id = await report()
    const told = async (): Promise<{ kind: string; params: Record<string, unknown> }[]> =>
      (
        (await call(ANN, 'POST', '/notifications/search', {})).body as {
          items: { kind: string; params: Record<string, unknown> }[]
        }
      ).items.filter(({ params }) => params['reportId'] === id)

    await call(OWNER, 'POST', `/admin/support/reports/${id}/messages`, { text: 'A private answer' })
    await call(OWNER, 'PUT', `/admin/support/reports/${id}/status`, { status: 'in_progress' })
    await call(OWNER, 'POST', `/admin/support/reports/${id}/messages`, { text: 'Fixed it', status: 'resolved' })
    // A status set to what it is tells no one
    await call(OWNER, 'PUT', `/admin/support/reports/${id}/status`, { status: 'resolved' })

    const notices = await told()
    expect(notices.map(({ kind, params }) => [kind, params['status'] ?? null]).sort()).toEqual(
      [
        ['account.problem_replied', null],
        ['account.problem_replied', 'resolved'],
        ['account.report_status', 'in_progress']
      ].sort()
    )
    expect(JSON.stringify(notices)).not.toMatch(/private answer|Fixed it/)
    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.SupportAnswer, target: id })).body
    )
    const changes = log.entries.map(({ change }) => change)
    expect(changes).toHaveLength(2)
    expect(changes).toEqual(expect.arrayContaining([{}, { status: 'resolved' }]))
  })

  it('lists the incidents with their reach, sets a severity by hand that the rules then leave, and audits it', async () => {
    const id = await incident()
    const bot = randomUUID()
    await database.bot.create({
      data: { id: bot, userId: ANN.id, name: 'News', state: 'active', version: 1, createdAt: now, updatedAt: now }
    })
    await database.incidentHit.create({
      data: { id: randomUUID(), incidentId: id, userId: ANN.id, botId: bot, firstAt: now, lastAt: now }
    })

    const list = supportIncidentListSchema.parse(
      (await call(READER, 'POST', '/admin/support/incidents/search', { severity: 'medium' })).body
    )
    expect(list.incidents).toMatchObject([{ id, count: 2, users: 1, bots: 1, severityByHand: false }])
    expect(
      supportIncidentListSchema.parse(
        (await call(READER, 'POST', '/admin/support/incidents/search', { status: 'closed' })).body
      ).incidents
    ).toEqual([])
    const detail = supportIncidentSchema.parse((await call(READER, 'GET', `/admin/support/incidents/${id}`)).body)
    expect(detail.reach).toMatchObject([
      { user: { id: ANN.id, email: 'ann@example.com' }, bot: { id: bot, name: 'News' } }
    ])

    const set = await call(OWNER, 'PUT', `/admin/support/incidents/${id}/severity`, { severity: 'critical' })
    expect(supportIncidentSchema.parse(set.body)).toMatchObject({ severity: 'critical', severityByHand: true })
    expect(
      (await call(OWNER, 'PUT', `/admin/support/incidents/${randomUUID()}/severity`, { severity: 'low' })).status
    ).toBe(404)
    expect((await call(OWNER, 'PUT', `/admin/support/incidents/${id}/severity`, { severity: 'dire' })).status).toBe(400)
    expect((await call(READER, 'GET', `/admin/support/incidents/${randomUUID()}`)).status).toBe(404)

    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.SupportIncidentSeverity, target: id }))
        .body
    )
    expect(log.entries.map(({ change }) => change)).toEqual([{ severity: 'critical' }])
  })

  it('reads the clean-up as it is by default, sets it off and on with its days, and audits each change', async () => {
    expect(incidentCleanupSchema.parse((await call(READER, 'GET', '/admin/support/cleanup')).body)).toEqual({
      enabled: true,
      days: 90
    })

    expect((await call(OWNER, 'PUT', '/admin/support/cleanup', { enabled: false, days: 30 })).body).toEqual({
      enabled: false,
      days: 30
    })
    expect((await call(READER, 'GET', '/admin/support/cleanup')).body).toEqual({ enabled: false, days: 30 })
    expect((await call(OWNER, 'PUT', '/admin/support/cleanup', { enabled: true, days: 60 })).body).toEqual({
      enabled: true,
      days: 60
    })
    expect((await call(OWNER, 'PUT', '/admin/support/cleanup', { enabled: true, days: 0 })).status).toBe(400)
    expect((await call(OWNER, 'PUT', '/admin/support/cleanup', { enabled: true })).status).toBe(400)

    const log = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.SupportCleanup })).body
    )
    expect(log.entries.map(({ change }) => change)).toEqual([
      { enabled: true, days: 60 },
      { enabled: false, days: 30 }
    ])
  })
})
