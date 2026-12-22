import 'reflect-metadata'
import { SETUP_STEP, setupReminderQueue } from '@quaerentor/contracts'
import type { JobQueue } from '@quaerentor/kernel'
import { InMemoryJobQueue } from '../../src/queue/index.js'
import type { BotApi } from '../../src/service-bot/application/bot-api.js'
import { REMIND_SETUP, RemindSetup } from '../../src/service-bot/application/remind-setup.js'
import type { ReminderRepository, StoppedUser } from '../../src/service-bot/application/reminder-repository.js'
import { ServiceBotRunnerModule } from '../../src/service-bot/index.js'
import { RemindersConsumer } from '../../src/service-bot/interfaces/reminders.consumer.js'

const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const clock = { now: (): Date => new Date('2026-12-22T12:00:00Z') }

const users = (count: number): StoppedUser[] =>
  Array.from({ length: count }, (_, index) => ({
    userId: `user-${String(index)}`,
    chatId: String(index),
    language: 'en' as const,
    timeZone: 'Europe/Kyiv',
    marks: new Set([SETUP_STEP.Opened])
  }))

describe('the reminders of the setup', () => {
  const repository = (stopped: StoppedUser[]): ReminderRepository & { claimed: string[] } => {
    const claimed: string[] = []
    return {
      claimed,
      stopped: () => Promise.resolve(stopped),
      claim: (userId) => {
        claimed.push(userId)
        return Promise.resolve(true)
      },
      release: () => Promise.resolve()
    }
  }

  it('sends only so many in one look, and only to those who want them', async () => {
    const sent: string[] = []
    const api: BotApi = {
      updates: () => Promise.resolve([]),
      send: (chatId) => {
        sent.push(chatId)
        return Promise.resolve()
      }
    }
    const store = repository(users(50))
    const remind = new RemindSetup(
      store,
      { leaveOfTelegram: () => Promise.resolve(true) },
      api,
      (ids) => Promise.resolve(ids.filter((id) => id !== 'user-0')),
      new InMemoryJobQueue(),
      clock,
      'https://flow.example',
      log
    )

    await remind.look()

    expect(sent).toHaveLength(30)
    expect(sent).not.toContain('0')
    expect(store.claimed).not.toContain('user-0')
  })

  it('is consumed by the runner that has the bot, on its schedule, and by none that has not', async () => {
    const calls: string[] = []
    const remind = {
      schedule: () => {
        calls.push('schedule')
        return Promise.resolve()
      },
      look: () => {
        calls.push('look')
        return Promise.resolve()
      }
    } as unknown as RemindSetup
    const consumed: string[] = []
    let handle: () => Promise<void> = () => Promise.resolve()
    const spy = {
      consume: (definition: { name: string }, handler: () => Promise<void>) => {
        consumed.push(definition.name)
        handle = handler
        return Promise.resolve()
      }
    } as unknown as JobQueue

    await new RemindersConsumer(spy, null).onApplicationBootstrap()
    expect(calls).toEqual([])
    expect(consumed).toEqual([])

    await new RemindersConsumer(spy, remind).onApplicationBootstrap()
    expect(calls).toEqual(['schedule'])
    expect(consumed).toEqual([setupReminderQueue.name])
    await handle()
    expect(calls).toEqual(['schedule', 'look'])
  })

  it('schedules its look', async () => {
    const queue = new InMemoryJobQueue()
    const remind = new RemindSetup(
      repository([]),
      { leaveOfTelegram: () => Promise.resolve(true) },
      { updates: () => Promise.resolve([]), send: () => Promise.resolve() },
      (ids) => Promise.resolve(ids),
      queue,
      clock,
      'https://flow.example',
      log
    )

    await remind.schedule()

    expect(await queue.scheduleIds(setupReminderQueue)).toEqual(['look'])
  })

  it('is wired where the runner has the service bot token', async () => {
    const providers = Reflect.getMetadata('providers', ServiceBotRunnerModule) as {
      provide: symbol
      useFactory: (...args: unknown[]) => unknown
    }[]
    const factory = providers.find(({ provide }) => provide === REMIND_SETUP)?.useFactory
    const settings = { apiUrl: 'http://localhost:9', token: 't', polls: false, siteUrl: 'https://flow.example' }

    const database = { telegramChat: { findMany: () => Promise.resolve([]) } }
    const wired = factory?.(database, settings, new InMemoryJobQueue(), clock, log)

    expect(wired).toBeInstanceOf(RemindSetup)
    // A look with no one stopped asks the choices of no one, and sends nothing
    await expect((wired as RemindSetup).look()).resolves.toBeUndefined()
    expect(factory?.({}, { ...settings, token: '' }, new InMemoryJobQueue(), clock, log)).toBeNull()
  })
})
