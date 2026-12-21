import {
  NOTIFICATION_GROUP,
  type NotificationGroup,
  SecretRefused,
  type SecretCipher,
  type SecretPlace
} from '@quaerentor/kernel'
import { z } from 'zod'

export const UNSUBSCRIBE_LINKS = Symbol('UnsubscribeLinks')

const placeOf = (userId: string): SecretPlace => ({
  table: 'notification_unsubscribe',
  rowId: userId,
  field: 'email_group'
})

const userIdSchema = z.uuid()
const groupSchema = z.enum(NOTIFICATION_GROUP)

/**
 * The links of the emails that stop a group of them. A link holds the user's id and, sealed with the key of the sessions at a place of its own,
 * the group: nobody but the service can make one, a link of a user opens for that user alone, and it can only switch their emails of that group
 * off. Nothing is stored.
 */
export class UnsubscribeLinks {
  constructor(
    private readonly cipher: Pick<SecretCipher, 'encrypt' | 'decrypt'>,
    private readonly siteUrl: string
  ) {}

  tokenOf(userId: string, group: NotificationGroup): string {
    return `${userId}.${this.cipher.encrypt(group, placeOf(userId))}`
  }

  /** What a token stands for, or null for one that was not made here, was changed, or is another's. */
  read(token: string): { userId: string; group: NotificationGroup } | null {
    const dot = token.indexOf('.')
    const userId = userIdSchema.safeParse(token.slice(0, dot))
    if (dot < 0 || !userId.success) return null
    try {
      const group = groupSchema.safeParse(this.cipher.decrypt(token.slice(dot + 1), placeOf(userId.data)))
      return group.success ? { userId: userId.data, group: group.data } : null
    } catch (error) {
      if (error instanceof SecretRefused) return null
      throw error
    }
  }

  /** The address a mail program posts to, to stop the group with one click. */
  oneClickUrl(token: string): string {
    return `${this.siteUrl}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`
  }

  /** The page of the website that asks before it stops the group. */
  pageUrl(token: string, language: string): string {
    return `${this.siteUrl}/${language}/unsubscribe?token=${encodeURIComponent(token)}`
  }
}
