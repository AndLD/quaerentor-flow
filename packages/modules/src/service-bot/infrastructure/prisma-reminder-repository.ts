import { ACCOUNT_ACCESS, SETUP_STEP, type SetupStep } from '@quaerentor/contracts'
import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { ReminderRepository, StoppedUser } from '../application/reminder-repository.js'
import { REPLY_LANGUAGES, replyLanguageOf } from '../domain/incoming.js'
import type { ReminderKind } from '../application/setup-stop.js'

const STEPS: ReadonlySet<string> = new Set(Object.values(SETUP_STEP))

export class PrismaReminderRepository implements ReminderRepository {
  constructor(private readonly database: Database) {}

  async stopped(from: Date, to: Date, limit: number): Promise<readonly StoppedUser[]> {
    const chats = await this.database.telegramChat.findMany({
      where: {
        user: {
          access: ACCOUNT_ACCESS.Active,
          testClosure: null,
          setupMarks: { some: { at: { gte: from, lte: to } }, none: { at: { gt: to } } },
          // A bot that has posted for real is past the setup, whatever the guide's marks say
          runs: { none: { trigger: { in: [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual] }, state: RUN_STATE.Published } }
        }
      },
      select: {
        userId: true,
        chatId: true,
        user: {
          select: {
            language: true,
            timeZone: true,
            setupMarks: { select: { step: true } },
            serviceKeyUser: { select: { userId: true } }
          }
        }
      },
      take: limit
    })
    return chats.map(({ userId, chatId, user }) => ({
      userId,
      chatId: String(chatId),
      language: replyLanguageOf(user.language, REPLY_LANGUAGES),
      timeZone: user.timeZone,
      marks: new Set([
        ...user.setupMarks.map(({ step }) => step).filter((step): step is SetupStep => STEPS.has(step)),
        // A user whose bots work on the service's keys is asked for none: the step of the key is done for them (task 13.21)
        ...(user.serviceKeyUser === null ? [] : [SETUP_STEP.GuideKey])
      ])
    }))
  }

  async claim(userId: string, kind: ReminderKind, at: Date): Promise<boolean> {
    const made = await this.database.setupReminder.createMany({ data: [{ userId, kind, at }], skipDuplicates: true })
    return made.count === 1
  }

  async release(userId: string, kind: ReminderKind): Promise<void> {
    await this.database.setupReminder.deleteMany({ where: { userId, kind } })
  }
}
