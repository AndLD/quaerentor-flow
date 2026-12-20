import type { ChooseNotification, NotificationSettings } from '@quaerentor/contracts'
import {
  type ChannelChoices,
  GROUP_OF,
  isLockedNotification,
  isNotificationOn,
  NOTIFICATION_CHANNEL,
  NOTIFICATION_GROUP,
  NOTIFICATION_KINDS_OF,
  type NotificationChannel,
  type NotificationGroup,
  type NotificationKind
} from '@quaerentor/kernel'
import type { ChoiceRepository, StoredChoice } from './choice-repository.js'

export const NOTIFICATION_CHOICES = Symbol('NotificationChoices')

/** Which of these users want a notification of the kind by the channel. */
export type WhoWants = (
  userIds: readonly string[],
  kind: NotificationKind,
  channel: NotificationChannel
) => Promise<readonly string[]>

/** Why a choice was refused. */
export const CHOICE_REFUSAL = {
  /** An event that cannot be switched off, or a group of such events alone. */
  Locked: 'locked',
  /** The admins' events, for a person who is not an admin. */
  NotYours: 'not_yours'
} as const

export type ChoiceRefusal = (typeof CHOICE_REFUSAL)[keyof typeof CHOICE_REFUSAL]

/** What people chose to be told (task 15.4), and who a notification goes to by it. */
export class NotificationChoices {
  constructor(
    private readonly repository: ChoiceRepository,
    private readonly isAdmin: (userId: string) => Promise<boolean>,
    /** Whether the service sends its emails now: the settings page says when it does not. */
    private readonly emailsSent: boolean
  ) {}

  /** The users among `userIds` who want a notification of the kind by the channel: what cannot be switched off reaches all of them. */
  readonly whoWants: WhoWants = async (userIds, kind, channel) => {
    if (isLockedNotification(kind) || userIds.length === 0) return userIds
    const choices = await this.repository.choicesOf(userIds)
    return userIds.filter((userId) => isNotificationOn(kind, channel, choicesOf(choices, userId, channel)))
  }

  async settingsOf(userId: string): Promise<NotificationSettings> {
    const [choices, admin] = await Promise.all([this.repository.choicesOf([userId]), this.isAdmin(userId)])
    const of = (channel: NotificationChannel): ChannelChoices => choicesOf(choices, userId, channel)
    const groups = Object.values(NOTIFICATION_GROUP).filter((group) => admin || group !== NOTIFICATION_GROUP.Admin)
    return {
      emailsSent: this.emailsSent,
      groups: groups.map((group) => {
        const events = NOTIFICATION_KINDS_OF[group].map((kind) => ({
          kind,
          locked: isLockedNotification(kind),
          app: isNotificationOn(kind, NOTIFICATION_CHANNEL.App, of(NOTIFICATION_CHANNEL.App)),
          email: isNotificationOn(kind, NOTIFICATION_CHANNEL.Email, of(NOTIFICATION_CHANNEL.Email))
        }))
        const switchable = events.filter(({ locked }) => !locked)
        return {
          group,
          locked: switchable.length === 0,
          app: switchable.some(({ app }) => app),
          email: switchable.some(({ email }) => email),
          events
        }
      })
    }
  }

  /** Keeps a choice, or says why not. */
  async choose(userId: string, choice: ChooseNotification): Promise<ChoiceRefusal | null> {
    const group = choice.scope === 'group' ? choice.group : GROUP_OF[choice.kind]
    if (group === NOTIFICATION_GROUP.Admin && !(await this.isAdmin(userId))) return CHOICE_REFUSAL.NotYours
    if (choice.scope === 'event') {
      if (isLockedNotification(choice.kind)) return CHOICE_REFUSAL.Locked
      await this.repository.chooseEvent(userId, choice.channel, choice.kind, choice.enabled)
      return null
    }
    const kinds = NOTIFICATION_KINDS_OF[choice.group]
    if (kinds.every(isLockedNotification)) return CHOICE_REFUSAL.Locked
    await this.repository.chooseGroup(
      userId,
      choice.channel,
      choice.group,
      kinds.filter((kind) => !isLockedNotification(kind)),
      choice.enabled
    )
    return null
  }
}

/** The choices of one user for one channel, from what was kept. */
function choicesOf(all: readonly StoredChoice[], userId: string, channel: NotificationChannel): ChannelChoices {
  const groups: Partial<Record<NotificationGroup, boolean>> = {}
  const events: Partial<Record<NotificationKind, boolean>> = {}
  for (const choice of all) {
    if (choice.userId !== userId || choice.channel !== channel) continue
    if (choice.scope === 'group') groups[choice.target] = choice.enabled
    else events[choice.target] = choice.enabled
  }
  return { groups, events }
}
