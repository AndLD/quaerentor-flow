import { jest } from '@jest/globals'
import { notifyQueue } from '@quaerentor/contracts'
import { type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { Sessions } from '../../src/accounts/index.js'
import { USER_ACCESS, type User } from '../../src/accounts/domain/user.js'
import type { Notifications } from '../../src/notifications/application/notifications.js'
import {
  allowRequest,
  isOwnOrigin,
  MAX_CONNECTIONS,
  NotificationsGateway
} from '../../src/notifications/interfaces/notifications.gateway.js'
import { NotifyConsumer } from '../../src/notifications/interfaces/notify.consumer.js'
import { createNotifications } from '../../src/notifications/notifications.module.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'

const ann = { id: '00000000-0000-4000-8000-0000000000a1', access: USER_ACCESS.Active, eraseAt: null } as User
const at = new Date('2026-12-20T10:00:00Z')
const answer = (minute: number): Parameters<NotificationsGateway['push']>[1] => ({
  id: '00000000-0000-4000-8000-000000000001',
  kind: NOTIFICATION_KIND.RunFailed,
  params: {},
  at: new Date(at.getTime() + minute * 60_000).toISOString(),
  readAt: null
})

interface FakeSocket {
  data: { userId?: string; secret?: string }
  handshake: { headers: Record<string, string>; auth: Record<string, unknown> }
  join: jest.Mock<(room: string) => Promise<void>>
  emit: jest.Mock
  disconnect: jest.Mock
}

const socketOf = (headers: Record<string, string> = {}, auth: Record<string, unknown> = {}): FakeSocket => ({
  data: {},
  handshake: { headers, auth },
  join: jest.fn(() => Promise.resolve()),
  emit: jest.fn(),
  disconnect: jest.fn()
})

/** The gateway over sessions that know the cookies `ann`, `waiting` and `deleting`, and a list of one new and one old notification. */
interface SetUp {
  gateway: NotificationsGateway
  admit: (socket: FakeSocket) => Promise<string>
  rooms: string[]
  logged: jest.Mock
  pages: { fail: boolean }
}

function setUp(sockets: FakeSocket[] = []): SetUp {
  const logged = jest.fn()
  const users: Record<string, User> = {
    ann,
    waiting: { ...ann, access: USER_ACCESS.Waiting },
    deleting: { ...ann, eraseAt: at }
  }
  const sessions = {
    userOf: (secret: string | undefined) =>
      secret === 'broken' ? Promise.reject(new Error('the pool is away')) : Promise.resolve(users[secret ?? ''] ?? null)
  } as unknown as Sessions
  const item = (minute: number): object => ({
    ...answer(minute),
    userId: ann.id,
    key: 'k',
    at: new Date(answer(minute).at)
  })
  const pages = { fail: false }
  const notifications = {
    page: () =>
      pages.fail
        ? Promise.reject(new Error('the store is away'))
        : Promise.resolve({ items: [item(5), item(-5)], unread: 2, next: null })
  } as unknown as Notifications
  const gateway = new NotificationsGateway(sessions, notifications, {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: logged
  })
  const rooms: string[] = []
  let guard: ((socket: unknown, next: (error?: Error) => void) => void) | undefined
  const server = {
    use: (middleware: typeof guard) => {
      guard = middleware
    },
    in: (room: string) => {
      rooms.push(room)
      return { fetchSockets: () => Promise.resolve(sockets) }
    }
  }
  Object.assign(gateway, { server })
  gateway.afterInit(server as never)
  const admit = (socket: FakeSocket): Promise<string> =>
    new Promise((resolve) => {
      guard?.(socket, (error) => {
        resolve(error?.message ?? 'admitted')
      })
    })
  return { gateway, admit, rooms, logged, pages }
}

const cookie = (secret: string): Record<string, string> => ({ cookie: `session=${secret}`, host: 'site.example' })

describe('the gateway of the notifications', () => {
  it('admits a page of the site with a session of an account that may read its list, and no other', async () => {
    const { admit } = setUp()
    const socket = socketOf(cookie('ann'))

    await expect(admit(socket)).resolves.toBe('admitted')
    expect(socket.data).toEqual({ userId: ann.id, secret: 'ann' })
    for (const headers of [{}, cookie('nobody'), cookie('waiting'), cookie('deleting'), cookie('broken')]) {
      await expect(admit(socketOf(headers))).resolves.toBe('unauthorized')
    }
    expect(isOwnOrigin({ origin: 'https://site.example', host: 'api:3001', 'x-forwarded-host': 'site.example' })).toBe(
      true
    )
  })

  it('opens a transport only for the site’s own page with a session’s cookie', () => {
    const allowed = (headers: Record<string, string>): boolean | undefined => {
      let answer: boolean | undefined
      allowRequest({ headers }, (_error, ok) => {
        answer = ok
      })
      return answer
    }

    expect(allowed(cookie('ann'))).toBe(true)
    expect(allowed({ ...cookie('ann'), origin: 'https://site.example' })).toBe(true)
    expect(allowed({ ...cookie('ann'), origin: 'https://elsewhere.example' })).toBe(false)
    expect(allowed({ ...cookie('ann'), origin: 'null' })).toBe(false)
    expect(allowed({ host: 'site.example' })).toBe(false)
  })

  it('refuses a user’s connection past the most, and fails nothing that the store cannot tell', async () => {
    const full = setUp(Array.from({ length: MAX_CONNECTIONS }, () => socketOf()))
    await expect(full.admit(socketOf(cookie('ann')))).resolves.toBe('unauthorized')

    const { gateway, admit, logged, pages } = setUp(undefined)
    pages.fail = true
    const socket = socketOf({}, { since: at.toISOString() })
    socket.data = { userId: ann.id }
    await gateway.handleConnection(socket as never)
    expect([socket.emit.mock.calls, logged.mock.calls.length]).toEqual([[], 1])

    Object.assign(gateway, { server: { in: () => ({ fetchSockets: () => Promise.reject(new Error('away')) }) } })
    gateway.afterInit({
      use: (guard: (of: unknown, next: (error?: Error) => void) => void) => {
        guard(socketOf(cookie('ann')), () => undefined)
      },
      in: () => ({ fetchSockets: () => Promise.reject(new Error('away')) })
    } as never)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(logged).toHaveBeenCalledTimes(2)
    await expect(admit(socketOf(cookie('ann')))).resolves.toBe('admitted')
  })

  it('joins the room of its user, and tells what was missed since the time the page names', async () => {
    const { gateway } = setUp()
    const socket = socketOf({}, { since: at.toISOString() })
    const fresh = socketOf({}, { since: 'yesterday' })
    socket.data = { userId: ann.id }
    fresh.data = { userId: ann.id }

    await gateway.handleConnection(socket as never)
    await gateway.handleConnection(fresh as never)

    expect(socket.join).toHaveBeenCalledWith(`user:${ann.id}`)
    expect(socket.emit.mock.calls).toEqual([['notifications.missed', [answer(5)]]])
    expect(fresh.emit).not.toHaveBeenCalled()
  })

  it('sends a push to the pages of its user whose session still holds, and closes the others', async () => {
    const open = socketOf()
    const ended = socketOf()
    open.data = { secret: 'ann' }
    ended.data = { secret: 'gone' }
    const { gateway, rooms } = setUp([open, ended])
    const queue = new InMemoryJobQueue()
    await new NotifyConsumer(queue, gateway).onApplicationBootstrap()

    await queue.send(notifyQueue, { userId: ann.id, notification: answer(1) }, { id: 'one' })
    await queue.runPending()

    expect(rooms).toEqual([`user:${ann.id}`])
    expect(open.emit.mock.calls).toEqual([['notification', answer(1)]])
    expect(ended.emit).not.toHaveBeenCalled()
    expect(ended.disconnect).toHaveBeenCalledWith(true)
  })
})

describe('the push of a notification that was kept', () => {
  const stored = {
    notification: {
      createManyAndReturn: ({ data }: { data: object[] }) => Promise.resolve(data)
    }
  }

  it('goes to the queue of the pushes, and a queue that is away fails nothing', async () => {
    const queue = new InMemoryJobQueue()
    const warned = jest.fn()
    const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: warned, error: jest.fn() }
    const notifications = createNotifications(stored as never, { now: () => at }, log, queue)
    const pushed: unknown[] = []
    await queue.consume(notifyQueue, ({ payload }) => {
      pushed.push(payload)
      return Promise.resolve()
    })

    await notifications.tell(ann.id, { kind: NOTIFICATION_KIND.PasswordChanged })
    await queue.runPending()
    queue.send = () => Promise.reject(new Error('the queue is away'))
    await expect(notifications.tell(ann.id, { kind: NOTIFICATION_KIND.PasswordChanged })).resolves.toBeUndefined()

    expect(pushed).toMatchObject([{ userId: ann.id, notification: { kind: 'security.password_changed' } }])
    // The push and the email are handed to the queue apart: neither is lost to the other's failure
    expect(warned).toHaveBeenCalledTimes(2)
  })
})
