import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock, EmailSender, JobQueue, Logger, Notifier } from '@quaerentor/kernel'
import { AccountsModule, IDENTITY, type Identity } from '../accounts/index.js'
import { BOT_GUESTS, type BotGuests, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, LOGGER, NOTIFIER } from '../nest/index.js'
import { createEmailLog, EMAIL_SENDER, EMAIL_SITE_URL } from '../notifications/index.js'
import { BOT_INVITATIONS, BotInvitations } from './application/bot-invitations.js'
import { INVITATION_LINKS, InvitationLinks } from './application/invitation-links.js'
import { INVITATION_MAILS, InvitationMails } from './application/invitation-mails.js'
import { INVITATION_UPKEEP, InvitationUpkeep } from './application/invitation-upkeep.js'
import { PrismaInvitationStore } from './infrastructure/prisma-invitation-store.js'
import { BotInvitationsController, BotLeaveController } from './interfaces/bot-invitations.controller.js'
import { InvitationMailsConsumer } from './interfaces/invitation-mails.consumer.js'
import { InvitationsController, SharedBotsController } from './interfaces/invitations.controller.js'

const linksProvider = {
  provide: INVITATION_LINKS,
  useFactory: (identity: Pick<Identity, 'cipher'>, siteUrl: string): InvitationLinks =>
    new InvitationLinks(identity.cipher, siteUrl),
  inject: [IDENTITY, EMAIL_SITE_URL]
}

/** The invitations of people to a bot (task 22.3): the owner's side, the invited person's side, and the job that tells and emails them. */
@Module({
  imports: [AccountsModule, BotsModule],
  controllers: [BotInvitationsController, BotLeaveController, InvitationsController, SharedBotsController],
  providers: [
    linksProvider,
    {
      provide: BOT_INVITATIONS,
      useFactory: (
        database: Database,
        guests: BotGuests,
        links: InvitationLinks,
        notifier: Notifier,
        queue: JobQueue,
        clock: Clock,
        sender: EmailSender,
        log: Logger
      ): BotInvitations =>
        new BotInvitations(
          new PrismaInvitationStore(database),
          guests,
          links,
          notifier,
          queue,
          clock,
          () => sender.delivers,
          randomUUID,
          log
        ),
      inject: [DATABASE, BOT_GUESTS, INVITATION_LINKS, NOTIFIER, JOB_QUEUE, CLOCK, EMAIL_SENDER, LOGGER]
    },
    {
      provide: INVITATION_MAILS,
      useFactory: (
        database: Database,
        links: InvitationLinks,
        notifier: Notifier,
        sender: EmailSender,
        clock: Clock,
        log: Logger
      ): InvitationMails =>
        new InvitationMails(
          new PrismaInvitationStore(database),
          links,
          notifier,
          sender,
          createEmailLog(database, clock),
          log
        ),
      inject: [DATABASE, INVITATION_LINKS, NOTIFIER, EMAIL_SENDER, CLOCK, LOGGER]
    },
    InvitationMailsConsumer
  ]
})
export class BotInvitationsModule {}

/** The runner's part: the hourly upkeep of the invitations, which its maintenance runs. */
@Module({
  providers: [
    {
      provide: INVITATION_UPKEEP,
      useFactory: (database: Database, clock: Clock): InvitationUpkeep =>
        new InvitationUpkeep(new PrismaInvitationStore(database), clock),
      inject: [DATABASE, CLOCK]
    }
  ],
  exports: [INVITATION_UPKEEP]
})
export class BotInvitationsRunnerModule {}
