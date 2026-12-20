import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import { APP_INTERCEPTOR } from '@nestjs/core'
import type { Clock, EmailSender, JobQueue, Logger } from '@quaerentor/kernel'
import { alarmQueue, emailQueue, notifyQueue } from '@quaerentor/contracts'
import { createAccessControl } from '../access/index.js'
import { AccountsModule, IDENTITY } from '../accounts/index.js'
import type { Identity } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, LOGGER, NOTIFIER } from '../nest/index.js'
import { notificationAnswerOf } from './application/notification-answer.js'
import { EMAIL_EVENTS, EmailEvents } from './application/email-events.js'
import { EMAIL_LOG, EmailLog } from './application/email-log.js'
import { EMAIL_SENDER, EMAIL_SITE_URL } from './application/email-settings.js'
import { NOTIFICATION_CHOICES, NotificationChoices } from './application/notification-choices.js'
import { NOTIFICATION_EMAILS, NotificationEmails } from './application/notification-emails.js'
import { UNSUBSCRIBE_LINKS, UnsubscribeLinks } from './application/unsubscribe-links.js'
import { confirmSubscription } from './infrastructure/confirm-subscription.js'
import { PrismaEmailLogRepository } from './infrastructure/prisma-email-log-repository.js'
import { PrismaEmailRecipients } from './infrastructure/prisma-email-recipients.js'
import { EmailConsumer } from './interfaces/email.consumer.js'
import { EmailEventsController } from './interfaces/email-events.controller.js'
import { EmailLogController } from './interfaces/email-log.controller.js'
import { UnsubscribeController } from './interfaces/unsubscribe.controller.js'
import { NOTIFICATIONS, Notifications } from './application/notifications.js'
import { AlarmConsumer } from './interfaces/alarm.consumer.js'
import { PrismaChoiceRepository } from './infrastructure/prisma-choice-repository.js'
import { PrismaNotificationRepository } from './infrastructure/prisma-notification-repository.js'
import { NotificationsController } from './interfaces/notifications.controller.js'
import { NotificationsGateway } from './interfaces/notifications.gateway.js'
import { NotifyConsumer } from './interfaces/notify.consumer.js'
import { TellingInterceptor } from './interfaces/telling.interceptor.js'

/** What people chose to be told, over a store (task 15.4). */
export const createNotificationChoices = (
  database: Database,
  clock: Clock,
  emailsSent = false
): NotificationChoices => {
  const access = createAccessControl(database, clock)
  return new NotificationChoices(
    new PrismaChoiceRepository(database),
    async (userId) => (await access.permissionsOf(userId)).length > 0,
    emailsSent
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
    (userId, { kind, params, key }) =>
      queue.send(
        emailQueue,
        { userId, template: kind, params: { ...params } },
        { id: `email-${userId}-${key}`.replaceAll(':', '-') }
      ),
    clock,
    randomUUID,
    log
  )
}

/** The tries of a message of the alarm chat on a passing failure, and the first wait, which doubles. */
const ALARM_RETRY = { attempts: 6, backoffMs: 30_000 }

const emailProviders = [
  {
    provide: EMAIL_LOG,
    useFactory: (database: Database, clock: Clock) =>
      new EmailLog(new PrismaEmailLogRepository(database), clock, randomUUID),
    inject: [DATABASE, CLOCK]
  },
  {
    provide: UNSUBSCRIBE_LINKS,
    useFactory: (identity: Identity, siteUrl: string) => new UnsubscribeLinks(identity.cipher, siteUrl),
    inject: [IDENTITY, EMAIL_SITE_URL]
  },
  {
    provide: NOTIFICATION_EMAILS,
    useFactory: (
      database: Database,
      sender: EmailSender,
      log: EmailLog,
      links: UnsubscribeLinks,
      choices: NotificationChoices,
      siteUrl: string,
      logger: Logger
    ) =>
      new NotificationEmails(
        new PrismaEmailRecipients(database),
        sender,
        log,
        links,
        choices.whoWants,
        siteUrl,
        logger
      ),
    inject: [DATABASE, EMAIL_SENDER, EMAIL_LOG, UNSUBSCRIBE_LINKS, NOTIFICATION_CHOICES, EMAIL_SITE_URL, LOGGER]
  },
  {
    provide: EMAIL_EVENTS,
    useFactory: (log: EmailLog, logger: Logger) => new EmailEvents(log, confirmSubscription, logger),
    inject: [EMAIL_LOG, LOGGER]
  }
]

const providers = [
  {
    provide: NOTIFICATION_CHOICES,
    // Only the API has a sender: the runner's choices are asked who wants a notice, never whether emails go out
    useFactory: (database: Database, clock: Clock, sender: EmailSender | undefined) =>
      createNotificationChoices(database, clock, sender?.delivers ?? false),
    inject: [DATABASE, CLOCK, { token: EMAIL_SENDER, optional: true }]
  },
  { provide: NOTIFICATIONS, useFactory: createNotifications, inject: [DATABASE, CLOCK, LOGGER, JOB_QUEUE] },
  { provide: NOTIFIER, useExisting: NOTIFICATIONS }
]

/** The API's part (task 15.1): the person's list, and the `Notifier` that every module of the process is given. */
@Global()
@Module({
  imports: [AccountsModule],
  controllers: [NotificationsController, UnsubscribeController, EmailEventsController, EmailLogController],
  providers: [
    ...providers,
    ...emailProviders,
    EmailConsumer,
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
