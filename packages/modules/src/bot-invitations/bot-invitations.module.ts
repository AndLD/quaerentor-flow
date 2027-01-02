import { randomUUID } from 'node:crypto'
import { Global, Module } from '@nestjs/common'
import type { Clock, EmailSender, JobQueue, Logger, Notifier } from '@quaerentor/kernel'
import { OTHER_EMAIL_KIND } from '@quaerentor/contracts'
import { AccountsModule, IDENTITY, type Identity } from '../accounts/index.js'
import { BOT_GIFTS, MANAGER_NOTICES } from '../bot-access/index.js'
import { BOT_GUESTS, BOTS, type BotGuests, type Bots, BotsModule } from '../bots/index.js'
import { PlansModule, PlansRunnerModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, LOGGER, NOTIFIER } from '../nest/index.js'
import {
  createEmailCounts,
  createEmailLog,
  createEmailSwitches,
  type EmailSwitches,
  EMAIL_SENDER,
  EMAIL_SITE_URL
} from '../notifications/index.js'
import { BOT_HANDOVER, BotHandover } from './application/bot-handover.js'
import { BOT_INVITATIONS, BotInvitations } from './application/bot-invitations.js'
import { BotGifts, ManagerNotices } from './application/manager-notices.js'
import { GUEST_ROOM, GuestRoom } from './application/guest-room.js'
import { INVITATION_LINKS, InvitationLinks } from './application/invitation-links.js'
import { INVITATION_MAILS, InvitationMails } from './application/invitation-mails.js'
import { INVITATION_UPKEEP, InvitationUpkeep } from './application/invitation-upkeep.js'
import { PrismaHandoverStore } from './infrastructure/prisma-handover-store.js'
import { PrismaManagerStore } from './infrastructure/prisma-manager-store.js'
import { PrismaInvitationStore } from './infrastructure/prisma-invitation-store.js'
import { BotGiftsController } from './interfaces/bot-gifts.controller.js'
import { BotInvitationsController, BotLeaveController } from './interfaces/bot-invitations.controller.js'
import { InvitationMailsConsumer } from './interfaces/invitation-mails.consumer.js'
import { InvitationsController, SharedBotsController } from './interfaces/invitations.controller.js'

const linksProvider = {
  provide: INVITATION_LINKS,
  useFactory: (identity: Pick<Identity, 'cipher'>, siteUrl: string): InvitationLinks =>
    new InvitationLinks(identity.cipher, siteUrl),
  inject: [IDENTITY, EMAIL_SITE_URL]
}

const managerNoticesProvider = {
  provide: MANAGER_NOTICES,
  useFactory: (database: Database, notifier: Notifier, clock: Clock, log: Logger): ManagerNotices =>
    new ManagerNotices(new PrismaManagerStore(database), notifier, clock, log),
  inject: [DATABASE, NOTIFIER, CLOCK, LOGGER]
}

const giftsProvider = {
  provide: BOT_GIFTS,
  useFactory: (database: Database, clock: Clock, log: Logger): BotGifts =>
    new BotGifts(new PrismaManagerStore(database), clock, log),
  inject: [DATABASE, CLOCK, LOGGER]
}

/**
 * The invitations of people to a bot (task 22.3): the owner's side, the invited person's side, and the job that tells and emails them. It is global for the
 * two parts that every route of a bot's manager uses (task I-233): the notice to the owner of what a manager did, and the note of who gave a secret.
 */
/** Whether an invitation's email goes out: the service has a sender and the switch of the emails to one person is on; what cannot be read is no email, so that the page says to copy the link. */
async function invitationEmailGoesOut(sender: EmailSender, switches: EmailSwitches): Promise<boolean> {
  if (!sender.delivers) return false
  try {
    return await switches.allows(OTHER_EMAIL_KIND.BotInvitation)
  } catch {
    return false
  }
}

@Global()
@Module({
  imports: [AccountsModule, BotsModule, PlansModule],
  controllers: [
    BotInvitationsController,
    BotGiftsController,
    BotLeaveController,
    InvitationsController,
    SharedBotsController
  ],
  providers: [
    linksProvider,
    managerNoticesProvider,
    giftsProvider,
    {
      provide: BOT_INVITATIONS,
      useFactory: (
        database: Database,
        guests: BotGuests,
        limits: UserLimits,
        links: InvitationLinks,
        notifier: Notifier,
        queue: JobQueue,
        clock: Clock,
        sender: EmailSender,
        log: Logger,
        handover: BotHandover
      ): BotInvitations =>
        new BotInvitations(
          new PrismaInvitationStore(database),
          guests,
          limits,
          links,
          notifier,
          queue,
          clock,
          () => invitationEmailGoesOut(sender, createEmailSwitches(database, clock)),
          randomUUID,
          log,
          handover
        ),
      inject: [
        DATABASE,
        BOT_GUESTS,
        USER_LIMITS,
        INVITATION_LINKS,
        NOTIFIER,
        JOB_QUEUE,
        CLOCK,
        EMAIL_SENDER,
        LOGGER,
        BOT_HANDOVER
      ]
    },
    {
      provide: BOT_HANDOVER,
      useFactory: (
        database: Database,
        limits: UserLimits,
        rooms: GuestRoom,
        bots: Bots,
        notifier: Notifier,
        clock: Clock,
        log: Logger
      ): BotHandover =>
        new BotHandover(new PrismaHandoverStore(database), limits, rooms, bots, notifier, clock, randomUUID, log),
      inject: [DATABASE, USER_LIMITS, GUEST_ROOM, BOTS, NOTIFIER, CLOCK, LOGGER]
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
      ): InvitationMails => {
        const switches = createEmailSwitches(database, clock)
        return new InvitationMails(
          new PrismaInvitationStore(database),
          links,
          notifier,
          sender,
          createEmailLog(database, clock),
          switches,
          createEmailCounts(database, switches, notifier, clock, log, sender),
          log
        )
      },
      inject: [DATABASE, INVITATION_LINKS, NOTIFIER, EMAIL_SENDER, CLOCK, LOGGER]
    },
    {
      provide: GUEST_ROOM,
      useFactory: (database: Database, limits: UserLimits, notifier: Notifier, clock: Clock, log: Logger): GuestRoom =>
        new GuestRoom(new PrismaInvitationStore(database), limits, notifier, clock, log),
      inject: [DATABASE, USER_LIMITS, NOTIFIER, CLOCK, LOGGER]
    },
    InvitationMailsConsumer
  ],
  exports: [GUEST_ROOM, BOT_INVITATIONS, MANAGER_NOTICES, BOT_GIFTS]
})
export class BotInvitationsModule {}

/** The runner's part: the hourly upkeep of the invitations, which its maintenance runs, and the notice to an owner of what a manager did (a channel they connected). */
@Global()
@Module({
  imports: [PlansRunnerModule],
  providers: [
    managerNoticesProvider,
    giftsProvider,
    {
      provide: INVITATION_UPKEEP,
      useFactory: (
        database: Database,
        clock: Clock,
        limits: UserLimits,
        notifier: Notifier,
        log: Logger
      ): InvitationUpkeep => {
        const store = new PrismaInvitationStore(database)
        return new InvitationUpkeep(store, clock, notifier, new GuestRoom(store, limits, notifier, clock, log), log)
      },
      inject: [DATABASE, CLOCK, USER_LIMITS, NOTIFIER, LOGGER]
    }
  ],
  exports: [INVITATION_UPKEEP, MANAGER_NOTICES, BOT_GIFTS]
})
export class BotInvitationsRunnerModule {}
