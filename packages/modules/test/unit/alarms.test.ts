import { alarmOf } from '../../src/notifications/application/alarms.js'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { jest } from '@jest/globals'
import { type AdminDashboard, alarmQueue, adminWatchQueue } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND, PassingFailure } from '@quaerentor/kernel'
import { AdminWatch } from '../../src/admin-dashboard/application/admin-watch.js'
import { AdminWatchConsumer } from '../../src/admin-dashboard/interfaces/admin-watch.consumer.js'
import { Notifications } from '../../src/notifications/application/notifications.js'
import { createAlarmChannel } from '../../src/notifications/infrastructure/telegram-alarm-channel.js'
import { AlarmConsumer } from '../../src/notifications/interfaces/alarm.consumer.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import {
  everyoneWants,
  MemoryNotifications,
  noMail,
  RecordingNotifier
} from '../support/notifications/memory-notifications.js'

const logged = jest.fn()
const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: logged, error: jest.fn() }

describe('the alarm chat', () => {
  let server: Server
  let apiUrl: string
  let status = 200
  const sent: { path: string; body: { chat_id: string; text: string } }[] = []

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = ''
      request.on('data', (chunk) => (body += String(chunk)))
      request.on('end', () => {
        sent.push({ path: request.url ?? '', body: JSON.parse(body) as { chat_id: string; text: string } })
        response.writeHead(status).end('{}')
      })
    })
    await new Promise<void>((listening) => server.listen(0, listening))
    apiUrl = `http://localhost:${String((server.address() as AddressInfo).port)}`
  })

  afterAll(() => {
    server.close()
  })

  beforeEach(() => {
    status = 200
    sent.length = 0
  })

  const channelOf = (settings: { token?: string; siteUrl?: string } = {}): ReturnType<typeof createAlarmChannel> =>
    createAlarmChannel({ token: 'T', chatId: '-1', apiUrl, siteUrl: '', ...settings }, log)

  async function setUp(): Promise<{ notifications: Notifications; queue: InMemoryJobQueue }> {
    const queue = new InMemoryJobQueue()
    let made = 0
    const notifications = new Notifications(
      new MemoryNotifications(),
      () => Promise.resolve(['ann']),
      everyoneWants,
      (id, text) => queue.send(alarmQueue, { text }, { id }),
      () => Promise.resolve(),
      noMail,
      () => Promise.resolve(),
      { now: () => new Date('2026-12-20T10:00:00Z') },
      () => `id-${String(++made)}`,
      log
    )
    await new AlarmConsumer(queue, channelOf()).onApplicationBootstrap()
    return { notifications, queue }
  }

  const texts = (): string[] => sent.map(({ body }) => body.text)

  it('sends one message of each event that cannot wait, with the colour of its severity', async () => {
    const { notifications, queue } = await setUp()

    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.WaitlistJoined, params: { userId: 'u' } })
    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.UserCapReached })
    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.RunsFailingInARow })
    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.RolesChanged })
    // An event that can wait stays in the website
    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.UserJoined })
    await queue.runPending()

    expect(texts()).toEqual([
      '🔵 👤 A person joined the waiting list.',
      '🔵 👤 The cap of users is reached.',
      '🟡 🤖 The scheduled runs of a bot failed in a row, and the bot is paused.',
      '🟡 🔑 A role of the admin area was given or taken.'
    ])
    expect(sent[0]).toMatchObject({ path: '/botT/sendMessage', body: { chat_id: '-1' } })
  })

  it('tells what goes on once until it ends, and then says that it is well again', async () => {
    const { notifications, queue } = await setUp()
    const down = { kind: NOTIFICATION_KIND.RunnerDown, params: { group: 'web' } }
    const jobs = { kind: NOTIFICATION_KIND.JobsPilingUp, params: { failed: 12 } }
    const tier = { kind: NOTIFICATION_KIND.FreeTierNearLimit, params: { resource: 'database storage', percent: 85 } }

    await notifications.end('runner-down:web', down)
    for (const [name, notice] of [
      ['runner-down:web', down],
      ['jobs', jobs],
      ['tier', tier]
    ] as const) {
      await notifications.raise(name, notice)
      await notifications.raise(name, notice)
      await notifications.end(name, notice)
    }
    // What has no words for its end says nothing then
    await notifications.raise('roles', { kind: NOTIFICATION_KIND.RolesChanged })
    await notifications.end('roles', { kind: NOTIFICATION_KIND.RolesChanged })
    await queue.runPending()

    expect(texts()).toEqual([
      '🔴 ⚙️ The runner group web has no runner.',
      '🟢 ⚙️ The runner group web has a runner again.',
      '🟡 📥 12 failed jobs wait in the queues.',
      '🟢 📥 The failed jobs of the queues are few again.',
      "🟡 📦 The free tier's database storage is 85% used.",
      "🟢 📦 The free tier's database storage has room again.",
      '🟡 🔑 A role of the admin area was given or taken.'
    ])
  })

  it('fails nothing that raised the event when Telegram refuses, and marks what may pass', async () => {
    const { notifications, queue } = await setUp()
    status = 500

    await expect(notifications.tellAdmins({ kind: NOTIFICATION_KIND.RunsFailingInARow })).resolves.toBeUndefined()
    await queue.runPending()

    await expect(channelOf().send('x')).rejects.toBeInstanceOf(PassingFailure)
    status = 429
    await expect(channelOf().send('x')).rejects.toBeInstanceOf(PassingFailure)
    status = 401
    await expect(channelOf().send('x')).rejects.toThrow('Telegram refused the alarm with 401')
    await expect(channelOf().send('x')).rejects.not.toBeInstanceOf(PassingFailure)
    const unreachable = createAlarmChannel({ token: 'T', chatId: '-1', apiUrl: 'http://localhost:9', siteUrl: '' }, log)
    await expect(unreachable.send('x')).rejects.toBeInstanceOf(PassingFailure)
  })

  it('tells again at the next look what could not be queued, the alarm and its end', async () => {
    const posted: string[] = []
    let broken = true
    const notifications = new Notifications(
      new MemoryNotifications(),
      () => Promise.resolve([]),
      everyoneWants,
      (_id, text) => {
        if (broken) return Promise.reject(new Error('the queue is away'))
        posted.push(text)
        return Promise.resolve()
      },
      () => Promise.resolve(),
      noMail,
      () => Promise.resolve(),
      { now: () => new Date() },
      () => 'id',
      { ...log, error: jest.fn() }
    )
    const down = { kind: NOTIFICATION_KIND.RunnerDown, params: { group: 'web' } }

    await notifications.raise('runner-down:web', down)
    broken = false
    await notifications.raise('runner-down:web', down)
    broken = true
    await notifications.end('runner-down:web', down)
    broken = false
    await notifications.end('runner-down:web', down)

    expect(posted).toEqual([
      '🔴 ⚙️ The runner group web has no runner.',
      '🟢 ⚙️ The runner group web has a runner again.'
    ])
  })

  it('links to the admin area where the site is known, and sends nothing without a chat', async () => {
    await channelOf({ siteUrl: 'https://example.org/' }).send('x')
    await channelOf({ token: '' }).send('y')

    expect(texts()).toEqual(['x\nhttps://example.org/en/admin'])
    expect(logged).toHaveBeenCalledTimes(1)
  })
})

describe('the service’s look at itself', () => {
  const reading = (part: Partial<AdminDashboard>): AdminDashboard => ({
    services: [
      { service: 'api', group: null, up: true },
      { service: 'runner', group: 'default', up: true }
    ],
    runs: { total: 0, failed: 0, failures: [] },
    queues: [{ name: 'library', waiting: 0, active: 0, delayed: 0, failed: 0, runners: 1 }],
    deadLetters: [],
    topicRefusals: { counts: [], reports: [] },
    usage: [
      { resource: 'databaseStorage', used: 1, limit: 100 },
      { resource: 'queueMemory', used: 5, limit: null },
      { resource: 'memory', used: 99, limit: 100 }
    ],
    ...part
  })

  it('raises a free tier near its limit, jobs piling up and a group with no runner, and ends what is well', async () => {
    const queue = new InMemoryJobQueue()
    const notifier = new RecordingNotifier()
    let read = reading({
      usage: [
        { resource: 'databaseStorage', used: 80, limit: 100 },
        { resource: 'queueMemory', used: 1, limit: 0 }
      ],
      queues: [{ name: 'library', waiting: 0, active: 0, delayed: 0, failed: 10, runners: 1 }],
      services: [{ service: 'runner', group: 'default', up: false }]
    })
    const watch = new AdminWatch(
      { read: () => Promise.resolve(read) },
      notifier,
      queue,
      {
        userCapReached: () => Promise.resolve(false),
        emailRates: () => Promise.resolve({ sent: 0, bounced: 0, complained: 0 })
      },
      { now: () => new Date() }
    )
    await new AdminWatchConsumer(queue, watch).onApplicationBootstrap()
    await watch.schedule()

    await watch.look()
    expect([...notifier.raised.keys()]).toEqual(['free-tier:databaseStorage', 'jobs-piling-up', 'runner-down:default'])
    expect(notifier.raised.get('free-tier:databaseStorage')?.params).toEqual({
      resource: 'database storage',
      percent: 80
    })

    read = reading({})
    await watch.look()
    // The cap of users is looked at first, and was not reached either time
    expect(notifier.ended).toEqual([
      'user-cap',
      'email-bounces',
      'user-cap',
      'email-bounces',
      'free-tier:databaseStorage',
      'jobs-piling-up',
      'runner-down:default'
    ])
    await expect(queue.scheduleIds(adminWatchQueue)).resolves.toEqual(['look'])

    // A look that the queue delivers
    await queue.send(adminWatchQueue, { task: 'look' }, { id: 'now' })
    await queue.runPending()
    expect(notifier.ended).toHaveLength(12)
  })

  it('leaves what was told of the queues as it is while their server does not answer', async () => {
    const notifier = new RecordingNotifier()
    const read = reading({ queues: [], usage: [] })

    await new AdminWatch(
      { read: () => Promise.resolve(read) },
      notifier,
      new InMemoryJobQueue(),
      {
        userCapReached: () => Promise.resolve(false),
        emailRates: () => Promise.resolve({ sent: 0, bounced: 0, complained: 0 })
      },
      { now: () => new Date() }
    ).look()

    expect([notifier.raised.size, notifier.ended]).toEqual([0, ['user-cap', 'email-bounces']])
  })

  it('tells the admins that the cap of users is reached, in blue', async () => {
    const notifier = new RecordingNotifier()
    const read = reading({ queues: [], usage: [] })

    await new AdminWatch(
      { read: () => Promise.resolve(read) },
      notifier,
      new InMemoryJobQueue(),
      {
        userCapReached: () => Promise.resolve(true),
        emailRates: () => Promise.resolve({ sent: 0, bounced: 0, complained: 0 })
      },
      { now: () => new Date() }
    ).look()

    const notice = notifier.raised.get('user-cap')
    expect(notice).toEqual({ kind: NOTIFICATION_KIND.UserCapReached })
    expect(alarmOf(notice ?? { kind: NOTIFICATION_KIND.UserCapReached })).toBe('🔵 👤 The cap of users is reached.')
  })

  it('tells the admins that emails bounce or draw complaints, once, and says when it ends', async () => {
    const notifier = new RecordingNotifier()
    const read = reading({ queues: [], usage: [] })
    let rates = { sent: 100, bounced: 6, complained: 0 }
    const watch = new AdminWatch(
      { read: () => Promise.resolve(read) },
      notifier,
      new InMemoryJobQueue(),
      { userCapReached: () => Promise.resolve(false), emailRates: () => Promise.resolve(rates) },
      { now: () => new Date() }
    )

    await watch.look()
    expect(notifier.raised.get('email-bounces')).toEqual({
      kind: NOTIFICATION_KIND.EmailBouncesRising,
      params: { percent: 6 }
    })
    rates = { sent: 1000, bounced: 3, complained: 2 }
    await watch.look()
    expect(notifier.raised.get('email-bounces')?.params).toEqual({ percent: 1 })
    rates = { sent: 1000, bounced: 3, complained: 0 }
    await watch.look()
    expect(notifier.ended).toContain('email-bounces')
    rates = { sent: 10, bounced: 10, complained: 0 }
    notifier.ended.length = 0
    await watch.look()
    expect(notifier.ended).toContain('email-bounces')
  })
})
