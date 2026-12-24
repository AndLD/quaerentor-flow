import { readFile } from 'node:fs/promises'
import { SETUP_STEP, type SetupStep } from '@quaerentor/contracts'
import { NOTIFICATION_CHANNEL, NOTIFICATION_KIND, type NotificationChannel } from '@quaerentor/kernel'
import { PrismaDataExportReader } from '../../src/account-data/infrastructure/prisma-data-export-reader.js'
import { PrismaBotRepository } from '../../src/bots/infrastructure/prisma-bot-repository.js'
import { createDatabase, migrateDatabase, type Database } from '../../src/database/index.js'
import { createNotificationChoices } from '../../src/notifications/index.js'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import type { BotApi } from '../../src/service-bot/application/bot-api.js'
import { RemindSetup } from '../../src/service-bot/application/remind-setup.js'
import { PrismaChatRepository } from '../../src/service-bot/infrastructure/prisma-chat-repository.js'
import { PrismaReminderRepository } from '../../src/service-bot/infrastructure/prisma-reminder-repository.js'
import { PrismaTestModeRepository } from '../../src/test-mode/infrastructure/prisma-test-mode-repository.js'
import { createUser } from '../support/accounts/create-user.js'
import { ownerConfiguration } from '../support/owner-configuration.js'
import { createTestDatabase } from './support/test-database.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const ANN_CHAT = '111'
const BOB_CHAT = '222'
const SITE = 'https://flow.example'
/** 10:00 in Kyiv, in winter. */
const stopped = new Date('2026-12-21T08:00:00Z')
const HOUR = 3_600_000
const S = SETUP_STEP

describe('the reminders of a setup that stopped half way', () => {
  let database: Database
  let drop: () => Promise<void>
  let marks: PrismaTestModeRepository
  let chats: PrismaChatRepository
  let remind: RemindSetup
  let now: Date
  let failure: Error | null
  const sent: { chatId: string; text: string }[] = []
  const warned: string[] = []

  const api: BotApi = {
    updates: () => Promise.resolve([]),
    send: (chatId, text) => {
      if (failure !== null) return Promise.reject(failure)
      sent.push({ chatId, text })
      return Promise.resolve()
    }
  }

  beforeAll(async () => {
    const test = await createTestDatabase('setup_reminders')
    drop = test.drop
    await migrateDatabase(test.url)
    database = createDatabase(test.url)
    marks = new PrismaTestModeRepository(database)
    chats = new PrismaChatRepository(database)
    const choices = createNotificationChoices(database, { now: () => now })
    remind = new RemindSetup(
      new PrismaReminderRepository(database),
      chats,
      api,
      (userIds) => choices.whoWants(userIds, NOTIFICATION_KIND.SetupReminder, NOTIFICATION_CHANNEL.Telegram),
      new InMemoryJobQueue(),
      { now: () => now },
      SITE,
      { debug: () => undefined, info: () => undefined, warn: (_, m) => warned.push(m), error: () => undefined }
    )
  })

  beforeEach(async () => {
    now = stopped
    failure = null
    sent.length = 0
    warned.length = 0
    await database.run.deleteMany()
    await database.bot.deleteMany()
    await database.user.deleteMany()
    await createUser(database, ANN, stopped)
    await chats.join({ userId: ANN, chatId: ANN_CHAT, name: '@ann', joinedAt: stopped })
  })

  afterAll(async () => {
    await database.$disconnect()
    await drop()
  })

  const reach = async (userId: string, at: Date, ...steps: SetupStep[]): Promise<void> => {
    for (const step of steps) await marks.markSetup(userId, step, at)
  }

  const after = (hours: number): void => {
    now = new Date(stopped.getTime() + hours * HOUR)
  }

  it('reminds once for the first setup, a day after the last step, with the very page and the way to stop', async () => {
    await reach(ANN, stopped, S.Opened, S.SentenceWritten)

    after(23)
    await remind.look()
    expect(sent).toEqual([])

    after(25)
    await remind.look()
    await remind.look()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ chatId: ANN_CHAT })
    expect(sent[0]?.text).toContain(`${SITE}/uk/app/welcome`)
    expect(sent[0]?.text).toContain('/stop')
    expect(sent[0]?.text).toContain(`${SITE}/uk/app/settings/notifications`)

    after(48)
    await remind.look()
    expect(sent).toHaveLength(1)
  })

  it('does not ask a user whose bots work on the service’s keys for a key of their own (13.21)', async () => {
    await reach(ANN, stopped, S.Opened, S.PostSeen, S.RealWorkChosen, S.GuideTelegramBot)
    await database.serviceKeyUser.create({ data: { userId: ANN, enabledAt: stopped } })

    after(25)
    await remind.look()

    expect(sent).toHaveLength(1)
    // The step of the key is done for them: the reminder leads to the next one
    expect(sent[0]?.text).toContain('step=channel&goal=channel')
    expect(sent[0]?.text).not.toContain('step=key')
  })

  it('reminds once more for the second guide, and says its very step, and never sends the same stop twice', async () => {
    await reach(ANN, stopped, S.Opened)
    after(25)
    await remind.look()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.text).toContain(`${SITE}/uk/app/welcome\n`)

    // The user goes on, sees the post and the guide, and stops again on its third step
    const later = new Date(now.getTime() + HOUR)
    await reach(ANN, later, S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideTelegramBot)
    now = new Date(later.getTime() + 25 * HOUR)
    await remind.look()
    await remind.look()
    expect(sent).toHaveLength(2)
    expect(sent[1]?.text).toContain('/uk/app/welcome?step=channel&goal=channel')

    // Both stops are told; a third look, with the user still stopped, tells nothing
    now = new Date(later.getTime() + 30 * HOUR)
    await remind.look()
    expect(sent).toHaveLength(2)
  })

  it('leads a user who saw the post and chose nothing to the choice, once', async () => {
    await reach(ANN, stopped, S.Opened, S.TestStarted, S.PostSeen)
    after(25)
    await remind.look()
    await remind.look()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.text).toContain('Змініть бота')
  })

  it('writes in the language of the user, and tells no stop that is older than three days', async () => {
    await database.user.update({ where: { id: ANN }, data: { language: 'en' } })
    await reach(ANN, stopped, S.Opened)
    after(71)
    await remind.look()
    expect(sent[0]?.text).toContain(`${SITE}/en/app/welcome`)

    sent.length = 0
    await database.setupReminder.deleteMany()
    after(73)
    await remind.look()
    expect(sent).toEqual([])
  })

  it('tells nothing of a step that is done: the bot is switched on, a post went out for real, or the test mode is closed', async () => {
    await reach(ANN, stopped, S.Opened, S.PostSeen, S.RealWorkChosen, S.GuideKey, S.GuideDigest, S.GuideSwitchedOn)
    after(25)
    await remind.look()
    expect(sent).toEqual([])

    // A bot that posted on its schedule is past the setup, whatever the marks of the guide say
    await database.setupMark.deleteMany({ where: { step: S.GuideSwitchedOn } })
    await new PrismaBotRepository(database).create(
      {
        id: BOT,
        userId: ANN,
        name: 'News',
        state: 'active',
        runnerGroup: 'default',
        version: 1,
        configuration: { ...ownerConfiguration, destinations: [] },
        tokens: [],
        createdAt: stopped,
        updatedAt: stopped
      },
      10
    )
    await database.run.create({
      data: {
        id: '00000000-0000-4000-8000-0000000000c1',
        botId: BOT,
        userId: ANN,
        botVersion: 1,
        trigger: 'scheduled',
        state: 'published',
        stages: {},
        createdAt: stopped,
        updatedAt: stopped
      }
    })
    await remind.look()
    expect(sent).toEqual([])

    await database.run.deleteMany()
    await database.testClosure.create({ data: { userId: ANN, closedAt: stopped } })
    await remind.look()
    expect(sent).toEqual([])

    await database.testClosure.deleteMany()
    await remind.look()
    expect(sent).toHaveLength(1)
  })

  it('tells nothing to a user who sent /stop or never joined, a blocked account, or one who never began', async () => {
    await createUser(database, BOB, stopped)
    await reach(BOB, stopped, S.Opened)
    await reach(ANN, stopped, S.Opened)
    after(25)
    // Bob joined no chat, and Ann leaves hers
    await chats.leaveOfUser(ANN)
    await remind.look()
    expect(sent).toEqual([])

    await chats.join({ userId: ANN, chatId: ANN_CHAT, name: '@ann', joinedAt: stopped })
    await database.user.update({ where: { id: ANN }, data: { access: 'blocked' } })
    await remind.look()
    expect(sent).toEqual([])

    await database.user.update({ where: { id: ANN }, data: { access: 'active' } })
    await database.setupMark.deleteMany({ where: { userId: ANN } })
    await remind.look()
    expect(sent).toEqual([])
  })

  it('follows the Telegram setting of the notifications: off sends nothing, on again sends it, and the website’s says nothing', async () => {
    const choices = createNotificationChoices(database, { now: () => now })
    const reminder = (channel: NotificationChannel, enabled: boolean): Promise<unknown> =>
      choices.choose(ANN, { scope: 'event', kind: NOTIFICATION_KIND.SetupReminder, channel, enabled })
    await reach(ANN, stopped, S.Opened)
    after(25)
    await reminder(NOTIFICATION_CHANNEL.App, false)
    await reminder(NOTIFICATION_CHANNEL.Telegram, false)
    await remind.look()
    expect(sent).toEqual([])
    expect(await database.setupReminder.count()).toBe(0)

    await reminder(NOTIFICATION_CHANNEL.Telegram, true)
    await remind.look()
    expect(sent).toHaveLength(1)
    await reminder(NOTIFICATION_CHANNEL.App, true)
  })

  it('keeps off, in Telegram, a reminder that a person switched off on the website before Telegram had a column', async () => {
    const migration = await readFile(
      new URL('../../prisma/migrations/20261231030000_telegram_notification_choices/migration.sql', import.meta.url),
      'utf8'
    )
    await createUser(database, BOB, stopped)
    await database.notificationChoice.createMany({
      data: [
        { userId: BOB, channel: 'app', scope: 'event', target: NOTIFICATION_KIND.SetupReminder, enabled: false },
        { userId: BOB, channel: 'app', scope: 'group', target: 'account', enabled: false },
        { userId: BOB, channel: 'app', scope: 'event', target: NOTIFICATION_KIND.RunFailed, enabled: false },
        { userId: BOB, channel: 'email', scope: 'event', target: NOTIFICATION_KIND.SetupReminder, enabled: false }
      ]
    })

    await database.$executeRawUnsafe(migration)
    await database.$executeRawUnsafe(migration)

    const copied = await database.notificationChoice.findMany({
      where: { userId: BOB, channel: 'telegram' },
      orderBy: { target: 'asc' }
    })
    expect(copied.map(({ scope, target, enabled }) => ({ scope, target, enabled }))).toEqual([
      { scope: 'group', target: 'account', enabled: false },
      { scope: 'event', target: NOTIFICATION_KIND.SetupReminder, enabled: false }
    ])
    await database.notificationChoice.deleteMany({ where: { userId: BOB } })
    await database.user.delete({ where: { id: BOB } })
  })

  it('does not write at night where the user is, and does in the morning', async () => {
    await createUser(database, BOB, stopped)
    await database.user.update({ where: { id: BOB }, data: { language: 'en', timeZone: 'America/New_York' } })
    await chats.join({ userId: BOB, chatId: BOB_CHAT, name: '@bob', joinedAt: stopped })
    await reach(ANN, stopped, S.Opened)
    await reach(BOB, stopped, S.Opened)

    // 22:30 in Kyiv is 15:30 in New York
    now = new Date('2026-12-22T20:30:00Z')
    await remind.look()
    expect(sent.map(({ chatId }) => chatId)).toEqual([BOB_CHAT])

    // 04:00 in Kyiv is a night yet, and 08:30 is not
    now = new Date('2026-12-22T02:00:00Z')
    await database.setupMark.updateMany({ data: { at: new Date('2026-12-21T01:00:00Z') } })
    now = new Date('2026-12-22T02:00:00Z')
    await remind.look()
    expect(sent).toHaveLength(1)
    now = new Date('2026-12-22T06:30:00Z')
    await remind.look()
    expect(sent.map(({ chatId }) => chatId)).toEqual([BOB_CHAT, ANN_CHAT])
  })

  it('tries again after a failure that may pass, and leaves a chat that blocked the bot', async () => {
    await reach(ANN, stopped, S.Opened)
    after(25)
    failure = new Error('Telegram could not be reached for sendMessage')
    await remind.look()
    expect(sent).toEqual([])
    expect(warned).toHaveLength(1)
    expect(await database.setupReminder.count()).toBe(0)

    failure = null
    await remind.look()
    expect(sent).toHaveLength(1)

    await database.setupReminder.deleteMany()
    sent.length = 0
    failure = new Error('Telegram refused sendMessage: 403 Forbidden: bot was blocked by the user')
    await remind.look()
    expect((await chats.chatOfUser(ANN)) === null).toBe(true)
    failure = null
    await remind.look()
    expect(sent).toEqual([])
  })

  it('keeps which reminders were sent in the export, and nothing of their text', async () => {
    await reach(ANN, stopped, S.Opened)
    after(25)
    await remind.look()
    const sentAt = now.toISOString()
    expect(await new PrismaDataExportReader(database).read(ANN, now)).toMatchObject({
      setupReminders: [{ kind: 'setup', sentAt }]
    })
    await database.setupReminder.deleteMany()
    expect(await new PrismaDataExportReader(database).read(ANN, now)).not.toHaveProperty('setupReminders')
  })

  it('goes with the account when it is erased', async () => {
    await reach(ANN, stopped, S.Opened)
    after(25)
    await remind.look()
    expect(await database.setupReminder.count()).toBe(1)
    await database.user.delete({ where: { id: ANN } })
    expect(await database.setupReminder.count()).toBe(0)
  })
})
