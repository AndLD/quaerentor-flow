import type { INestApplication } from '@nestjs/common'
import {
  AUDIT_ACTION,
  type AuditEntry,
  auditListSchema,
  type NotificationList,
  noticeAudienceSchema,
  noticeSentSchema,
  PERMISSION,
  roleSchema
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { RecordingSender } from '../../../../packages/modules/test/support/notifications/memory-emails.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { createApp } from '../../src/create-app.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

const NOTICE = '5f0c1c7e-3a5e-4f43-9d52-0a0f2f3f0001'
const TEXT = { id: NOTICE, uk: 'Завтра технічні роботи', en: 'Maintenance tomorrow' }

describe('the notice of an admin to every user', () => {
  let app: INestApplication
  let url: string
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let WATCHER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  let CARL: SignedInUser
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const sender = new RecordingSender()

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown,
    status = 200
  ): Promise<unknown> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    expect([path, response.status]).toEqual([path, status])
    return response.json().catch(() => ({}))
  }

  const listOf = async (user: SignedInUser): Promise<NotificationList['items']> =>
    ((await call(user, 'POST', '/notifications/search', {})) as NotificationList).items.filter(
      ({ kind }) => kind === 'service.notice'
    )
  const noticeEmailsTo = (email: string): number =>
    sender.sent.filter(({ to, subject }) => to === email && subject.includes('Повідомлення від сервісу')).length

  beforeAll(async () => {
    const test = await createTestDatabase('api_notices')
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({
        database: test.database,
        identity: stubIdentity(cognito),
        queue,
        emails: sender,
        siteUrl: 'https://news.example'
      })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    WATCHER = await signedInWithSecondFactor(url, cognito, 'watcher@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    const role = roleSchema.parse(
      await call(OWNER, 'POST', '/admin/roles', { name: 'watchers', permissions: [PERMISSION.UsersView] })
    )
    await call(OWNER, 'PUT', `/admin/admins/${WATCHER.id}/roles/${role.id}`)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
    CARL = await signedIn(url, cognito, 'carl@example.com')
    await queue.runPending()
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('is for an admin who holds notices.send alone, and a notice is checked before anyone is told', async () => {
    for (const user of [WATCHER, ANN]) {
      await call(user, 'GET', '/admin/notices/audience', undefined, 403)
      await call(user, 'POST', '/admin/notices', TEXT, 403)
    }
    await call(null, 'POST', '/admin/notices', TEXT, 401)
    await call(OWNER, 'POST', '/admin/notices', { ...TEXT, en: '  ' }, 400)
    await call(OWNER, 'POST', '/admin/notices', { ...TEXT, uk: 'я'.repeat(501) }, 400)
    await call(OWNER, 'POST', '/admin/notices', { ...TEXT, id: 'not-an-id' }, 400)
    await call(OWNER, 'POST', '/admin/notices', { id: NOTICE, uk: 'Лише українською' }, 400)
    expect(await listOf(ANN)).toEqual([])
  })

  it('says how many people it reaches: every active account, a person who waits is not one of them', async () => {
    const { users } = noticeAudienceSchema.parse(await call(OWNER, 'GET', '/admin/notices/audience'))

    // The owner, the watcher, Ann, Bob and Carl
    expect(users).toBe(5)
  })

  it('reaches every user once, in the list and by email in the language of the account, as each chose', async () => {
    // The emails to every user are off at first (I-253): an admin switches them on, and this suite reads what each person chose
    await call(OWNER, 'PUT', '/admin/emails/switches/everyone', { enabled: true })
    await call(BOB, 'PUT', '/notifications/settings', {
      scope: 'event',
      kind: 'service.notice',
      channel: 'app',
      enabled: false
    })
    await call(CARL, 'PUT', '/notifications/settings', {
      scope: 'group',
      group: 'service',
      channel: 'email',
      enabled: false
    })
    sender.sent.length = 0

    const sent = noticeSentSchema.parse(await call(OWNER, 'POST', '/admin/notices', TEXT))
    await queue.runPending()

    expect(sent).toEqual({ users: 5 })
    expect((await listOf(ANN)).map(({ params }) => params)).toEqual([{ uk: TEXT.uk, en: TEXT.en }])
    expect(await listOf(BOB)).toEqual([])
    expect(await listOf(CARL)).toHaveLength(1)
    expect(await listOf(OWNER)).toHaveLength(1)
    expect(await listOf(WATCHER)).toHaveLength(1)
    expect(noticeEmailsTo('ann@example.com')).toBe(1)
    expect(noticeEmailsTo('bob@example.com')).toBe(1)
    expect(noticeEmailsTo('carl@example.com')).toBe(0)
    expect(sender.sent.find(({ to }) => to === 'ann@example.com')?.text).toContain(TEXT.uk)
  })

  it('reaches no one twice when the same notice is posted again, and a new one reaches all again', async () => {
    await call(OWNER, 'POST', '/admin/notices', TEXT)
    await queue.runPending()
    expect(await listOf(ANN)).toHaveLength(1)
    expect(noticeEmailsTo('ann@example.com')).toBe(1)

    await call(OWNER, 'POST', '/admin/notices', { ...TEXT, id: '5f0c1c7e-3a5e-4f43-9d52-0a0f2f3f0002' })
    expect(await listOf(ANN)).toHaveLength(2)
  })

  it('is written to the audit log with its words and the number of people it was handed to', async () => {
    const entries = auditListSchema.parse(
      await call(OWNER, 'POST', '/admin/audit/search', { action: AUDIT_ACTION.NoticeSend })
    ).entries
    const [newest, first] = entries as [AuditEntry, AuditEntry]

    expect(entries).toHaveLength(3)
    expect(first).toMatchObject({
      actor: { id: OWNER.id },
      action: 'notice.send',
      target: { type: 'notice', id: NOTICE, email: null },
      change: { uk: TEXT.uk, en: TEXT.en, users: 5 }
    })
    expect(newest.target.id).toBe('5f0c1c7e-3a5e-4f43-9d52-0a0f2f3f0002')
  })
})
