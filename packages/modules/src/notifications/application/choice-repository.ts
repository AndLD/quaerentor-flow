import type { NotificationChannel, NotificationGroup, NotificationKind } from '@quaerentor/kernel'

/** A choice as it is kept: a whole group's, or one event's. */
export type StoredChoice =
  | {
      readonly userId: string
      readonly channel: NotificationChannel
      readonly scope: 'group'
      readonly target: NotificationGroup
      readonly enabled: boolean
    }
  | {
      readonly userId: string
      readonly channel: NotificationChannel
      readonly scope: 'event'
      readonly target: NotificationKind
      readonly enabled: boolean
    }

/** What people chose to be told: every read and write is of one user's own. */
export interface ChoiceRepository {
  /** The choices of these users, of every channel. */
  choicesOf(userIds: readonly string[]): Promise<readonly StoredChoice[]>
  /** Switches a group, and forgets the choices of its events (`kinds`) by the channel, so that the group's holds for all of them. */
  chooseGroup(
    userId: string,
    channel: NotificationChannel,
    group: NotificationGroup,
    kinds: readonly NotificationKind[],
    enabled: boolean
  ): Promise<void>
  chooseEvent(userId: string, channel: NotificationChannel, kind: NotificationKind, enabled: boolean): Promise<void>
}
