import { randomUUID } from 'node:crypto'
import type { Clock, EmailSender, Logger } from '@quaerentor/kernel'
import type { Identity } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { EmailEvents } from './application/email-events.js'
import { EmailLog } from './application/email-log.js'
import type { NotificationChoices } from './application/notification-choices.js'
import { NotificationEmails } from './application/notification-emails.js'
import { SnsMessages } from './application/sns-messages.js'
import { UnsubscribeLinks } from './application/unsubscribe-links.js'
import { confirmSubscription } from './infrastructure/confirm-subscription.js'
import { FetchedSnsCertificates } from './infrastructure/sns-certificates.js'
import { PrismaEmailLogRepository } from './infrastructure/prisma-email-log-repository.js'
import { PrismaEmailRecipients } from './infrastructure/prisma-email-recipients.js'

// The parts of the emails (task 15.5) over a store, which the API's module gives to its consumer and its controllers

export const createEmailLog = (database: Database, clock: Clock): EmailLog =>
  new EmailLog(new PrismaEmailLogRepository(database), clock, randomUUID)

export const createUnsubscribeLinks = (identity: Pick<Identity, 'cipher'>, siteUrl: string): UnsubscribeLinks =>
  new UnsubscribeLinks(identity.cipher, siteUrl)

export const createNotificationEmails = (
  database: Database,
  sender: EmailSender,
  log: EmailLog,
  links: UnsubscribeLinks,
  choices: Pick<NotificationChoices, 'whoWants'>,
  siteUrl: string,
  logger: Logger
): NotificationEmails =>
  new NotificationEmails(new PrismaEmailRecipients(database), sender, log, links, choices.whoWants, siteUrl, logger)

export const createEmailEvents = (log: EmailLog, logger: Logger, topicArn: string, clock: Clock): EmailEvents =>
  new EmailEvents(log, new SnsMessages(topicArn, new FetchedSnsCertificates(), clock), confirmSubscription, logger)
