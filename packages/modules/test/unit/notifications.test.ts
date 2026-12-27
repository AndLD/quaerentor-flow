import { NotFoundException } from '@nestjs/common'
import { jest } from '@jest/globals'
import { alarmQueue, type ChooseNotification, PERMISSION, type Permission } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import type { User } from '../../src/accounts/index.js'
import { NOTIFICATION_PAGE_SIZE, Notifications } from '../../src/notifications/application/notifications.js'
import { permissionFor } from '../../src/notifications/application/audience.js'
import { NotificationsController } from '../../src/notifications/interfaces/notifications.controller.js'
import { createNotifications } from '../../src/notifications/notifications.module.js'
import { NotificationChoices } from '../../src/notifications/application/notification-choices.js'
import {
  everyoneWants,
  MemoryChoices,
  MemoryMail,
  MemoryNotifications,
  noMail
} from '../support/notifications/memory-notifications.js'

const ann = { id: '00000000-0000-4000-8000-0000000000a1' } as User
const bob = { id: '00000000-0000-4000-8000-0000000000b1' } as User

interface SetUp {
  notifications: Notifications
  controller: NotificationsController
  repository: MemoryNotifications
  choiceRepository: MemoryChoices
  mail: MemoryMail
  chatted: { userId: string; kind: string; key: string }[]
  choices: NotificationChoices
  adminsOf: jest.Mock<(permission: Permission) => Promise<string[]>>
  asked: Permission[]
  log: Logger
  logged: jest.Mock
}

function setUp(admin = false): SetUp {
  let minute = 0
  let made = 0
  const repository = new MemoryNotifications()
  const choiceRepository = new MemoryChoices()
  const mail = new MemoryMail()
  const chatted: { userId: string; kind: string; key: string }[] = []
  const choices = new NotificationChoices(choiceRepository, () => Promise.resolve(admin), false)
  const asked: Permission[] = []
  const logged = jest.fn()
  const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: logged }
  const adminsOf = jest.fn((permission: Permission): Promise<string[]> => {
    asked.push(permission)
    return Promise.resolve([ann.id, bob.id])
  })
  const notifications = new Notifications(
    repository,
    adminsOf,
    choices.whoWants,
    () => Promise.resolve(),
    () => Promise.resolve(),
    mail.out,
    (userId, notice) => {
      chatted.push({ userId, kind: notice.kind, key: notice.key })
      return Promise.resolve()
    },
    { now: () => new Date(Date.UTC(2026, 11, 19, 10, minute++)) },
    () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
    log
  )
  return {
    notifications,
    controller: new NotificationsController(notifications, choices),
    repository,
    choiceRepository,
    mail,
    chatted,
    choices,
    adminsOf,
    asked,
    log,
    logged
  }
}

describe('the notifications', () => {
  it('keeps what a user is told, and tells the same event once', async () => {
    const { notifications, controller } = setUp()
    const failed = { kind: NOTIFICATION_KIND.RunFailed, params: { botName: 'News' }, key: 'run.failed:r1' }

    await notifications.tell(ann.id, failed)
    await notifications.tell(ann.id, failed)
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.PasswordChanged })

    const list = await controller.search(ann, {})
    expect(list).toMatchObject({ unread: 2, next: null })
    expect(list.items.map(({ kind, params, readAt }) => [kind, params, readAt])).toEqual([
      ['security.password_changed', {}, null],
      ['run.failed', { botName: 'News' }, null]
    ])
    await expect(controller.search(bob, {})).resolves.toEqual({ items: [], unread: 0, next: null })
  })

  it('hands a notice that is told in the private chat to the one that sends it, and no other kind', async () => {
    const { notifications, chatted } = setUp()
    const waits = {
      kind: NOTIFICATION_KIND.PostAwaitsReview,
      params: { botId: 'b', runId: 'r' },
      key: 'post.awaits_review:r'
    }

    await notifications.tell(ann.id, waits)
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.RunFailed, key: 'run.failed:r1' })

    expect(chatted).toEqual([{ userId: ann.id, kind: 'post.awaits_review', key: 'post.awaits_review:r' }])
  })

  it('does not fail the work that raised an event when the notice of the private chat cannot be handed on', async () => {
    const { repository, log } = setUp()
    const failing = new Notifications(
      repository,
      () => Promise.resolve([]),
      everyoneWants,
      () => Promise.resolve(),
      () => Promise.resolve(),
      noMail,
      () => Promise.reject(new Error('the queue is away')),
      { now: () => new Date() },
      () => 'id',
      log
    )

    await expect(failing.tell(ann.id, { kind: NOTIFICATION_KIND.PostAwaitsReview })).resolves.toBeUndefined()
    expect(repository.kept).toHaveLength(1)
  })

  it('gives a page at a time, the newest first', async () => {
    const { notifications, controller } = setUp()
    for (let at = 0; at <= NOTIFICATION_PAGE_SIZE; at += 1) {
      await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.PostPublished, params: { number: at } })
    }

    const first = await controller.search(ann, {})
    const rest = await controller.search(ann, { after: first.next ?? undefined })

    expect(first.items).toHaveLength(NOTIFICATION_PAGE_SIZE)
    expect(rest.items.map(({ params }) => params)).toEqual([{ number: 0 }])
    expect(rest.next).toBeNull()
  })

  it('marks read what is the user’s own, and answers 404 else', async () => {
    const { notifications, controller, repository } = setUp()
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.RunFailed })
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.RunFailed })
    const id = repository.kept[0]?.id ?? ''

    await expect(controller.read(bob, id)).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.read(ann, 'not-an-id')).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.read(ann, id)).resolves.toEqual({ unread: 1 })
    await expect(controller.search(ann, {})).resolves.toMatchObject({ unread: 1 })
    await expect(controller.readAll(ann)).resolves.toEqual({ unread: 0 })
    expect(repository.kept.map(({ readAt }) => readAt !== null)).toEqual([true, true])
  })

  it('tells an event of the admins to those whose permission it needs', async () => {
    const { notifications, repository, asked } = setUp()

    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.WaitlistJoined, key: 'waitlist:1' })

    expect(asked).toEqual([PERMISSION.WaitlistApprove])
    expect(repository.kept.map(({ userId }) => userId)).toEqual([ann.id, bob.id])
    expect(permissionFor(NOTIFICATION_KIND.ServiceDown)).toBe(PERMISSION.DashboardView)
    // A changed bot of the places is for the admins who manage the bots library (I-208)
    expect(permissionFor(NOTIFICATION_KIND.PlacedBotChanged)).toBe(PERMISSION.BotsLibraryManage)
  })

  it('tells the admins in the bell that an alarm has ended, as those who were told of it, and only when it went on', async () => {
    const { notifications, repository, asked } = setUp()
    const down = { kind: NOTIFICATION_KIND.RunnerDown, params: { group: 'web' } }
    const tier = { kind: NOTIFICATION_KIND.FreeTierNearLimit, params: { resource: 'database storage', percent: 85 } }

    await notifications.end('runner-down:web', down)
    expect(repository.kept).toEqual([])

    await notifications.raise('runner-down:web', down)
    await notifications.raise('free-tier:x', tier)
    asked.length = 0
    await notifications.end('runner-down:web', down)
    await notifications.end('free-tier:x', tier)
    await notifications.end('free-tier:x', tier)

    expect(asked).toEqual([PERMISSION.RunnersManage, PERMISSION.DashboardView])
    const ended = repository.kept.filter(({ kind }) => kind === NOTIFICATION_KIND.AlarmEnded)
    // Each admin is told of each end once, and what the alarm counted is not carried over
    expect(ended.map(({ userId, params }) => [userId, params])).toEqual([
      [ann.id, { of: 'admin.runner_down', group: 'web' }],
      [bob.id, { of: 'admin.runner_down', group: 'web' }],
      [ann.id, { of: 'admin.free_tier_near_limit', resource: 'database storage' }],
      [bob.id, { of: 'admin.free_tier_near_limit', resource: 'database storage' }]
    ])
    expect(new Set(ended.map(({ key }) => key)).size).toBe(2)
  })

  it('does not say the end again in the chat when only the bell could not be told', async () => {
    const { notifications, repository, logged } = setUp()
    const down = { kind: NOTIFICATION_KIND.RunnerDown, params: { group: 'web' } }
    await notifications.raise('runner-down:web', down)
    jest.spyOn(repository, 'add').mockRejectedValueOnce(new Error('the store is down'))

    await notifications.end('runner-down:web', down)
    await notifications.end('runner-down:web', down)

    expect(logged).toHaveBeenCalledTimes(1)
    expect(repository.kept.filter(({ kind }) => kind === NOTIFICATION_KIND.AlarmEnded)).toEqual([])
    expect(repository.ongoing.has('runner-down:web')).toBe(false)
  })

  it('says nothing in the bell of the end of an alarm that has no words for it', async () => {
    const { notifications, repository } = setUp()
    const roles = { kind: NOTIFICATION_KIND.RolesChanged }

    await notifications.raise('roles', roles)
    const told = repository.kept.length
    await notifications.end('roles', roles)

    expect(repository.kept).toHaveLength(told)
  })

  it('logs a notification it cannot keep, and fails nothing', async () => {
    const { notifications, adminsOf, logged } = setUp()
    adminsOf.mockRejectedValueOnce(new Error('the store is away'))

    await expect(notifications.tellAdmins({ kind: NOTIFICATION_KIND.UserJoined })).resolves.toBeUndefined()

    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('does not hold the work that raised an event for a store that does not answer', async () => {
    const repository = new MemoryNotifications()
    repository.add = () => new Promise(() => undefined)
    const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
    const slow = new Notifications(
      repository,
      () => Promise.resolve([]),
      everyoneWants,
      () => Promise.resolve(),
      () => Promise.resolve(),
      noMail,
      () => Promise.resolve(),
      { now: () => new Date() },
      () => 'id',
      log,
      5
    )

    await expect(slow.tell(ann.id, { kind: NOTIFICATION_KIND.PasswordChanged })).resolves.toBeUndefined()
  })

  it('is made over the store, which it asks for the admins of a permission', async () => {
    const logged = jest.fn()
    const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: logged }
    const queue = new InMemoryJobQueue()
    const made = createNotifications({} as never, { now: () => new Date() }, log, queue)

    const posted: unknown[] = []
    await queue.consume(alarmQueue, ({ payload }) => Promise.resolve(void posted.push(payload)))

    // An alarm goes to the queue of the chat whatever becomes of the list
    await made.tellAdmins({ kind: NOTIFICATION_KIND.WaitlistJoined, key: 'waitlist:1' })
    await queue.runPending()
    expect(posted).toEqual([{ text: '🔵 👤 A person joined the waiting list.' }])
    logged.mockClear()

    // A store with nothing in it cannot be asked: that is logged, and fails nothing
    await made.tellAdmins({ kind: NOTIFICATION_KIND.UserJoined })

    expect(made).toBeInstanceOf(Notifications)
    expect(logged).toHaveBeenCalledTimes(1)
  })
})

describe('what goes on for a user', () => {
  const lost = { kind: NOTIFICATION_KIND.BotTokenLost, params: { botName: 'News' } }

  it('is told once until it is settled, each user apart', async () => {
    const { notifications, repository } = setUp()

    await notifications.tellOngoing(ann.id, 'bot-token:b:d', lost)
    await notifications.tellOngoing(ann.id, 'bot-token:b:d', lost)
    await notifications.tellOngoing(bob.id, 'bot-token:b:d', lost)
    expect(repository.kept.map(({ userId }) => userId)).toEqual([ann.id, bob.id])

    await notifications.settle(ann.id, 'bot-token:b:d')
    await notifications.tellOngoing(ann.id, 'bot-token:b:d', lost)
    expect(repository.kept).toHaveLength(3)
    expect([...repository.ongoing].sort()).toEqual([`user:${ann.id}:bot-token:b:d`, `user:${bob.id}:bot-token:b:d`])
  })

  it('is told the next time when it could not be kept, and a settling that fails breaks nothing', async () => {
    const { notifications, repository, logged } = setUp()
    jest.spyOn(repository, 'add').mockRejectedValueOnce(new Error('the store is down'))

    await notifications.tellOngoing(ann.id, 'runs-used-up', lost)
    expect(repository.ongoing.size).toBe(0)
    await notifications.tellOngoing(ann.id, 'runs-used-up', lost)
    expect(repository.kept).toHaveLength(1)

    jest.spyOn(repository, 'endAlarm').mockRejectedValueOnce(new Error('the store is down'))
    await expect(notifications.settle(ann.id, 'runs-used-up')).resolves.toBeUndefined()
    expect(logged).toHaveBeenCalledTimes(2)
  })

  it('leaves the list after 90 days, read or not', async () => {
    const { notifications, repository } = setUp()
    const at = (day: number): Date => new Date(Date.UTC(2026, 11, 19, 10) - day * 86_400_000)
    const kept = { userId: ann.id, kind: NOTIFICATION_KIND.RunFailed, params: {}, readAt: null }
    await repository.add([
      { ...kept, id: 'old', key: 'old', at: at(91) },
      { ...kept, id: 'read', key: 'read', at: at(91), readAt: at(90) },
      { ...kept, id: 'new', key: 'new', at: at(89) }
    ])

    await expect(notifications.deleteOld()).resolves.toBe(2)

    expect(repository.kept.map(({ id }) => id)).toEqual(['new'])
  })
})

describe('what a person chose to be told', () => {
  const run = { kind: NOTIFICATION_KIND.RunFailed, key: 'run.failed:r1' }
  const choose = (channel: 'app' | 'email', kind: string, enabled: boolean): ChooseNotification =>
    ({ scope: 'event', kind, channel, enabled }) as never
  const chooseGroup = (channel: 'app' | 'email', group: string, enabled: boolean): ChooseNotification =>
    ({ scope: 'group', group, channel, enabled }) as never

  it('is the default until a choice is made: everything on the website, and the email but for a post published and the answers to a request (I-115)', async () => {
    const { controller } = setUp()

    const { groups } = await controller.settings(ann)

    expect(groups.map(({ group }) => group)).toEqual([
      'bots_and_runs',
      'keys_and_sources',
      'account',
      'security',
      'shared_bots',
      'service'
    ])
    const events = groups.flatMap((each) => each.events)
    expect(events.every(({ app }) => app)).toBe(true)
    expect(events.filter(({ email }) => !email).map(({ kind }) => kind)).toEqual([
      'post.published',
      'post.resent',
      'post.taken_down',
      'run.cleared'
    ])
    expect(groups.find(({ group }) => group === 'security')).toMatchObject({ locked: true, app: false })
    expect(groups.find(({ group }) => group === 'bots_and_runs')).toMatchObject({
      locked: false,
      app: true,
      email: true
    })
  })

  it("shows the admins' events to an admin alone", async () => {
    const { controller } = setUp(true)

    const { groups } = await controller.settings(ann)

    const admins = groups.find(({ group }) => group === 'admin')
    expect(admins?.events.map(({ kind }) => kind)).toContain('admin.service_down')
    expect(admins?.events.find(({ kind }) => kind === 'admin.service_down')).toMatchObject({
      locked: true,
      app: true,
      email: true
    })
    expect(admins?.events.find(({ kind }) => kind === 'admin.user_joined')).toMatchObject({
      locked: false,
      app: true,
      email: false
    })
  })

  it('keeps a notification of a switched-off event out of the list, and keeps the others', async () => {
    const { notifications, controller } = setUp()
    await controller.choose(ann, choose('app', 'run.failed', false))

    await notifications.tell(ann.id, run)
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.BotPaused })
    await notifications.tell(bob.id, { ...run, key: 'run.failed:r2' })

    expect((await controller.search(ann, {})).items.map(({ kind }) => kind)).toEqual(['bot.paused'])
    expect((await controller.search(bob, {})).items.map(({ kind }) => kind)).toEqual(['run.failed'])
  })

  it('keeps a switched-off group out of the list, but for the events that cannot be switched off', async () => {
    const { notifications, controller } = setUp()
    await controller.choose(ann, chooseGroup('app', 'account', false))

    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.LimitsChanged })
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.AccountBlocked })
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.TermsChanged })

    expect((await controller.search(ann, {})).items.map(({ kind }) => kind).sort()).toEqual([
      'account.blocked',
      'account.terms_changed'
    ])
    const account = (await controller.settings(ann)).groups.find(({ group }) => group === 'account')
    expect(account).toMatchObject({ app: false, email: true })
  })

  it('lets an event be switched on in a group that is off, and a group clear its events again', async () => {
    const { notifications, controller } = setUp()
    await controller.choose(ann, chooseGroup('app', 'bots_and_runs', false))
    await controller.choose(ann, choose('app', 'run.failed', true))

    await notifications.tell(ann.id, run)
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.BotPaused })
    expect((await controller.search(ann, {})).items.map(({ kind }) => kind)).toEqual(['run.failed'])

    await controller.choose(ann, chooseGroup('app', 'bots_and_runs', false))
    await notifications.tell(ann.id, { ...run, key: 'run.failed:r2' })
    expect((await controller.search(ann, {})).items).toHaveLength(1)
  })

  it('puts the notices of a bot recommended and of a bot chosen for the landing page in the group of the bots, and lets the person switch each off (I-200)', async () => {
    const { notifications, controller } = setUp()
    const promoted = { kind: NOTIFICATION_KIND.BotLibraryPromoted, params: { botName: 'News', botId: 'b1' } }
    const landing = { kind: NOTIFICATION_KIND.BotLibraryOnLanding, params: { botName: 'News', botId: 'b1' } }
    const bots = (await controller.settings(ann)).groups.find(({ group }) => group === 'bots_and_runs')
    expect(bots?.events.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(['bot.library_promoted', 'bot.library_on_landing'])
    )
    expect(bots?.events.filter(({ kind }) => kind.startsWith('bot.library_')).every(({ locked }) => !locked)).toBe(true)

    await controller.choose(ann, choose('app', 'bot.library_promoted', false))
    await notifications.tell(ann.id, promoted)
    await notifications.tell(ann.id, landing)
    expect((await controller.search(ann, {})).items.map(({ kind }) => kind)).toEqual(['bot.library_on_landing'])

    await controller.choose(ann, chooseGroup('app', 'bots_and_runs', false))
    await notifications.tell(ann.id, { ...landing, key: 'again' })
    expect((await controller.search(ann, {})).items).toHaveLength(1)
    // Another person who chose nothing is told of both
    await notifications.tell(bob.id, promoted)
    expect((await controller.search(bob, {})).items.map(({ kind }) => kind)).toEqual(['bot.library_promoted'])
  })

  it('chooses the website and the email apart', async () => {
    const { controller, choices } = setUp()

    const after = await controller.choose(ann, choose('email', 'run.failed', false))

    const failed = after.groups.flatMap(({ events }) => events).find(({ kind }) => kind === 'run.failed')
    expect(failed).toMatchObject({ app: true, email: false })
    await expect(choices.whoWants([ann.id, bob.id], 'run.failed', 'email')).resolves.toEqual([bob.id])
    await expect(choices.whoWants([ann.id, bob.id], 'run.failed', 'app')).resolves.toEqual([ann.id, bob.id])
  })

  it('refuses to switch off what cannot be switched off, and those events alone as a group', async () => {
    const { controller, choiceRepository } = setUp()

    for (const refused of [
      choose('app', 'security.new_device', false),
      choose('email', 'account.blocked', false),
      choose('app', 'service.maintenance_started', false),
      chooseGroup('app', 'security', false)
    ])
      await expect(controller.choose(ann, refused)).rejects.toMatchObject({
        response: { code: 'notification_locked' },
        status: 422
      })
    expect(choiceRepository.kept).toEqual([])
  })

  it("lets a person switch off the admins' notice, by its event or by its group, and keeps the planned maintenance on", async () => {
    const { controller, choices } = setUp()

    await controller.choose(ann, choose('email', 'service.notice', false))
    await controller.choose(bob, chooseGroup('app', 'service', false))

    await expect(choices.whoWants([ann.id, bob.id], 'service.notice', 'email')).resolves.toEqual([bob.id])
    await expect(choices.whoWants([ann.id, bob.id], 'service.notice', 'app')).resolves.toEqual([ann.id])
    await expect(choices.whoWants([ann.id, bob.id], 'service.maintenance_started', 'app')).resolves.toEqual([
      ann.id,
      bob.id
    ])
  })

  it("refuses the admins' events to a person who is not an admin", async () => {
    const { controller, choiceRepository } = setUp(false)

    await expect(controller.choose(ann, choose('app', 'admin.user_joined', false))).rejects.toBeInstanceOf(
      NotFoundException
    )
    await expect(controller.choose(ann, chooseGroup('app', 'admin', false))).rejects.toBeInstanceOf(NotFoundException)
    expect(choiceRepository.kept).toEqual([])
  })

  it('does not let a person change the choices of another', async () => {
    const { controller } = setUp()
    await controller.choose(ann, choose('app', 'run.failed', false))

    const theirs = (await controller.settings(bob)).groups
      .flatMap(({ events }) => events)
      .find(({ kind }) => kind === 'run.failed')
    expect(theirs).toMatchObject({ app: true })
  })

  it('tells the admins who did not switch an event off, and not the one who did', async () => {
    const { notifications, choiceRepository, repository } = setUp(true)
    await choiceRepository.chooseEvent(bob.id, 'app', 'admin.user_joined', false)

    await notifications.tellAdmins({ kind: NOTIFICATION_KIND.UserJoined })

    expect(repository.kept.map(({ userId }) => userId)).toEqual([ann.id])
  })

  it('hands the email of an event on for everyone it was told to, also to the one who switched the website off, and once for an event', async () => {
    const { notifications, controller, mail } = setUp()
    await controller.choose(ann, choose('app', 'run.failed', false))

    await notifications.tell(ann.id, run)
    await notifications.tell(ann.id, run)
    await notifications.tell(bob.id, { ...run, key: 'run.failed:r2' })
    await notifications.tell(bob.id, { kind: NOTIFICATION_KIND.PasswordChanged })

    expect((await controller.search(ann, {})).items).toEqual([])
    expect(mail.sent.map(({ userId, kind }) => `${userId === ann.id ? 'ann' : 'bob'} ${kind}`)).toEqual([
      'ann run.failed',
      'ann run.failed',
      'bob run.failed',
      'bob security.password_changed'
    ])
    expect(mail.sent[3]?.key).toMatch(/^0000/)
  })

  it('keeps the invitation to a bot on the website alone: its email goes by its own path, with a link that no notification may hold (task 22.3)', async () => {
    const { notifications, repository, mail } = setUp()

    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.BotInvitation, params: { botName: 'News' } })
    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.BotInvitationAnswered, params: { botName: 'News' } })

    expect(repository.kept.map(({ kind }) => kind)).toEqual(['shared.invitation', 'shared.invitation_answered'])
    expect(mail.sent.map(({ kind }) => kind)).toEqual(['shared.invitation_answered'])
  })

  it('does not fail the work that raised an event when the email cannot be handed on', async () => {
    const { notifications, repository, log } = setUp()
    const failing = new Notifications(
      repository,
      () => Promise.resolve([]),
      everyoneWants,
      () => Promise.resolve(),
      () => Promise.resolve(),
      () => Promise.reject(new Error('the queue is away')),
      () => Promise.resolve(),
      { now: () => new Date() },
      () => 'id',
      log
    )

    await expect(failing.tell(ann.id, run)).resolves.toBeUndefined()
    expect(repository.kept).toHaveLength(1)
    expect(notifications).toBeDefined()
  })
})
