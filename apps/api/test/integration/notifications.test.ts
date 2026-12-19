import type { INestApplication } from '@nestjs/common'
import { type NotificationList, notificationListSchema } from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

describe('the notifications of the API', () => {
  let app: INestApplication
  let url: string
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()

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
    return response.json()
  }

  const listOf = async (user: SignedInUser): Promise<NotificationList> =>
    notificationListSchema.parse(await call(user, 'POST', '/notifications/search', {}))

  beforeAll(async () => {
    const test = await createTestDatabase('api_notifications')
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database: test.database, identity: stubIdentity(cognito), queue: new InMemoryJobQueue() })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('tells the admins of each new account, with no email', async () => {
    const { items, unread } = await listOf(OWNER)

    expect(unread).toBe(2)
    expect(items.map(({ kind, params }) => [kind, params])).toEqual([
      ['admin.user_joined', { userId: BOB.id }],
      ['admin.user_joined', { userId: ANN.id }]
    ])
  })

  it('shows a user their own alone, and lets no one else mark them read', async () => {
    await call(OWNER, 'PUT', `/admin/users/${BOB.id}/limits`, {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null
    })
    const [told] = (await listOf(BOB)).items

    expect(told).toMatchObject({ kind: 'account.limits_changed', readAt: null })
    expect((await listOf(ANN)).items).toEqual([])
    await call(ANN, 'POST', `/notifications/${String(told?.id)}/read`, undefined, 404)
    await call(null, 'POST', '/notifications/search', {}, 401)
    expect(await call(BOB, 'POST', `/notifications/${String(told?.id)}/read`)).toEqual({ unread: 0 })
    expect(await call(OWNER, 'POST', '/notifications/read-all')).toEqual({ unread: 0 })
  })
})
