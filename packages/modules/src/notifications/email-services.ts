import { randomUUID } from 'node:crypto'
import type { Clock, EmailSender, Logger, Notifier } from '@quaerentor/kernel'
import type { Identity } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { EmailCounts } from './application/email-counts.js'
import { EmailEvents } from './application/email-events.js'
import { EmailLog } from './application/email-log.js'
import { EmailSwitches } from './application/email-switches.js'
import type { NotificationChoices } from './application/notification-choices.js'
import { NotificationEmails } from './application/notification-emails.js'
import { SnsMessages } from './application/sns-messages.js'
import { UnsubscribeLinks } from './application/unsubscribe-links.js'
import { confirmSubscription } from './infrastructure/confirm-subscription.js'
import { FetchedSnsCertificates } from './infrastructure/sns-certificates.js'
import { PrismaEmailCountStore } from './infrastructure/prisma-email-count-store.js'
import { PrismaEmailSettingsStore } from './infrastructure/prisma-email-settings-store.js'
import { PrismaEmailLogRepository } from './infrastructure/prisma-email-log-repository.js'
import { PrismaEmailRecipients } from './infrastructure/prisma-email-recipients.js'

// The parts of the emails (task 15.5) over a store, which the API's module gives to its consumer and its controllers

export const createEmailLog = (database: Database, clock: Clock): EmailLog =>
  new EmailLog(new PrismaEmailLogRepository(database), clock, randomUUID)

export const createUnsubscribeLinks = (identity: Pick<Identity, 'cipher'>, siteUrl: string): UnsubscribeLinks =>
  new UnsubscribeLinks(identity.cipher, siteUrl)

/** The switches and the settings of the emails over a store (I-253). */
export const createEmailSwitches = (database: Database, clock: Clock): EmailSwitches =>
  new EmailSwitches(new PrismaEmailSettingsStore(database), clock)

/** The count of the emails over a store, by the provider of the sender, which tells the admins when a month passes the number they set. */
export const createEmailCounts = (
  database: Database,
  switches: EmailSwitches,
  notifier: Pick<Notifier, 'tellAdmins'>,
  clock: Clock,
  logger: Logger,
  sender: EmailSender
): EmailCounts =>
  new EmailCounts(new PrismaEmailCountStore(database), switches, notifier, clock, logger, sender.provider)

export const createNotificationEmails = (
  database: Database,
  sender: EmailSender,
  log: EmailLog,
  links: UnsubscribeLinks,
  choices: Pick<NotificationChoices, 'whoWants'>,
  switches: EmailSwitches,
  counts: EmailCounts,
  siteUrl: string,
  logger: Logger
): NotificationEmails =>
  new NotificationEmails(
    new PrismaEmailRecipients(database),
    sender,
    log,
    links,
    choices.whoWants,
    switches,
    counts,
    siteUrl,
    logger
  )

export const createEmailEvents = (
  log: EmailLog,
  counts: EmailCounts,
  switches: EmailSwitches,
  logger: Logger,
  topicArn: string,
  clock: Clock
): EmailEvents =>
  new EmailEvents(
    log,
    counts,
    switches,
    new SnsMessages(topicArn, new FetchedSnsCertificates(), clock),
    confirmSubscription,
    logger
  )
