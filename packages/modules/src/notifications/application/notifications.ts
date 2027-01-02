import type { Permission } from '@quaerentor/contracts'
import {
  type Clock,
  type Logger,
  NOTIFICATION_CHANNEL,
  type Notice,
  type Notifier,
  NOTIFICATION_KIND,
  GUEST_NOTICE_PARAMS_OMITTED,
  isBotTrouble,
  isEmailedApart,
  isToldInChat,
  ongoingOfUser
} from '@quaerentor/kernel'
import type { AlarmSwitches } from './alarm-switches.js'
import { alarmKindOfNotice, alarmOf, alarmPathOfNotice, endedAlarmOf } from './alarms.js'
import { permissionFor } from './audience.js'
import type { WhoWants } from './notification-choices.js'
import type { NotificationCursor, NotificationRepository, StoredNotification } from './notification-repository.js'

export const NOTIFICATIONS = Symbol('Notifications')

export const NOTIFICATION_PAGE_SIZE = 20

/** A notification older than this is deleted, read or not. */
export const NOTIFICATION_AGE_DAYS = 90

const DAY_MS = 86_400_000

/** The name of the record that the chat has not heard the beginning of an alarm yet, since its kind was switched off while the alarm began (I-245). */
const heldOf = (name: string): string => `chat-held:${name}`

/** Every kind on: what a `Notifications` that was made with no switches holds. */
const ALL_ON: Pick<AlarmSwitches, 'isOn'> = { isOn: () => Promise.resolve(true) }

/** The params of an alarm that count something while it goes on. */
const COUNTED: ReadonlySet<string> = new Set(['percent', 'failed'])

/** How long the work that raised an event waits for its notification: a slow store must not hold a sign-in or a password change. */
export const NOTIFICATION_WAIT_MS = 2000

/** Sends a message to the alarm chat; `id` names it, so that it is queued once; `path` is the page of the admin area it leads to. */
export type PostAlarm = (id: string, text: string, path?: string) => Promise<void>

/** Sends a notification that was kept on to the open pages of its user. */
export type LivePush = (notification: StoredNotification) => Promise<void>

/** Hands the email of a notification that was kept on to the one that sends it. */
export type MailOut = (userId: string, notice: Notice & { readonly key: string }) => Promise<void>

/** Hands a notice that is told in the user's private chat to the one that sends it (task 24.3). */
export type ChatOut = (userId: string, notice: Notice & { readonly key: string }) => Promise<void>

/** The editors of a bot who switched on to be told what goes wrong with it (task 22.5). */
export type TroubleListeners = (botId: string) => Promise<readonly string[]>

/** Who the admins of a permission are. */
export type AdminsOf = (permission: Permission) => Promise<readonly string[]>

export interface NotificationPage {
  readonly items: readonly StoredNotification[]
  readonly unread: number
  readonly next: NotificationCursor | null
}

/** The notifications of the service (task 15.1): the events become them, and a person reads their own. */
export class Notifications implements Notifier {
  constructor(
    private readonly repository: NotificationRepository,
    private readonly adminsOf: AdminsOf,
    private readonly whoWants: WhoWants,
    private readonly post: PostAlarm,
    private readonly push: LivePush,
    private readonly mail: MailOut,
    private readonly chat: ChatOut,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger,
    private readonly waitMs = NOTIFICATION_WAIT_MS,
    private readonly troubleListeners: TroubleListeners = () => Promise.resolve([]),
    /** What an admin switched off in the alarm chat (I-245): the chat is not told of it, the bell and the emails still are. */
    private readonly switches: Pick<AlarmSwitches, 'isOn'> = ALL_ON
  ) {}

  tell(userId: string, notice: Notice): Promise<void> {
    return this.within(this.attempt(notice, () => this.storeWithGuests(userId, notice)))
  }

  tellAdmins(notice: Notice): Promise<void> {
    return this.within(this.toAdmins(notice))
  }

  raise(name: string, notice: Notice): Promise<void> {
    return this.within(
      this.attempt(notice, async () => {
        const at = this.clock.now()
        if (!(await this.repository.beginAlarm(name, at))) return this.tellHeld(name, notice, at)
        const chatOn = await this.chatIsOn(notice)
        // The kind is off: the chat hears the alarm at the next look after it is switched on, if the alarm still goes on. The record comes first, so that
        // a failure after it leaves the alarm held and never going on with nothing to tell the chat
        const held = !chatOn && alarmOf(notice) !== undefined
        if (held) await this.repository.beginAlarm(heldOf(name), at)
        // Admins who could not be told are told at the next look: the alarm is not recorded as going on
        if (!(await this.toAdmins({ ...notice, key: `${name}:${at.toISOString()}` }, chatOn))) {
          await this.repository.endAlarm(name)
          if (held) await this.repository.endAlarm(heldOf(name))
        }
      })
    )
  }

  end(name: string, notice: Notice): Promise<void> {
    return this.within(
      this.attempt(notice, async () => {
        if (!(await this.repository.endAlarm(name))) return
        // An alarm whose beginning the chat never heard has no end for it; one whose kind is off says none: the bell says it all the same
        const held = await this.repository.endAlarm(heldOf(name))
        const text = endedAlarmOf(notice)
        if (text === undefined) return
        const at = this.clock.now()
        if (!held && (await this.chatIsOn(notice))) {
          try {
            await this.post(this.newId(), text, alarmPathOfNotice(notice))
          } catch (error) {
            // Not said yet: it stays recorded, so that the next look says it, in the chat and in the bell alike
            await this.repository.beginAlarm(name, at)
            throw error
          }
        }
        // The bell of the admins who were told of the alarm says it too, once the chat has: a bell that fails does not say it again
        // What it counted (a share, a number of jobs) is not carried over: it was true while the alarm went on
        const named = Object.entries(notice.params ?? {}).filter(([param]) => !COUNTED.has(param))
        const ended: Notice = {
          kind: NOTIFICATION_KIND.AlarmEnded,
          params: { of: notice.kind, ...Object.fromEntries(named) },
          key: `${name}:ended:${at.toISOString()}`
        }
        await this.store(await this.adminsOf(permissionFor(notice.kind)), ended)
      })
    )
  }

  tellOngoing(userId: string, name: string, notice: Notice): Promise<void> {
    const ongoing = `${ongoingOfUser(userId)}${name}`
    return this.within(
      this.attempt(notice, async () => {
        const at = this.clock.now()
        if (!(await this.repository.beginAlarm(ongoing, at))) return
        try {
          await this.storeWithGuests(userId, { ...notice, key: `${name}:${at.toISOString()}` })
        } catch (error) {
          // Not told: the next time tells it
          await this.repository.endAlarm(ongoing)
          throw error
        }
      })
    )
  }

  settle(userId: string, name: string): Promise<void> {
    return this.within(
      this.repository.endAlarm(`${ongoingOfUser(userId)}${name}`).then(
        () => undefined,
        (error: unknown) => {
          this.log.error({ error, name }, 'what a notification told of was not ended')
        }
      )
    )
  }

  /** Deletes the notifications older than their age, read or not (the hourly maintenance); how many. */
  deleteOld(): Promise<number> {
    return this.repository.deleteBefore(new Date(this.clock.now().getTime() - NOTIFICATION_AGE_DAYS * DAY_MS))
  }

  async page(userId: string, after?: NotificationCursor): Promise<NotificationPage> {
    const [found, unread] = await Promise.all([
      // One more than the page, to know whether there are older ones
      this.repository.page(userId, NOTIFICATION_PAGE_SIZE + 1, after),
      this.repository.unread(userId)
    ])
    const items = found.slice(0, NOTIFICATION_PAGE_SIZE)
    const last = items.at(-1)
    const more = found.length > items.length && last !== undefined
    return { items, unread, next: more ? { at: last.at, id: last.id } : null }
  }

  /** The unread left, or none when the user has no notification of the id. */
  async read(userId: string, id: string): Promise<number | null> {
    return (await this.repository.markRead(userId, id, this.clock.now())) ? this.repository.unread(userId) : null
  }

  async readAll(userId: string): Promise<number> {
    await this.repository.markAllRead(userId, this.clock.now())
    return this.repository.unread(userId)
  }

  /** Whether the chat is told of the notice's kind: a notice that the chat is never told of, and a kind that cannot be read, count as on. */
  private async chatIsOn(notice: Notice): Promise<boolean> {
    const kind = alarmKindOfNotice(notice)
    return kind === undefined || (await this.switches.isOn(kind))
  }

  // An alarm that was going on while its kind was off, and whose kind is on now, is told to the chat at the look that finds it so
  private async tellHeld(name: string, notice: Notice, at: Date): Promise<void> {
    const text = alarmOf(notice)
    if (text === undefined || !(await this.chatIsOn(notice))) return
    if (!(await this.repository.endAlarm(heldOf(name)))) return
    try {
      await this.post(`${name}:held:${at.toISOString()}`.replaceAll(':', '-'), text, alarmPathOfNotice(notice))
    } catch (error) {
      // Not told: the next look tells it
      await this.repository.beginAlarm(heldOf(name), at)
      throw error
    }
  }

  // The list and the chat are tried apart: a failure of one keeps nothing from the other
  private async toAdmins(notice: Notice, chatOn?: boolean): Promise<boolean> {
    const text = alarmOf(notice)
    const toChat = chatOn ?? (await this.chatIsOn(notice))
    const id = notice.key ?? this.newId()
    const done = await Promise.all([
      this.attempt(notice, async () => this.store(await this.adminsOf(permissionFor(notice.kind)), notice)),
      this.attempt(notice, async () => {
        if (text !== undefined && toChat) await this.post(id, text, alarmPathOfNotice(notice))
      })
    ])
    return done.every(Boolean)
  }

  // What raised the event waits for it up to `waitMs`, and it goes on after that
  private within(work: Promise<unknown>): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, this.waitMs)
      void work.then(() => {
        clearTimeout(timer)
        resolve()
      })
    })
  }

  // A notification that cannot be kept or posted is logged: the work that raised the event is done already, and must not fail for it
  private async attempt({ kind }: Notice, work: () => Promise<void>): Promise<boolean> {
    try {
      await work()
      return true
    } catch (error) {
      this.log.error({ error, kind }, 'a notification was not kept')
      return false
    }
  }

  /**
   * A notice to a bot's owner; what goes wrong with the bot also reaches the editors who switched it on for the bot (task 22.5), each by their own choices of
   * channels, with no reason in it. An editor's notice that fails does not keep the owner's from being kept: the owner's goes first.
   */
  private async storeWithGuests(ownerId: string, notice: Notice): Promise<void> {
    await this.store([ownerId], notice)
    const botId = notice.params?.botId
    if (!isBotTrouble(notice.kind) || typeof botId !== 'string') return
    // What fails for an editor is logged and does not reach the owner's side: the owner's notice is kept, and an ongoing one is not told again for it
    try {
      const editors = (await this.troubleListeners(botId)).filter((id) => id !== ownerId)
      const params = Object.fromEntries(
        Object.entries(notice.params ?? {}).filter(([name]) => !GUEST_NOTICE_PARAMS_OMITTED.includes(name))
      )
      for (const editor of editors) {
        await this.store([editor], { kind: notice.kind, params, key: `${notice.key ?? this.newId()}:guest:${editor}` })
      }
    } catch (error) {
      this.log.error({ error, kind: notice.kind }, 'a notice was not told to the editors of a bot')
    }
  }

  private async store(everyone: readonly string[], { kind, params, key, email }: Notice): Promise<void> {
    // Those who switched this kind off for the website are not told in it
    const recipients = await this.whoWants(everyone, kind, NOTIFICATION_CHANNEL.App)
    const at = this.clock.now()
    const added = await this.repository.add(
      recipients.map((userId) => {
        const id = this.newId()
        return { id, userId, kind, params: params ?? {}, key: key ?? id, at, readAt: null }
      })
    )
    // A push that fails loses nothing: the notification is in the list, which a page reads when it connects
    await Promise.all(
      added.map((notification) =>
        this.push(notification).catch((error: unknown) => {
          this.log.warn({ error, kind }, 'a notification was not pushed to the open pages')
        })
      )
    )
    // The email is chosen apart: it goes where the website's choice kept the notification out, and is checked again when it is sent; the queue
    // takes the same event of a person once
    if (!isEmailedApart(kind)) {
      await Promise.all(
        everyone.map((userId) =>
          this.mail(userId, {
            kind,
            ...(params && { params }),
            key: key ?? this.newId(),
            ...(email !== undefined && { email })
          }).catch((error: unknown) => {
            this.log.warn({ error, kind }, 'an email was not handed on')
          })
        )
      )
    }
    // The private chat is told by the runner that holds the service bot's token, which checks the person's choice and whether they joined it
    if (isToldInChat(kind)) {
      await Promise.all(
        everyone.map((userId) =>
          this.chat(userId, { kind, ...(params && { params }), key: key ?? this.newId() }).catch((error: unknown) => {
            this.log.warn({ error, kind }, 'a notice of the private chat was not handed on')
          })
        )
      )
    }
  }
}
