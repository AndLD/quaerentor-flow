import type { INestApplication } from '@nestjs/common'
import {
  API_ERROR_CODE,
  PERMISSION,
  REPORT_KIND,
  reportAllowanceSchema,
  reportListSchema,
  reportSchema,
  roleSchema,
  type Report
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { MemoryFiles } from '../../../../packages/modules/test/support/accounts/memory-files.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

// The routes of the users' reports (task 18.2), through the API: what a user sends and reads, what is refused, and who opens a picture.

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const context = { page: '/app/bots', browser: 'Firefox on Linux', botId: null, runId: null }
const body = (text: string, pictures: string[] = []): Record<string, unknown> => ({
  kind: REPORT_KIND.Problem,
  text,
  pictures,
  context
})

describe("the API's reports of the users (task 18.2)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let NO_SECOND_FACTOR: SignedInUser
  let OTHER_ADMIN: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const files = new MemoryFiles()
  const cognito = new CognitoStub()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    payload?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(payload !== undefined && { body: JSON.stringify(payload) })
    })
    const text = await response.text()
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) }
  }

  const sent = async (user: SignedInUser, text: string, pictures: string[] = []): Promise<Report> =>
    reportSchema.parse((await call(user, 'POST', '/support/reports', body(text, pictures))).body)

  const picture = (user: SignedInUser | null, path: string): Promise<Response> =>
    fetch(`${url}${path}`, { headers: user ? { cookie: user.cookie } : {} })

  async function roleOf(name: string, user: SignedInUser, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_support_reports')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, files, identity: stubIdentity(cognito) }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    NO_SECOND_FACTOR = await signedIn(url, cognito, 'plain@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    await roleOf('support watchers', VIEWER, [PERMISSION.SupportView])
    await roleOf('bot watchers', OTHER_ADMIN, [PERMISSION.BotsView])
    await roleOf('support without the factor', NO_SECOND_FACTOR, [PERMISSION.SupportView])
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterEach(async () => {
    await database.supportReport.deleteMany()
    files.files.clear()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('needs a signed-in user for every route', async () => {
    const id = '00000000-0000-4000-8000-000000000001'
    for (const [method, path] of [
      ['GET', '/support/reports'],
      ['GET', '/support/reports/allowance'],
      ['POST', '/support/reports'],
      ['GET', `/support/reports/${id}`],
      ['POST', `/support/reports/${id}/messages`],
      ['GET', '/files/support/00000000-0000-4000-8000-000000000001.jpg']
    ] as const) {
      expect((await call(null, method, path, method === 'POST' ? body('x') : undefined)).status).toBe(401)
    }
  })

  it('takes a report with a picture, lists it, and lets the user follow the conversation and write again', async () => {
    const report = await sent(ANN, 'The run fails', [JPEG.toString('base64')])

    expect(report).toMatchObject({ kind: 'problem', status: 'new', answered: false, page: '/app/bots' })
    expect(report.messages[0]?.pictures).toHaveLength(1)
    expect(reportAllowanceSchema.parse((await call(ANN, 'GET', '/support/reports/allowance')).body)).toEqual({
      left: 9,
      limit: 10,
      pictures: true
    })
    const list = reportListSchema.parse((await call(ANN, 'GET', '/support/reports')).body)
    expect(list.reports.map(({ id, title }) => [id, title])).toEqual([[report.id, 'The run fails']])

    const more = await call(ANN, 'POST', `/support/reports/${report.id}/messages`, { text: 'More', pictures: [] })
    expect(more.status).toBe(201)
    expect(reportSchema.parse(more.body).messages.map(({ text }) => text)).toEqual(['The run fails', 'More'])
  })

  it('shows another user nothing of it: not the report, not the conversation, not the picture', async () => {
    const report = await sent(ANN, 'The run fails', [JPEG.toString('base64')])
    const path = report.messages[0]?.pictures[0]?.url ?? ''

    expect(reportListSchema.parse((await call(BOB, 'GET', '/support/reports')).body).reports).toEqual([])
    expect((await call(BOB, 'GET', `/support/reports/${report.id}`)).status).toBe(404)
    expect(
      (await call(BOB, 'POST', `/support/reports/${report.id}/messages`, { text: 'Mine now', pictures: [] })).status
    ).toBe(404)
    for (const user of [BOB, OTHER_ADMIN, NO_SECOND_FACTOR]) {
      const refused = await picture(user, path)
      expect(refused.status).toBe(404)
      expect(refused.headers.get('cache-control')).toBe('private, no-store')
    }
    expect((await picture(null, path)).status).toBe(401)
    // The same as for a file that is not there
    expect((await picture(BOB, '/api/files/support/00000000-0000-4000-8000-000000000001.jpg')).status).toBe(404)
    expect((await picture(ANN, '/api/files/support/nothing.jpg')).status).toBe(404)
  })

  it('gives the picture to its user, and to an admin of the support with the second factor', async () => {
    const report = await sent(ANN, 'The run fails', [JPEG.toString('base64')])
    const path = report.messages[0]?.pictures[0]?.url ?? ''

    for (const user of [ANN, VIEWER, OWNER]) {
      const served = await picture(user, path)
      expect(served.status).toBe(200)
      expect(Buffer.from(await served.arrayBuffer())).toEqual(JPEG)
      expect(served.headers.get('cache-control')).toBe('private, no-store')
      expect(served.headers.get('content-type')).toBe('image/jpeg')
      expect(served.headers.get('x-content-type-options')).toBe('nosniff')
    }
    expect((await call(BOB, 'GET', `/support/reports/${report.id}`)).status).toBe(404)
  })

  it('refuses a text that looks like a key or a token, in a report and in a message, and keeps nothing of it', async () => {
    const report = await sent(ANN, 'The run fails')
    const secret = 'my key is AIzaSyA1234567890abcdefghijklmnopqrstuv'

    const first = await call(ANN, 'POST', '/support/reports', body(secret, [JPEG.toString('base64')]))
    const second = await call(ANN, 'POST', `/support/reports/${report.id}/messages`, { text: secret, pictures: [] })

    for (const refused of [first, second]) {
      expect(refused.status).toBe(422)
      expect(refused.body).toMatchObject({ code: API_ERROR_CODE.ReportSecret })
      expect(JSON.stringify(refused.body)).not.toContain('AIza')
    }
    expect(await database.supportReport.count()).toBe(1)
    expect(await database.supportMessage.count({ where: { text: { contains: 'AIza' } } })).toBe(0)
    expect(files.files.size).toBe(0)
  })

  it('refuses a picture that is no JPEG, a context that names an address, and the ten-a-day limit with 429', async () => {
    const notJpeg = Buffer.from('not a picture').toString('base64')
    expect((await call(ANN, 'POST', '/support/reports', body('It fails', [notJpeg]))).body).toMatchObject({
      code: API_ERROR_CODE.ImageRefused
    })
    const address = { ...body('It fails'), context: { ...context, page: 'https://example.com/app?token=1' } }
    expect((await call(ANN, 'POST', '/support/reports', address)).status).toBe(400)

    for (let number = 0; number < 10; number++) await sent(ANN, `Report ${String(number)}`)
    const eleventh = await call(ANN, 'POST', '/support/reports', body('One too many'))

    expect(eleventh.status).toBe(429)
    expect(eleventh.body).toMatchObject({ code: API_ERROR_CODE.ReportsUsed })
    // Bob's ten are his own
    expect((await call(BOB, 'POST', '/support/reports', body('Mine'))).status).toBe(201)
  })

  it('shows the answer and the status that an admin set, and opens a closed report again only within 14 days', async () => {
    const report = await sent(ANN, 'The run fails')
    await database.supportMessage.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000aa',
        reportId: report.id,
        author: 'admin',
        authorId: null,
        text: 'Fixed',
        createdAt: new Date(new Date(report.createdAt).getTime() + 1)
      }
    })
    await database.supportReport.update({
      where: { id: report.id },
      data: { status: 'resolved', closedAt: new Date(), updatedAt: new Date() }
    })

    const read = reportSchema.parse((await call(ANN, 'GET', `/support/reports/${report.id}`)).body)
    expect(read).toMatchObject({ status: 'resolved', answered: true })
    expect(read.reopenableUntil).not.toBeNull()
    expect(read.messages.map(({ author }) => author)).toEqual(['user', 'admin'])

    const reopened = await call(ANN, 'POST', `/support/reports/${report.id}/messages`, {
      text: 'Still fails',
      pictures: []
    })
    expect(reportSchema.parse(reopened.body)).toMatchObject({ status: 'new', closedAt: null, answered: false })

    await database.supportReport.update({
      where: { id: report.id },
      data: { status: 'wont_fix', closedAt: new Date(Date.now() - 15 * 86_400_000) }
    })
    const late = await call(ANN, 'POST', `/support/reports/${report.id}/messages`, { text: 'Again', pictures: [] })
    expect(late.status).toBe(409)
    expect(late.body).toMatchObject({ code: API_ERROR_CODE.ReportClosed })
  })
})
