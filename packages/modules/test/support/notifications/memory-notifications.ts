// The notifications in memory, and a notifier that records what it was told, for the tests of the modules that raise events.
import type { NotificationChannel, NotificationGroup, NotificationKind, Notice, Notifier } from '@quaerentor/kernel'
import type { MailOut } from '../../../src/notifications/application/notifications.js'
import type { WhoWants } from '../../../src/notifications/application/notification-choices.js'
import type { ChoiceRepository, StoredChoice } from '../../../src/notifications/application/choice-repository.js'
import type {
  NotificationCursor,
  NotificationRepository,
  StoredNotification
} from '../../../src/notifications/application/notification-repository.js'

export class MemoryNotifications implements NotificationRepository {
  readonly kept: StoredNotification[] = []

  add(notifications: readonly StoredNotification[]): Promise<readonly StoredNotification[]> {
    const added = notifications.filter(
      ({ userId, key }) => !this.kept.some((kept) => kept.userId === userId && kept.key === key)
    )
    this.kept.push(...added)
    return Promise.resolve(added)
  }

  page(userId: string, size: number, after?: NotificationCursor): Promise<readonly StoredNotification[]> {
    const older = ({ at, id }: StoredNotification): boolean =>
      after === undefined || at < after.at || (at.getTime() === after.at.getTime() && id < after.id)
    return Promise.resolve(
      this.kept
        .filter((each) => each.userId === userId && older(each))
        .sort((a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id))
        .slice(0, size)
    )
  }

  unread(userId: string): Promise<number> {
    return Promise.resolve(this.kept.filter((each) => each.userId === userId && each.readAt === null).length)
  }

  markRead(userId: string, id: string, at: Date): Promise<boolean> {
    const found = this.kept.findIndex((each) => each.userId === userId && each.id === id)
    const kept = this.kept[found]
    if (kept === undefined) return Promise.resolve(false)
    this.kept[found] = { ...kept, readAt: kept.readAt ?? at }
    return Promise.resolve(true)
  }

  deleteBefore(before: Date): Promise<number> {
    const left = this.kept.filter(({ at }) => at >= before)
    const deleted = this.kept.length - left.length
    this.kept.splice(0, this.kept.length, ...left)
    return Promise.resolve(deleted)
  }

  readonly ongoing = new Set<string>()

  beginAlarm(name: string): Promise<boolean> {
    const isNew = !this.ongoing.has(name)
    this.ongoing.add(name)
    return Promise.resolve(isNew)
  }

  endAlarm(name: string): Promise<boolean> {
    return Promise.resolve(this.ongoing.delete(name))
  }

  async markAllRead(userId: string, at: Date): Promise<void> {
    for (const each of this.kept.filter((kept) => kept.userId === userId)) await this.markRead(userId, each.id, at)
  }
}

/** What was handed on to be emailed: whose, and which event. */
export class MemoryMail {
  readonly sent: { userId: string; kind: string; key: string; email?: boolean | undefined }[] = []

  readonly out: MailOut = (userId, { kind, key, email }) => {
    this.sent.push({ userId, kind, key, email })
    return Promise.resolve()
  }
}

/** No email is handed on. */
export const noMail: MailOut = () => Promise.resolve()

/** Everyone wants every notification: what people chose is not in play. */
export const everyoneWants: WhoWants = (userIds) => Promise.resolve(userIds)

/** What people chose, in memory. */
export class MemoryChoices implements ChoiceRepository {
  kept: StoredChoice[] = []

  choicesOf(userIds: readonly string[]): Promise<readonly StoredChoice[]> {
    return Promise.resolve(this.kept.filter(({ userId }) => userIds.includes(userId)))
  }

  chooseGroup(
    userId: string,
    channel: NotificationChannel,
    group: NotificationGroup,
    kinds: readonly NotificationKind[],
    enabled: boolean
  ): Promise<void> {
    this.kept = this.kept.filter(
      (each) =>
        !(each.userId === userId && each.channel === channel && each.scope === 'group' && each.target === group) &&
        !(each.userId === userId && each.channel === channel && each.scope === 'event' && kinds.includes(each.target))
    )
    this.kept.push({ userId, channel, scope: 'group', target: group, enabled })
    return Promise.resolve()
  }

  chooseEvent(userId: string, channel: NotificationChannel, kind: NotificationKind, enabled: boolean): Promise<void> {
    this.kept = this.kept.filter(
      (each) => !(each.userId === userId && each.channel === channel && each.scope === 'event' && each.target === kind)
    )
    this.kept.push({ userId, channel, scope: 'event', target: kind, enabled })
    return Promise.resolve()
  }
}

/** Records who was told what; `admins` holds what was told to the admins. */
export class RecordingNotifier implements Notifier {
  readonly told: (Notice & { readonly userId: string })[] = []
  readonly admins: Notice[] = []

  tell(userId: string, notice: Notice): Promise<void> {
    this.told.push({ userId, ...notice })
    return Promise.resolve()
  }

  tellAdmins(notice: Notice): Promise<void> {
    this.admins.push(notice)
    return Promise.resolve()
  }

  /** What goes on, by its name, and the names that ended. */
  readonly raised = new Map<string, Notice>()
  readonly ended: string[] = []

  /** What a user was told goes on, by `userId name`, and what of it was settled. */
  readonly ongoing = new Map<string, Notice>()
  readonly settled: string[] = []

  tellOngoing(userId: string, name: string, notice: Notice): Promise<void> {
    // As the service: told once until it is settled
    if (!this.ongoing.has(`${userId} ${name}`)) void this.tell(userId, notice)
    this.ongoing.set(`${userId} ${name}`, notice)
    return Promise.resolve()
  }

  settle(userId: string, name: string): Promise<void> {
    this.settled.push(`${userId} ${name}`)
    this.ongoing.delete(`${userId} ${name}`)
    return Promise.resolve()
  }

  /** Every call of `raise`, in order, with the name it was given. */
  readonly raisings: { readonly name: string; readonly notice: Notice }[] = []

  raise(name: string, notice: Notice): Promise<void> {
    this.raised.set(name, notice)
    this.raisings.push({ name, notice })
    return Promise.resolve()
  }

  end(name: string): Promise<void> {
    this.ended.push(name)
    return Promise.resolve()
  }
}
