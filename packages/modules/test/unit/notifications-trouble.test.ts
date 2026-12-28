import { jest } from '@jest/globals'
import { type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { StoredNotification } from '../../src/notifications/application/notification-repository.js'
import { Notifications } from '../../src/notifications/application/notifications.js'
import { everyoneWants, MemoryMail, MemoryNotifications } from '../support/notifications/memory-notifications.js'

// What goes wrong with a bot is told to its owner, and to the editors of the bot who switched it on (task 22.5): the same events, none of the owner's keys.

const OWNER = '00000000-0000-4000-8000-0000000000a1'
const EDITOR = '00000000-0000-4000-8000-0000000000e1'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const OTHER_BOT = '00000000-0000-4000-8000-0000000000b2'

function setUp(listeners: Readonly<Record<string, readonly string[]>>): {
  notifications: Notifications
  repository: MemoryNotifications
  mail: MemoryMail
} {
  const repository = new MemoryNotifications()
  const mail = new MemoryMail()
  let made = 0
  const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  const notifications = new Notifications(
    repository,
    () => Promise.resolve([]),
    everyoneWants,
    () => Promise.resolve(),
    () => Promise.resolve(),
    mail.out,
    () => Promise.resolve(),
    { now: () => new Date('2026-12-27T10:00:00Z') },
    () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
    log,
    undefined,
    (botId) => Promise.resolve(listeners[botId] ?? [])
  )
  return { notifications, repository, mail }
}

describe('what goes wrong with a bot, told to an editor who asked for it', () => {
  it('reaches the owner whole and the editor with no reason in it, by the editor’s own choices of channels', async () => {
    const { notifications, repository, mail } = setUp({ [BOT]: [EDITOR, OWNER] })

    await notifications.tell(OWNER, {
      kind: NOTIFICATION_KIND.RunFailed,
      params: { botId: BOT, botName: 'News', reason: 'the key sk-123 was refused' },
      key: 'run.failed:r1'
    })

    const of = (userId: string): StoredNotification[] =>
      repository.kept.filter((notification) => notification.userId === userId)
    expect(of(OWNER)).toMatchObject([{ kind: 'run.failed', params: { reason: 'the key sk-123 was refused' } }])
    expect(of(EDITOR)).toHaveLength(1)
    expect(of(EDITOR)[0]?.params).toEqual({ botId: BOT, botName: 'News' })
    expect(JSON.stringify(repository.kept.filter(({ userId }) => userId === EDITOR))).not.toContain('sk-123')
    // The owner is never told twice, though the list names them; the email follows each person's settings
    expect(mail.sent.map(({ userId }) => userId).sort()).toEqual([EDITOR, OWNER].sort())
  })

  it('is the same for the events that pass through the ongoing way, and once for each of them', async () => {
    const { notifications, repository } = setUp({ [BOT]: [EDITOR] })
    const stopped = { kind: NOTIFICATION_KIND.SourceStopped, params: { botId: BOT, source: 'feed' } }

    await notifications.tellOngoing(OWNER, 'source:a', stopped)
    await notifications.tellOngoing(OWNER, 'source:a', stopped)

    expect(repository.kept.map(({ userId }) => userId).sort()).toEqual([EDITOR, OWNER].sort())
  })

  it('tells an editor nothing of what is the owner’s: keys, tokens, quotas, the private chat, a bot of another', async () => {
    const { notifications, repository } = setUp({ [BOT]: [EDITOR] })
    for (const kind of [
      NOTIFICATION_KIND.BotTokenLost,
      NOTIFICATION_KIND.ApiKeyFailing,
      NOTIFICATION_KIND.RunsUsedUp,
      NOTIFICATION_KIND.BotPausedNoChat,
      NOTIFICATION_KIND.PostPublished
    ]) {
      await notifications.tell(OWNER, { kind, params: { botId: BOT }, key: `${kind}:1` })
    }
    await notifications.tell(OWNER, {
      kind: NOTIFICATION_KIND.RunFailed,
      params: { botId: OTHER_BOT },
      key: 'run.failed:x'
    })
    await notifications.tell(OWNER, { kind: NOTIFICATION_KIND.RunFailed, params: {}, key: 'run.failed:y' })

    expect(repository.kept.filter(({ userId }) => userId === EDITOR)).toEqual([])
    expect(repository.kept.filter(({ userId }) => userId === OWNER)).toHaveLength(7)
  })

  it('keeps the owner’s notice when the list of editors cannot be read', async () => {
    const repository = new MemoryNotifications()
    const logged = jest.fn()
    const log: Logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: logged }
    const notifications = new Notifications(
      repository,
      () => Promise.resolve([]),
      everyoneWants,
      () => Promise.resolve(),
      () => Promise.resolve(),
      () => Promise.resolve(),
      () => Promise.resolve(),
      { now: () => new Date('2026-12-27T10:00:00Z') },
      () => '00000000-0000-4000-8000-000000000001',
      log,
      undefined,
      () => Promise.reject(new Error('down'))
    )

    await notifications.tell(OWNER, { kind: NOTIFICATION_KIND.RunFailed, params: { botId: BOT }, key: 'run.failed:r2' })

    expect(repository.kept.map(({ userId }) => userId)).toEqual([OWNER])
    expect(logged).toHaveBeenCalled()
  })
})
