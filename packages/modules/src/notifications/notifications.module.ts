import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import type { Clock, EmailSender, JobQueue, Logger } from '@quaerentor/kernel'
import { alarmQueue, chatNoticeQueue, emailQueue, emailSendOptions, notifyQueue } from '@quaerentor/contracts'
import { createAccessControl } from '../access/index.js'
import { AccountsModule, IDENTITY } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, LOGGER, NOTIFIER } from '../nest/index.js'
import { notificationAnswerOf } from './application/notification-answer.js'
import { EMAIL_EVENTS_TOPIC, EMAIL_SENDER, EMAIL_SITE_URL } from './application/email-settings.js'
import { EMAIL_EVENTS } from './application/email-events.js'
import { EMAIL_LOG } from './application/email-log.js'
import { NOTIFICATION_CHOICES, NotificationChoices } from './application/notification-choices.js'
import { NOTIFICATION_EMAILS } from './application/notification-emails.js'
import { UNSUBSCRIBE_LINKS } from './application/unsubscribe-links.js'
import {
  createEmailCounts,
  createEmailEvents,
  createEmailLog,
  createEmailSwitches,
  createNotificationEmails,
  createUnsubscribeLinks
} from './email-services.js'
import { EMAIL_COUNTS } from './application/email-counts.js'
import { EMAIL_SWITCHES } from './application/email-switches.js'
import { EmailConsumer } from './interfaces/email.consumer.js'
import { EmailEventsController } from './interfaces/email-events.controller.js'
import { EmailAdminController } from './interfaces/email-admin.controller.js'
import { EmailLogController } from './interfaces/email-log.controller.js'
import { UnsubscribeController } from './interfaces/unsubscribe.controller.js'
import { ALARM_SWITCHES, AlarmSwitches } from './application/alarm-switches.js'
import { NOTICES, Notices } from './application/notices.js'
import { NOTIFICATIONS, Notifications } from './application/notifications.js'
import { AlarmConsumer } from './interfaces/alarm.consumer.js'
import { AdminAlarmSwitchesController, AlarmSwitchesOffController } from './interfaces/alarm-switches.controller.js'
import { PrismaAlarmSwitchStore } from './infrastructure/prisma-alarm-switch-store.js'
import { PrismaNoticeAudience } from './infrastructure/prisma-notice-audience.js'
import { prismaTroubleListeners } from './infrastructure/prisma-trouble-listeners.js'
import { PrismaChoiceRepository } from './infrastructure/prisma-choice-repository.js'
import { PrismaNotificationRepository } from './infrastructure/prisma-notification-repository.js'
import { SHARED_BOT_NOTICES, SharedBotNotices } from './application/shared-bot-notices.js'
import { PrismaSharedBotNoticeStore } from './infrastructure/prisma-shared-bot-notice-store.js'
import { SharedBotNoticesController } from './interfaces/shared-bot-notices.controller.js'
import { NoticesController } from './interfaces/notices.controller.js'
import { NotificationsController } from './interfaces/notifications.controller.js'
import { NotificationsGateway } from './interfaces/notifications.gateway.js'
import { NotifyConsumer } from './interfaces/notify.consumer.js'
import { TellingInterceptor } from './interfaces/telling.interceptor.js'

/** What people chose to be told, over a store (task 15.4). */
export const createNotificationChoices = (
  database: Database,
  clock: Clock,
  sender?: EmailSender
): NotificationChoices => {
  const access = createAccessControl(database, clock)
  const switches = createEmailSwitches(database, clock)
  return new NotificationChoices(
    new PrismaChoiceRepository(database),
    async (userId) => (await access.permissionsOf(userId)).length > 0,
    sender?.delivers ?? false,
    () => switches.offKinds()
  )
}

/** The switches of the alarm chat over a store (I-245): the API's and the runner's senders read them, and the admin area sets them. */
export const createAlarmSwitches = (database: Database, clock: Clock, log: Logger): AlarmSwitches =>
  new AlarmSwitches(new PrismaAlarmSwitchStore(database), clock, log)

/** The notifications over a store: what both processes make of an event. */
export const createNotifications = (database: Database, clock: Clock, log: Logger, queue: JobQueue): Notifications => {
  const access = createAccessControl(database, clock)
  return new Notifications(
    new PrismaNotificationRepository(database),
    (permission) => access.holdersOf(permission),
    createNotificationChoices(database, clock).whoWants,
    // The queue's ids have no colon
    (id, text, path) =>
      queue.send(
        alarmQueue,
        { text, ...(path !== undefined && { path }) },
        { id: `alarm-${id.replaceAll(':', '-')}`, retry: ALARM_RETRY }
      ),
    (notification) =>
      queue.send(
        notifyQueue,
        { userId: notification.userId, notification: notificationAnswerOf(notification) },
        { id: `notify-${notification.id}` }
      ),
    (userId, { kind, params, key, email }) =>
      queue.send(
        emailQueue,
        { userId, template: kind, params: { ...params }, byEmail: email },
        emailSendOptions(`email-${userId}-${key}`)
      ),
    (userId, { kind, params, key }) =>
      queue.send(
        chatNoticeQueue,
        { userId, kind, params: { ...params } },
        { id: `chat-${userId}-${key}`.replaceAll(':', '-'), retry: CHAT_NOTICE_RETRY }
      ),
    clock,
    randomUUID,
    log,
    undefined,
    prismaTroubleListeners(database),
    createAlarmSwitches(database, clock, log)
  )
}

/** The tries of a message of the alarm chat on a passing failure, and the first wait, which doubles. */
const ALARM_RETRY = { attempts: 6, backoffMs: 30_000 }

/** The tries of a notice to a private chat: a failure of Telegram that passes is tried again within minutes. */
const CHAT_NOTICE_RETRY = { attempts: 4, backoffMs: 5_000 }

const emailProviders = [
  { provide: EMAIL_LOG, useFactory: createEmailLog, inject: [DATABASE, CLOCK] },
  { provide: EMAIL_SWITCHES, useFactory: createEmailSwitches, inject: [DATABASE, CLOCK] },
  {
    provide: EMAIL_COUNTS,
    useFactory: createEmailCounts,
    inject: [DATABASE, EMAIL_SWITCHES, NOTIFIER, CLOCK, LOGGER, EMAIL_SENDER]
  },
  { provide: UNSUBSCRIBE_LINKS, useFactory: createUnsubscribeLinks, inject: [IDENTITY, EMAIL_SITE_URL] },
  {
    provide: NOTIFICATION_EMAILS,
    useFactory: createNotificationEmails,
    inject: [
      DATABASE,
      EMAIL_SENDER,
      EMAIL_LOG,
      UNSUBSCRIBE_LINKS,
      NOTIFICATION_CHOICES,
      EMAIL_SWITCHES,
      EMAIL_COUNTS,
      EMAIL_SITE_URL,
      LOGGER
    ]
  },
  {
    provide: EMAIL_EVENTS,
    useFactory: createEmailEvents,
    inject: [EMAIL_LOG, EMAIL_COUNTS, EMAIL_SWITCHES, LOGGER, EMAIL_EVENTS_TOPIC, CLOCK]
  }
]

/** The notice to every user (task 15.6): the active accounts are told through the notifications, which keep each person's choices. */
export const createNotices = (database: Database, notifications: Notifications): Notices =>
  new Notices(new PrismaNoticeAudience(database), notifications)

const providers = [
  {
    provide: NOTIFICATION_CHOICES,
    // Only the API has a sender: the runner's choices are asked who wants a notice, never whether emails go out
    useFactory: createNotificationChoices,
    inject: [DATABASE, CLOCK, { token: EMAIL_SENDER, optional: true }]
  },
  { provide: NOTIFICATIONS, useFactory: createNotifications, inject: [DATABASE, CLOCK, LOGGER, JOB_QUEUE] },
  { provide: NOTIFIER, useExisting: NOTIFICATIONS }
]

/** The API's part (task 15.1): the person's list, and the `Notifier` that every module of the process is given. */
@Global()
@Module({
  imports: [AccountsModule],
  controllers: [
    NotificationsController,
    UnsubscribeController,
    EmailEventsController,
    EmailLogController,
    EmailAdminController,
    NoticesController,
    SharedBotNoticesController,
    AlarmSwitchesOffController,
    AdminAlarmSwitchesController
  ],
  providers: [
    ...providers,
    ...emailProviders,
    { provide: NOTICES, useFactory: createNotices, inject: [DATABASE, NOTIFICATIONS] },
    { provide: ALARM_SWITCHES, useFactory: createAlarmSwitches, inject: [DATABASE, CLOCK, LOGGER] },
    {
      provide: SHARED_BOT_NOTICES,
      useFactory: (database: Database): SharedBotNotices =>
        new SharedBotNotices(new PrismaSharedBotNoticeStore(database)),
      inject: [DATABASE]
    },
    EmailConsumer,
    { provide: APP_INTERCEPTOR, useClass: TellingInterceptor },
    AlarmConsumer,
    NotificationsGateway,
    NotifyConsumer
  ],
  exports: [NOTIFIER, NOTICES, EMAIL_SWITCHES, EMAIL_COUNTS]
})
export class NotificationsModule {}

/** The runner's part: the `Notifier` of the events of its stages, the service that its hourly maintenance cleans up with, and the notice to every user (a maintenance that starts, 14.6). */
@Global()
@Module({
  providers: [...providers, { provide: NOTICES, useFactory: createNotices, inject: [DATABASE, NOTIFICATIONS] }],
  exports: [NOTIFIER, NOTIFICATIONS, NOTICES]
})
export class NotificationsRunnerModule {}
