import { NOTIFICATION_KIND } from '@quaerentor/kernel/terms'
import { z } from 'zod'

export const notificationCursorSchema = z.object({ at: z.iso.datetime(), id: z.uuid() })
export type NotificationCursor = z.infer<typeof notificationCursorSchema>

export const notificationSchema = z.object({
  id: z.uuid(),
  kind: z.enum(NOTIFICATION_KIND),
  /** What the event names (a bot, a run, a number): the page makes the words from the kind and these. */
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  at: z.iso.datetime(),
  readAt: z.iso.datetime().nullable()
})
export type Notification = z.infer<typeof notificationSchema>

export const notificationSearchSchema = z.object({ after: notificationCursorSchema.optional() })
export type NotificationSearch = z.infer<typeof notificationSearchSchema>

export const notificationListSchema = z.object({
  items: z.array(notificationSchema),
  /** How many the person has not read, of all of them. */
  unread: z.number().int().nonnegative(),
  /** Where the older ones go on, or none when there are no more. */
  next: notificationCursorSchema.nullable()
})
export type NotificationList = z.infer<typeof notificationListSchema>

export const notificationsReadSchema = z.object({ unread: z.number().int().nonnegative() })
export type NotificationsRead = z.infer<typeof notificationsReadSchema>
