import { Body, Controller, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common'
import {
  type Notification,
  type NotificationList,
  type NotificationSearch,
  notificationSearchSchema,
  type NotificationsRead
} from '@quaerentor/contracts'
import { z } from 'zod'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import type { StoredNotification } from '../application/notification-repository.js'
import { NOTIFICATIONS, type Notifications } from '../application/notifications.js'

/** A notification as the API answers it: whose it is and the name of its event stay in the service. */
export const notificationAnswerOf = ({ id, kind, params, at, readAt }: StoredNotification): Notification => ({
  id,
  kind,
  params: { ...params },
  at: at.toISOString(),
  readAt: readAt?.toISOString() ?? null
})

const idSchema = z.uuid()

/** The signed-in user's notifications (the routes `searchNotifications` and the two that mark read). */
@Controller('notifications')
@UseGuards(SignedIn)
export class NotificationsController {
  constructor(@Inject(NOTIFICATIONS) private readonly notifications: Notifications) {}

  @Post('search')
  @HttpCode(200)
  search(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(notificationSearchSchema)) { after }: NotificationSearch
  ): Answer<NotificationList> {
    return this.notifications
      .page(user.id, after && { at: new Date(after.at), id: after.id })
      .then(({ items, unread, next }) => ({
        items: items.map(notificationAnswerOf),
        unread,
        next: next && { at: next.at.toISOString(), id: next.id }
      }))
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: User): Answer<NotificationsRead> {
    return this.notifications.readAll(user.id).then((unread) => ({ unread }))
  }

  @Post(':notificationId/read')
  @HttpCode(200)
  read(@CurrentUser() user: User, @Param('notificationId') id: string): Answer<NotificationsRead> {
    const found = idSchema.safeParse(id).success ? this.notifications.read(user.id, id) : Promise.resolve(null)
    return found.then((unread) => {
      if (unread === null) throw new NotFoundException('No such notification')
      return { unread }
    })
  }
}
