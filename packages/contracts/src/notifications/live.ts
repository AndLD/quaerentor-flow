import type { QueueDefinition } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { notificationSchema } from './notifications.js'

/** Where the live connection is made (record 0007): Socket.IO, on the site's own origin. */
export const NOTIFICATIONS_SOCKET_PATH = '/api/socket.io'

/** The events the server sends on it. */
export const NOTIFICATION_EVENT = {
  /** One new notification. */
  New: 'notification',
  /** Those made since the time the page named when it connected, the newest first. */
  Missed: 'notifications.missed'
} as const

/** What a page sends when it connects: the time of the newest notification it has, to be told what it missed. */
export const notificationHandshakeSchema = z.object({ since: z.iso.datetime().optional() })

/** A notification on its way to the open pages of its user, from the process that made it to the API's gateway. */
export const notifyJobSchema = z.object({ userId: z.uuid(), notification: notificationSchema })
export type NotifyJob = z.infer<typeof notifyJobSchema>

/** The queue of those pushes, which the API consumes (record 0004). */
export const notifyQueue: QueueDefinition<NotifyJob> = {
  name: 'notify',
  parse: (value) => notifyJobSchema.parse(value)
}
