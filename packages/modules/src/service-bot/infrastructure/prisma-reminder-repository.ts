import { ACCOUNT_ACCESS, SETUP_STEP, type SetupStep } from '@quaerentor/contracts'
import { RUN_STATE, RUN_TRIGGER } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import type { ReminderRepository, StoppedUser } from '../application/reminder-repository.js'
import type { ReplyLanguage } from '../domain/incoming.js'
import type { ReminderKind } from '../domain/setup-stop.js'

const STEPS: ReadonlySet<string> = new Set(Object.values(SETUP_STEP))

export class PrismaReminderRepository implements ReminderRepository {
  constructor(private readonly database: Database) {}

  async stopped(from: Date, to: Date, limit: number): Promise<readonly StoppedUser[]> {
    const users = await this.database.user.findMany({
      where: {
        access: ACCOUNT_ACCESS.Active,
        telegramChat: { isNot: null },
        testClosure: null,
        setupMarks: { some: { at: { gte: from, lte: to } }, none: { at: { gt: to } } },
        // A bot that has posted for real is past the setup, whatever the guide's marks say
        runs: { none: { trigger: { in: [RUN_TRIGGER.Scheduled, RUN_TRIGGER.Manual] }, state: RUN_STATE.Published } }
      },
      select: {
        id: true,
        language: true,
        timeZone: true,
        telegramChat: { select: { chatId: true } },
        setupMarks: { select: { step: true } }
      },
      take: limit
    })
    return users.flatMap(({ id, language, timeZone, telegramChat, setupMarks }) =>
      telegramChat === null
        ? []
        : [
            {
              userId: id,
              chatId: String(telegramChat.chatId),
              language: (language === 'uk' ? 'uk' : 'en') satisfies ReplyLanguage,
              timeZone,
              marks: new Set(setupMarks.map(({ step }) => step).filter((step): step is SetupStep => STEPS.has(step)))
            }
          ]
    )
  }

  async claim(userId: string, kind: ReminderKind, at: Date): Promise<boolean> {
    const made = await this.database.setupReminder.createMany({ data: [{ userId, kind, at }], skipDuplicates: true })
    return made.count === 1
  }

  async release(userId: string, kind: ReminderKind): Promise<void> {
    await this.database.setupReminder.deleteMany({ where: { userId, kind } })
  }
}
