import { NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { USER_ACCESS, type User } from '../domain/user.js'

/** Tells the admins of a new account: of one that waits as a person on the waiting list. No email and no name goes with it. */
export const announceJoined =
  (notifier: Notifier) =>
  ({ id, access }: User): Promise<void> => {
    const kind = access === USER_ACCESS.Waiting ? NOTIFICATION_KIND.WaitlistJoined : NOTIFICATION_KIND.UserJoined
    return notifier.tellAdmins({ kind, params: { userId: id }, key: `${kind}:${id}` })
  }
