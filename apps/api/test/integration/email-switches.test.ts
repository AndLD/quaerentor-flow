import type { INestApplication } from '@nestjs/common'
import {
  AUDIT_ACTION,
  auditListSchema,
  EMAIL_KINDS,
  emailCountSchema,
  emailKindsSchema,
  emailSendingSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import type { Email } from '@quaerentor/kernel'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const WITH_EMAILS: readonly string[] = [
  PERMISSION.EmailsView,
  PERMISSION.EmailsManage,
  PERMISSION.NoticesSend,
  PERMISSION.MaintenanceManage,
  PERMISSION.LegalManage
]

describe("the API's choice of the emails and the count of the month (I-253)", () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const mails: Email[] = []
  let OWNER: SignedInUser
  let VIEWER: SignedInUser
  let MANAGER: SignedInUser
  let SENDER: SignedInUser
  let OTHER_ADMIN: SignedInUser
  let ANN: SignedInUser

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    return { status: response.status, body: await response.json().catch(() => ({})), headers: response.headers }
  }

  const toAnn = (): Email[] => mails.filter(({ to }) => to === 'ann@example.com')
  const setSwitch = (user: SignedInUser | null, group: string, enabled: boolean): ReturnType<typeof call> =>
    call(user, 'PUT', `/admin/emails/switches/${group}`, { enabled })
  const enabledOf = async (group: string): Promise<boolean | null | undefined> =>
    emailKindsSchema
      .parse((await call(MANAGER, 'GET', '/admin/emails/kinds')).body)
      .groups.find((each) => each.group === group)?.enabled
  async function roleFor(user: SignedInUser, name: string, permissions: string[]): Promise<void> {
    const role = roleSchema.parse((await call(OWNER, 'POST', '/admin/roles', { name, permissions })).body)
    expect((await call(OWNER, 'PUT', `/admin/admins/${user.id}/roles/${role.id}`)).status).toBe(200)
  }

  beforeAll(async () => {
    const test = await createTestDatabase('api_email_switches')
    database = test.database
    drop = test.drop
    await cognito.start()
    let made = 0
    app = await createApp(
      { logger: false },
      testServices({
        database,
        identity: stubIdentity(cognito),
        queue,
        emails: {
          provider: 'ses',
          delivers: true,
          send: (email) => {
            mails.push(email)
            return Promise.resolve({ messageId: `m${String((made += 1))}` })
          }
        }
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    VIEWER = await signedInWithSecondFactor(url, cognito, 'viewer@example.com')
    await roleFor(VIEWER, 'email viewers', [PERMISSION.EmailsView])
    MANAGER = await signedInWithSecondFactor(url, cognito, 'manager@example.com')
    await roleFor(MANAGER, 'email managers', [PERMISSION.EmailsManage])
    SENDER = await signedInWithSecondFactor(url, cognito, 'sender@example.com')
    await roleFor(SENDER, 'notice senders', [PERMISSION.NoticesSend])
    OTHER_ADMIN = await signedInWithSecondFactor(url, cognito, 'other@example.com')
    await roleFor(
      OTHER_ADMIN,
      'everything else',
      Object.values(PERMISSION).filter((permission) => !WITH_EMAILS.includes(permission))
    )
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  beforeEach(async () => {
    await queue.runPending()
    mails.length = 0
  })

  afterEach(async () => {
    await database.emailSettings.deleteMany()
    await database.emailCount.deleteMany()
    await database.notification.deleteMany()
    await database.emailLog.deleteMany()
    await database.auditEntry.deleteMany({ where: { action: { in: ['email_switch.set', 'email_settings.set'] } } })
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('shows the kinds in their three groups, the emails to every user off at first and those to one person on, to the role that holds emails.manage', async () => {
    const answer = await call(MANAGER, 'GET', '/admin/emails/kinds')

    expect(answer.status).toBe(200)
    const { groups, settings, emailsSent } = emailKindsSchema.parse(answer.body)
    expect(groups.map(({ group, enabled }) => [group, enabled])).toEqual([
      ['everyone', false],
      ['one', true],
      ['always', null]
    ])
    expect(groups.flatMap(({ kinds }) => kinds).sort()).toEqual([...EMAIL_KINDS].sort())
    expect(settings).toEqual({ pricePer1000: 0.1, warnAt: 3000, codesBySes: false })
    expect(emailsSent).toBe(true)
    expect(answer.headers.get('cache-control')).toBe('no-store')
  })

  it('is closed to an admin without the permission of each route, to a user and to a visitor', async () => {
    expect((await call(VIEWER, 'GET', '/admin/emails/kinds')).status).toBe(403)
    expect((await setSwitch(VIEWER, 'everyone', true)).status).toBe(403)
    expect((await call(MANAGER, 'GET', '/admin/emails/count')).status).toBe(403)
    for (const user of [OTHER_ADMIN, ANN]) {
      expect((await call(user, 'GET', '/admin/emails/count')).status).toBe(403)
      expect((await call(user, 'GET', '/admin/emails/kinds')).status).toBe(403)
      expect((await call(user, 'GET', '/admin/emails/sending')).status).toBe(403)
      expect((await setSwitch(user, 'one', false)).status).toBe(403)
      expect((await call(user, 'PUT', '/admin/emails/settings', { warnAt: 10 })).status).toBe(403)
    }
    expect((await call(null, 'GET', '/admin/emails/count')).status).toBe(401)
    expect((await setSwitch(null, 'everyone', true)).status).toBe(401)
    expect(await database.emailSettings.count()).toBe(0)
  })

  it('switches each of the two groups, refuses the group that is always sent and a body that is not one flag', async () => {
    expect((await setSwitch(MANAGER, 'everyone', true)).body).toEqual({ group: 'everyone', enabled: true })
    expect((await setSwitch(MANAGER, 'one', false)).body).toEqual({ group: 'one', enabled: false })

    expect(await enabledOf('everyone')).toBe(true)
    expect(await enabledOf('one')).toBe(false)
    expect(await enabledOf('always')).toBeNull()
    expect((await setSwitch(MANAGER, 'always', false)).status).toBe(404)
    expect((await setSwitch(MANAGER, 'nobody', false)).status).toBe(404)
    expect((await call(MANAGER, 'PUT', '/admin/emails/switches/one', { enabled: 'no' })).status).toBe(400)
    expect((await call(MANAGER, 'PUT', '/admin/emails/switches/one', { enabled: true, extra: 1 })).status).toBe(400)
  })

  it('sets the price, the warning and the provider of the codes, each alone, and refuses a price with more than four decimals or a body that names none', async () => {
    const set = (body: unknown): ReturnType<typeof call> => call(MANAGER, 'PUT', '/admin/emails/settings', body)

    expect((await set({ pricePer1000: 0.0875 })).body).toEqual({
      pricePer1000: 0.0875,
      warnAt: 3000,
      codesBySes: false
    })
    expect((await set({ warnAt: 500, codesBySes: true })).body).toEqual({
      pricePer1000: 0.0875,
      warnAt: 500,
      codesBySes: true
    })
    expect((await set({ pricePer1000: 0.12345 })).status).toBe(400)
    expect((await set({ pricePer1000: -1 })).status).toBe(400)
    expect((await set({ warnAt: 0 })).status).toBe(400)
    expect((await set({})).status).toBe(400)
    expect((await set({ codesBySes: 'yes' })).status).toBe(400)
    expect(emailKindsSchema.parse((await call(MANAGER, 'GET', '/admin/emails/kinds')).body).settings).toEqual({
      pricePer1000: 0.0875,
      warnAt: 500,
      codesBySes: true
    })
  })

  it('writes each change of a switch and of the settings into the audit log, with the admin who made it', async () => {
    await setSwitch(MANAGER, 'everyone', true)
    await call(MANAGER, 'PUT', '/admin/emails/settings', { pricePer1000: 0.09, warnAt: 100 })

    const switched = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.EmailSwitchSet })).body
    )
    const settings = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.EmailSettingsSet })).body
    )

    expect(switched.entries.map(({ change, target }) => [target.id, change])).toEqual([['everyone', { enabled: true }]])
    expect(settings.entries.map(({ change }) => change)).toEqual([{ pricePer1000: 0.09, warnAt: 100 }])
    expect(
      [...switched.entries, ...settings.entries].every(({ actor }) => actor?.email === 'manager@example.com')
    ).toBe(true)
  })

  it('tells a form of a sending to every user the box, the people it reaches and the emails of the month, and the box follows the switch', async () => {
    const sending = async (user: SignedInUser): Promise<ReturnType<typeof emailSendingSchema.parse>> =>
      emailSendingSchema.parse((await call(user, 'GET', '/admin/emails/sending')).body)

    expect(await sending(SENDER)).toMatchObject({
      alsoByEmail: false,
      provider: 'ses',
      confirmAbove: 100,
      sentThisMonth: 0,
      emailsSent: true
    })
    expect((await sending(SENDER)).reach).toBeGreaterThanOrEqual(1)
    await setSwitch(MANAGER, 'everyone', true)
    expect((await sending(SENDER)).alsoByEmail).toBe(true)
  })

  it('sends no email of a notice to every user by default, though the website keeps it, and one with the box ticked is sent and counted', async () => {
    const notice = (body: object): ReturnType<typeof call> =>
      call(SENDER, 'POST', '/admin/notices', { id: crypto.randomUUID(), uk: 'Текст', en: 'Text', ...body })

    expect((await notice({})).status).toBe(200)
    await queue.runPending()
    expect(toAnn()).toHaveLength(0)
    expect(await database.notification.count({ where: { kind: 'service.notice' } })).toBeGreaterThanOrEqual(1)

    expect((await notice({ alsoByEmail: true })).status).toBe(200)
    await queue.runPending()
    expect(toAnn()).toHaveLength(1)
    const count = emailCountSchema.parse((await call(VIEWER, 'GET', '/admin/emails/count')).body)
    expect(count.provider).toBe('ses')
    expect(count.months[0]).toMatchObject({ provider: 'ses', sent: expect.any(Number) as number })
    expect(count.months[0]?.kinds.find(({ kind }) => kind === 'service.notice')?.sent).toBeGreaterThanOrEqual(1)
    const audit = auditListSchema.parse(
      (await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.NoticeSend })).body
    )
    expect(audit.entries.map(({ change }) => (change as { alsoByEmail?: boolean }).alsoByEmail)).toContain(true)
  })

  it('sends the emails of a notice when the switch of everyone is on, and none when the box of the sending is cleared', async () => {
    await setSwitch(MANAGER, 'everyone', true)
    const notice = (body: object): ReturnType<typeof call> =>
      call(SENDER, 'POST', '/admin/notices', { id: crypto.randomUUID(), uk: 'Текст', en: 'Text', ...body })

    expect((await notice({})).status).toBe(200)
    await queue.runPending()
    expect(toAnn()).toHaveLength(1)

    mails.length = 0
    expect((await notice({ alsoByEmail: false })).status).toBe(200)
    await queue.runPending()
    expect(toAnn()).toHaveLength(0)
  })

  it('counts the emails of the month for the role that holds emails.view, by kind, with no person in the answer', async () => {
    await setSwitch(MANAGER, 'everyone', true)
    await call(SENDER, 'POST', '/admin/notices', { id: crypto.randomUUID(), uk: 'Текст', en: 'Text' })
    await queue.runPending()

    const answer = await call(VIEWER, 'GET', '/admin/emails/count')

    expect(answer.status).toBe(200)
    expect(JSON.stringify(answer.body)).not.toContain('@')
    expect(emailCountSchema.parse(answer.body)).toMatchObject({
      emailsSent: true,
      codesCounted: false,
      pricePer1000: 0.1,
      warnAt: 3000
    })
  })
})
