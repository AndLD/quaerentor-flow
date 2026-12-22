import type { SetupStep } from '@quaerentor/contracts'
import type { ReplyLanguage } from '../domain/incoming.js'
import type { ReminderKind } from '../domain/setup-stop.js'

/** A user with a private chat whose first setup or second guide stopped, as the marks they left say. */
export interface StoppedUser {
  readonly userId: string
  readonly chatId: string
  readonly language: ReplyLanguage
  readonly timeZone: string
  readonly marks: ReadonlySet<SetupStep>
}

export interface ReminderRepository {
  /**
   * The users whose newest mark of the setup is between `from` and `to`: with a joined chat, an active account, the test mode not closed
   * for them and no post of a bot of theirs published yet.
   */
  stopped(from: Date, to: Date, limit: number): Promise<readonly StoppedUser[]>
  /** Keeps that the reminder of the kind is sent to the user, once: false when it was kept already. */
  claim(userId: string, kind: ReminderKind, at: Date): Promise<boolean>
  /** Takes a claim back, when the message did not go. */
  release(userId: string, kind: ReminderKind): Promise<void>
}
