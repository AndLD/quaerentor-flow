import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type ChooseNotification,
  chooseNotificationSchema,
  type NotificationList,
  type NotificationSearch,
  notificationSearchSchema,
  type NotificationSettings,
  type NotificationsRead
} from '@quaerentor/contracts'
import { z } from 'zod'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, MaintenanceExempt, ZodValidationPipe } from '../../nest/index.js'
import { CHOICE_REFUSAL, NOTIFICATION_CHOICES, type NotificationChoices } from '../application/notification-choices.js'
import { notificationAnswerOf } from '../application/notification-answer.js'
import { NOTIFICATIONS, type Notifications } from '../application/notifications.js'

const idSchema = z.uuid()

/** The signed-in user's notifications (the routes `searchNotifications` and the two that mark read) and what they chose to be told. */
@Controller('notifications')
// What a person has read of their own notifications is no change of the service: the admin area's bell goes on during a maintenance (task 14.6)
@MaintenanceExempt()
@UseGuards(SignedIn)
export class NotificationsController {
  constructor(
    @Inject(NOTIFICATIONS) private readonly notifications: Notifications,
    @Inject(NOTIFICATION_CHOICES) private readonly choices: NotificationChoices
  ) {}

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

  @Get('settings')
  settings(@CurrentUser() user: User): Answer<NotificationSettings> {
    return this.choices.settingsOf(user.id)
  }

  @Put('settings')
  async choose(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(chooseNotificationSchema)) choice: ChooseNotification
  ): Promise<NotificationSettings> {
    const refused = await this.choices.choose(user.id, choice)
    if (refused === CHOICE_REFUSAL.NotYours || refused === CHOICE_REFUSAL.NotCarried)
      throw new NotFoundException('No such notification')
    if (refused === CHOICE_REFUSAL.Locked)
      throw new UnprocessableEntityException({
        code: API_ERROR_CODE.NotificationLocked,
        message: 'This notification cannot be switched off'
      })
    return this.choices.settingsOf(user.id)
  }
}
