import type { INestApplication } from '@nestjs/common'
import {
  type Notification,
  NOTIFICATION_EVENT,
  type NotificationList,
  type NotificationEventSetting,
  notificationListSchema,
  type NotificationSettings,
  notificationSettingsSchema,
  NOTIFICATIONS_SOCKET_PATH
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { io, type Socket } from 'socket.io-client'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { createTestDatabase } from './support/test-database.js'

interface Page {
  readonly socket: Socket
  readonly received: Notification[]
  readonly missed: Notification[]
  /** `connected`, or why it was refused. */
  readonly opened: Promise<string>
  readonly closed: Promise<void>
}

describe('the notifications of the API', () => {
  let app: INestApplication
  let url: string
  let drop: () => Promise<void>
  let OWNER: SignedInUser
  let ANN: SignedInUser
  let BOB: SignedInUser
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()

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

  const sockets: Socket[] = []

  /** A page's connection, with a session's cookie as a browser sends it: what it received, and its end. */
  function connect(cookie: string | null, options: { since?: string; origin?: string } = {}): Page {
    const socket = io(url.replace('[::1]', 'localhost'), {
      path: NOTIFICATIONS_SOCKET_PATH,
      transports: ['websocket'],
      reconnection: false,
      auth: options.since === undefined ? {} : { since: options.since },
      extraHeaders: { ...(cookie !== null && { cookie }), ...(options.origin && { origin: options.origin }) }
    })
    sockets.push(socket)
    const received: Notification[] = []
    const missed: Notification[] = []
    socket.on(NOTIFICATION_EVENT.New, (notification: Notification) => {
      received.push(notification)
    })
    socket.on(NOTIFICATION_EVENT.Missed, (list: Notification[]) => {
      missed.push(...list)
    })
    const opened = new Promise<string>((resolve) => {
      socket.on('connect', () => {
        resolve('connected')
      })
      socket.on('connect_error', (error) => {
        resolve(error.message)
      })
    })
    const closed = new Promise<void>((resolve) => {
      socket.on('disconnect', () => {
        resolve()
      })
    })
    return { socket, received, missed, opened, closed }
  }

  const soon = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 200))

  const limitsOf = (user: SignedInUser): Promise<unknown> =>
    call(OWNER, 'PUT', `/admin/users/${user.id}/limits`, {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    })

  beforeAll(async () => {
    const test = await createTestDatabase('api_notifications')
    drop = test.drop
    await cognito.start()
    app = await createApp(
      { logger: false },
      testServices({ database: test.database, identity: stubIdentity(cognito), queue })
    )
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    ANN = await signedIn(url, cognito, 'ann@example.com')
    BOB = await signedIn(url, cognito, 'bob@example.com')
  })

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect()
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
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    })
    const [told] = (await listOf(BOB)).items

    expect(told).toMatchObject({ kind: 'account.limits_changed', readAt: null })
    expect((await listOf(ANN)).items).toEqual([])
    await call(ANN, 'POST', `/notifications/${String(told?.id)}/read`, undefined, 404)
    await call(null, 'POST', '/notifications/search', {}, 401)
    expect(await call(BOB, 'POST', `/notifications/${String(told?.id)}/read`)).toEqual({ unread: 0 })
    expect(await call(OWNER, 'POST', '/notifications/read-all')).toEqual({ unread: 0 })
  })

  it('lets a user choose what to be told, and keeps what they switched off out of their list', async () => {
    const eventsOf = (settings: NotificationSettings): NotificationEventSetting[] =>
      settings.groups.flatMap((g) => g.events)
    const own = notificationSettingsSchema.parse(await call(ANN, 'GET', '/notifications/settings'))
    expect(own.groups.some(({ group }) => group === 'admin')).toBe(false)
    expect(
      notificationSettingsSchema
        .parse(await call(OWNER, 'GET', '/notifications/settings'))
        .groups.some(({ group }) => group === 'admin')
    ).toBe(true)
    await call(null, 'GET', '/notifications/settings', undefined, 401)

    const chosen = notificationSettingsSchema.parse(
      await call(ANN, 'PUT', '/notifications/settings', {
        scope: 'event',
        kind: 'account.limits_changed',
        channel: 'app',
        enabled: false
      })
    )
    expect(eventsOf(chosen).find(({ kind }) => kind === 'account.limits_changed')).toMatchObject({
      app: false,
      email: true
    })
    await call(OWNER, 'PUT', `/admin/users/${ANN.id}/limits`, {
      bots: null,
      topicsPerBot: null,
      runsPer24Hours: null,
      fixedItemsPerBot: null,
      retentionDays: null,
      dataRequestTestsPerDay: null,
      sentenceLength: null,
      guestsPerBot: null
    })
    expect((await listOf(ANN)).items).toEqual([])
    expect(
      eventsOf(notificationSettingsSchema.parse(await call(BOB, 'GET', '/notifications/settings'))).find(
        ({ kind }) => kind === 'account.limits_changed'
      )
    ).toMatchObject({ app: true })
    // The tests below tell ANN of their limits
    await call(ANN, 'PUT', '/notifications/settings', {
      scope: 'event',
      kind: 'account.limits_changed',
      channel: 'app',
      enabled: true
    })
  })

  it('keeps Telegram’s choice of the setup reminder apart from the website’s, and has none for what Telegram does not carry', async () => {
    const reminder = (settings: NotificationSettings): NotificationEventSetting | undefined =>
      settings.groups.flatMap((g) => g.events).find(({ kind }) => kind === 'account.setup_reminder')
    const base = { scope: 'event', kind: 'account.setup_reminder', enabled: false }
    expect(reminder(notificationSettingsSchema.parse(await call(BOB, 'GET', '/notifications/settings')))).toMatchObject(
      {
        app: true,
        telegram: true
      }
    )

    const chosen = notificationSettingsSchema.parse(
      await call(BOB, 'PUT', '/notifications/settings', { ...base, channel: 'telegram' })
    )
    expect(reminder(chosen)).toMatchObject({ app: true, email: true, telegram: false })
    // The other events have no Telegram, in the settings or as a choice
    expect(chosen.groups.flatMap((g) => g.events).find(({ kind }) => kind === 'run.failed')?.telegram).toBeNull()
    await call(
      BOB,
      'PUT',
      '/notifications/settings',
      { scope: 'event', kind: 'run.failed', channel: 'telegram', enabled: false },
      404
    )
    await call(
      BOB,
      'PUT',
      '/notifications/settings',
      { scope: 'group', group: 'keys_and_sources', channel: 'telegram', enabled: false },
      404
    )
    await call(BOB, 'PUT', '/notifications/settings', { ...base, channel: 'telegram', enabled: true })
  })

  it('has a choice of Telegram for the post that waits for review, on by default, and for the group that holds it (task 24.3)', async () => {
    const waits = (settings: NotificationSettings): NotificationEventSetting | undefined =>
      settings.groups.flatMap((g) => g.events).find(({ kind }) => kind === 'post.awaits_review')
    expect(waits(notificationSettingsSchema.parse(await call(BOB, 'GET', '/notifications/settings')))).toMatchObject({
      app: true,
      email: true,
      telegram: true
    })

    const off = notificationSettingsSchema.parse(
      await call(BOB, 'PUT', '/notifications/settings', {
        scope: 'event',
        kind: 'post.awaits_review',
        channel: 'telegram',
        enabled: false
      })
    )

    expect(waits(off)).toMatchObject({ app: true, email: true, telegram: false })
    await call(BOB, 'PUT', '/notifications/settings', {
      scope: 'event',
      kind: 'post.awaits_review',
      channel: 'telegram',
      enabled: true
    })
  })

  it('refuses to switch off what cannot be switched off, and the admins’ events to one who is not an admin', async () => {
    const locked = { scope: 'event', kind: 'security.new_device', channel: 'app', enabled: false }
    expect(await call(ANN, 'PUT', '/notifications/settings', locked, 422)).toMatchObject({
      code: 'notification_locked'
    })
    await call(
      ANN,
      'PUT',
      '/notifications/settings',
      { scope: 'group', group: 'security', channel: 'email', enabled: false },
      422
    )
    await call(
      ANN,
      'PUT',
      '/notifications/settings',
      { scope: 'group', group: 'admin', channel: 'app', enabled: false },
      404
    )
    await call(
      ANN,
      'PUT',
      '/notifications/settings',
      { scope: 'event', kind: 'nothing', channel: 'app', enabled: false },
      400
    )
    await call(null, 'PUT', '/notifications/settings', locked, 401)
    await call(OWNER, 'PUT', '/notifications/settings', {
      scope: 'group',
      group: 'admin',
      channel: 'email',
      enabled: true
    })
  })

  it('refuses a connection with no session, and one from another site’s page', async () => {
    // Without a cookie, or from another site's page, not even the transport opens
    await expect(connect(null).opened).resolves.toBe('websocket error')
    await expect(connect('session=wrong').opened).resolves.toBe('unauthorized')
    await expect(connect(ANN.cookie, { origin: 'https://elsewhere.example' }).opened).resolves.toBe('websocket error')
    await expect(connect(ANN.cookie, { origin: url.replace('[::1]', 'localhost') }).opened).resolves.toBe('connected')
  })

  it('delivers a new notification to each open page of its user and to no one else', async () => {
    // What the tests above queued is sent before the pages open
    await queue.runPending()
    const first = connect(ANN.cookie)
    const second = connect(ANN.cookie)
    const other = connect(BOB.cookie)
    await Promise.all([first.opened, second.opened, other.opened])

    await limitsOf(ANN)
    await queue.runPending()
    await soon()

    expect(first.received.map(({ kind }) => kind)).toEqual(['account.limits_changed'])
    expect(second.received).toEqual(first.received)
    expect(other.received).toEqual([])
  })

  it('tells a page what it missed since the time it names', async () => {
    const since = new Date().toISOString()
    await limitsOf(BOB)
    const page = connect(BOB.cookie, { since })
    await page.opened
    await soon()

    expect(page.missed.map(({ kind }) => kind)).toEqual(['account.limits_changed'])
  })

  it('closes a page whose session has ended, and tells it nothing', async () => {
    const page = connect(ANN.cookie)
    await page.opened

    await call(ANN, 'DELETE', '/session')
    await limitsOf(ANN)
    await queue.runPending()
    await page.closed

    expect(page.received).toEqual([])
  })
})
