import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import type { Clock, JobQueue, Logger } from '@quaerentor/kernel'
import { alarmQueue, notifyQueue } from '@quaerentor/contracts'
import { createAccessControl } from '../access/index.js'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, LOGGER, NOTIFIER } from '../nest/index.js'
import { notificationAnswerOf } from './application/notification-answer.js'
import { NOTIFICATION_CHOICES, NotificationChoices } from './application/notification-choices.js'
import { NOTIFICATIONS, Notifications } from './application/notifications.js'
import { AlarmConsumer } from './interfaces/alarm.consumer.js'
import { PrismaChoiceRepository } from './infrastructure/prisma-choice-repository.js'
import { PrismaNotificationRepository } from './infrastructure/prisma-notification-repository.js'
import { NotificationsController } from './interfaces/notifications.controller.js'
import { NotificationsGateway } from './interfaces/notifications.gateway.js'
import { NotifyConsumer } from './interfaces/notify.consumer.js'
import { TellingInterceptor } from './interfaces/telling.interceptor.js'

/** What people chose to be told, over a store (task 15.4). */
export const createNotificationChoices = (database: Database, clock: Clock): NotificationChoices => {
  const access = createAccessControl(database, clock)
  return new NotificationChoices(
    new PrismaChoiceRepository(database),
    async (userId) => (await access.permissionsOf(userId)).length > 0
  )
}

/** The notifications over a store: what both processes make of an event. */
export const createNotifications = (database: Database, clock: Clock, log: Logger, queue: JobQueue): Notifications => {
  const access = createAccessControl(database, clock)
  return new Notifications(
    new PrismaNotificationRepository(database),
    (permission) => access.holdersOf(permission),
    createNotificationChoices(database, clock).whoWants,
    // The queue's ids have no colon
    (id, text) => queue.send(alarmQueue, { text }, { id: `alarm-${id.replaceAll(':', '-')}`, retry: ALARM_RETRY }),
    (notification) =>
      queue.send(
        notifyQueue,
        { userId: notification.userId, notification: notificationAnswerOf(notification) },
        { id: `notify-${notification.id}` }
      ),
    clock,
    randomUUID,
    log
  )
}

/** The tries of a message of the alarm chat on a passing failure, and the first wait, which doubles. */
const ALARM_RETRY = { attempts: 6, backoffMs: 30_000 }

const providers = [
  { provide: NOTIFICATION_CHOICES, useFactory: createNotificationChoices, inject: [DATABASE, CLOCK] },
  { provide: NOTIFICATIONS, useFactory: createNotifications, inject: [DATABASE, CLOCK, LOGGER, JOB_QUEUE] },
  { provide: NOTIFIER, useExisting: NOTIFICATIONS }
]

/** The API's part (task 15.1): the person's list, and the `Notifier` that every module of the process is given. */
@Global()
@Module({
  imports: [AccountsModule],
  controllers: [NotificationsController],
  providers: [
    ...providers,
    { provide: APP_INTERCEPTOR, useClass: TellingInterceptor },
    AlarmConsumer,
    NotificationsGateway,
    NotifyConsumer
  ],
  exports: [NOTIFIER]
})
export class NotificationsModule {}

/** The runner's part: the `Notifier` of the events of its stages, and the service that its hourly maintenance cleans up with. */
@Global()
@Module({ providers, exports: [NOTIFIER, NOTIFICATIONS] })
export class NotificationsRunnerModule {}
