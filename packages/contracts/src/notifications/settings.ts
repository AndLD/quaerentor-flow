import { NOTIFICATION_CHANNEL, NOTIFICATION_GROUP, NOTIFICATION_KIND } from '@quaerentor/kernel/terms'
import { z } from 'zod'

export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNEL)
export const notificationGroupSchema = z.enum(NOTIFICATION_GROUP)

/** One event of a group, as a person has it now, for the website, for the email and for Telegram. */
export const notificationEventSettingSchema = z.object({
  kind: z.enum(NOTIFICATION_KIND),
  /** Cannot be switched off: a security event, an account blocked, the terms changed, a planned maintenance, a service down. */
  locked: z.boolean(),
  app: z.boolean(),
  email: z.boolean(),
  /** The switch of the emails of the event's group is off: the service sends no email of it now, whatever the person chose (I-253). */
  emailOff: z.boolean(),
  /** Whether the event reaches the private chat of Telegram; null where Telegram does not carry the event, so that it has no switch there (I-143). */
  telegram: z.boolean().nullable()
})
export type NotificationEventSetting = z.infer<typeof notificationEventSettingSchema>

export const notificationGroupSettingSchema = z.object({
  group: notificationGroupSchema,
  /** Every event of the group is locked: it has no switch. */
  locked: z.boolean(),
  /** On when any event of the group that can be switched is on. */
  app: z.boolean(),
  email: z.boolean(),
  /** On when any event of the group that Telegram carries and that can be switched is on; null when it carries none of the group. */
  telegram: z.boolean().nullable(),
  events: z.array(notificationEventSettingSchema)
})
export type NotificationGroupSetting = z.infer<typeof notificationGroupSettingSchema>

/** The person's choices: the groups of the admins' events only for a person who is an admin. */
export const notificationSettingsSchema = z.object({
  groups: z.array(notificationGroupSettingSchema),
  /** Whether the service sends emails now; false while it only logs them (until Amazon SES is set), and the page says so. */
  emailsSent: z.boolean()
})
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>

/** A choice for a whole group, or for one event, by one channel. */
export const chooseNotificationSchema = z.discriminatedUnion('scope', [
  z.object({
    scope: z.literal('group'),
    group: notificationGroupSchema,
    channel: notificationChannelSchema,
    enabled: z.boolean()
  }),
  z.object({
    scope: z.literal('event'),
    kind: z.enum(NOTIFICATION_KIND),
    channel: notificationChannelSchema,
    enabled: z.boolean()
  })
])
export type ChooseNotification = z.infer<typeof chooseNotificationSchema>
