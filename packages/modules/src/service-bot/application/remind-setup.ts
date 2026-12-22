import { setupReminderQueue, SETUP_REMINDER_TASK } from '@quaerentor/contracts'
import { type Clock, describeError, type JobQueue, type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import { reminderText } from './reminder-text.js'
import { isNight } from '../domain/night.js'
import { stopOf } from './setup-stop.js'
import type { BotApi } from './bot-api.js'
import type { ChatRepository } from './chat-repository.js'
import type { ReminderRepository } from './reminder-repository.js'

/** The token of `RemindSetup` among the providers. */
export const REMIND_SETUP = Symbol('RemindSetup')

/** A user is reminded no sooner than this after their last step, and no later than `REMIND_UNTIL_MS`: an old stop is no reminder's business. */
export const REMIND_AFTER_MS = 24 * 3_600_000
export const REMIND_UNTIL_MS = 72 * 3_600_000

/** How often the stops are looked at: a reminder held back by the night goes out within this of the morning. */
const LOOK_SCHEDULE = { cron: '*/15 * * * *', timeZone: 'UTC' }

/** The most stops read in one look, and the most reminders sent in one. */
const READ_AT_ONCE = 500
const SENT_AT_ONCE = 30

/** Telegram answers a chat that blocked the bot with this status. */
const BLOCKED = /: 403\b/

/**
 * Reminds a user in their private chat, when they stopped half way in the first setup or in the second guide (task 21.12): a day after
 * their last step, once for each of the two stops, never at night where they are, and never to one who chose not to be told or left the chat.
 */
export class RemindSetup {
  constructor(
    private readonly repository: ReminderRepository,
    private readonly chats: Pick<ChatRepository, 'leaveOfTelegram'>,
    private readonly api: BotApi,
    /** Which of the users chose to be told of the setup's reminders (task 15.4). */
    private readonly wanting: (userIds: readonly string[]) => Promise<readonly string[]>,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly siteUrl: string,
    private readonly log: Logger
  ) {}

  schedule(): Promise<void> {
    return this.queue.schedule(setupReminderQueue, SETUP_REMINDER_TASK.Look, LOOK_SCHEDULE, {
      task: SETUP_REMINDER_TASK.Look
    })
  }

  async look(): Promise<void> {
    const now = this.clock.now()
    const stopped = await this.repository.stopped(
      new Date(now.getTime() - REMIND_UNTIL_MS),
      new Date(now.getTime() - REMIND_AFTER_MS),
      READ_AT_ONCE
    )
    const awake = stopped.filter(({ timeZone }) => !isNight(now, timeZone))
    const wanted = new Set(await this.wanting(awake.map(({ userId }) => userId)))
    let sent = 0
    for (const user of awake) {
      if (sent >= SENT_AT_ONCE) return
      const stop = stopOf(user.marks)
      if (stop === null || !wanted.has(user.userId)) continue
      if (!(await this.repository.claim(user.userId, stop.kind, now))) continue
      try {
        await this.api.send(user.chatId, reminderText(stop, user.language, this.siteUrl))
        sent += 1
      } catch (error) {
        const reason = describeError(error)
        // A person who blocked the bot has left, and is not written to again; any other failure may pass, and the next look tries again
        if (BLOCKED.test(reason)) await this.chats.leaveOfTelegram(user.chatId)
        else await this.repository.release(user.userId, stop.kind)
        this.log.warn({ kind: NOTIFICATION_KIND.SetupReminder, reason }, 'a reminder was not sent to the private chat')
      }
    }
  }
}
