import type { Notification } from '@quaerentor/contracts'
import type { StoredNotification } from './notification-repository.js'

/** A notification as a page is given it: whose it is and the name of its event stay in the service. */
export const notificationAnswerOf = ({ id, kind, params, at, readAt }: StoredNotification): Notification => ({
  id,
  kind,
  params: { ...params },
  at: at.toISOString(),
  readAt: readAt?.toISOString() ?? null
})
