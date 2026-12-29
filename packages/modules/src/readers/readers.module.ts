import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import { PERMISSION } from '@quaerentor/contracts'
import type { Clock, ReaderFeed } from '@quaerentor/kernel'
import { createAccessControl } from '../access/index.js'
import { AccountsModule, IDENTITY, type Identity } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, SERVICE_BOT_NAME } from '../nest/index.js'
import { EMAIL_SITE_URL } from '../notifications/index.js'
import { READER_ADMIN, ReaderAdmin } from './application/reader-admin.js'
import { ReaderAudiences } from './application/reader-audience.js'
import { READER_LINKS, ReaderLinks } from './application/reader-links.js'
import { READER_RULE, ReaderRule } from './application/reader-rule.js'
import { READERS, Readers } from './application/readers.js'
import { BotReadersController } from './interfaces/bot-readers.controller.js'
import { ReaderInvitationPageController } from './interfaces/reader-invitation-page.controller.js'
import { ReadersAdminController } from './interfaces/readers-admin.controller.js'
import { PrismaReaderDirectory } from './infrastructure/prisma-reader-directory.js'
import { PrismaReaderRepository } from './infrastructure/prisma-reader-repository.js'

/** The rule of who may have readers over a store: the API and the runner both make it here. */
export const createReaderRule = (database: Database, clock: Clock): ReaderRule => {
  const access = createAccessControl(database, clock)
  return new ReaderRule(async (ownerId) => (await access.permissionsOf(ownerId)).includes(PERMISSION.ReadersManage))
}

/** Whether an owner may have readers now, over a store: what the sweep of the digests asks. */
export const readersAllowedOf = (database: Database, clock: Clock): ((ownerId: string) => Promise<boolean>) => {
  const rule = createReaderRule(database, clock)
  return (ownerId) => rule.allows(ownerId)
}

/** The readers of a bot over a store, for the runner's sending. */
export const createReaders = (database: Database): Readers => new Readers(new PrismaReaderRepository(database))

/** What an admin does with the readers over a store: the API's routes and the runner's clean-up both make it here. */
export const createReaderAdmin = (database: Database, clock: Clock): ReaderAdmin =>
  new ReaderAdmin(new PrismaReaderDirectory(database), clock)

/** The readers a bot's post may go to, over a store: the runner's stages and the API's start of a run make it here. */
export const createReaderFeed = (database: Database, clock: Clock): ReaderFeed =>
  new ReaderAudiences(createReaders(database), createReaderRule(database, clock))

/** The token of the feed of readers among the providers. */
export const READER_FEED = Symbol('ReaderFeed')

/** What a module that asks the stages' readers adds to its providers. */
export const readerFeedProvider = { provide: READER_FEED, useFactory: createReaderFeed, inject: [DATABASE, CLOCK] }

/**
 * The readers of a bot (phase 27), for the API: the readers, the invitation links and the rule of who may have readers, for the pages that
 * the other tasks of the phase make, the routes of the admin page of the readers (task 27.3), and the open reading of a link for the page of an
 * invitation (27.5).
 */
@Module({
  imports: [AccountsModule],
  controllers: [ReadersAdminController, ReaderInvitationPageController, BotReadersController],
  providers: [
    { provide: READERS, useFactory: createReaders, inject: [DATABASE] },
    {
      provide: READER_LINKS,
      useFactory: (database: Database, identity: Identity, botName: string, siteUrl: string, clock: Clock) =>
        new ReaderLinks(new PrismaReaderRepository(database), identity.cipher, botName, siteUrl, clock, randomUUID),
      inject: [DATABASE, IDENTITY, SERVICE_BOT_NAME, EMAIL_SITE_URL, CLOCK]
    },
    { provide: READER_ADMIN, useFactory: createReaderAdmin, inject: [DATABASE, CLOCK] },
    { provide: READER_RULE, useFactory: createReaderRule, inject: [DATABASE, CLOCK] }
  ],
  exports: [READERS, READER_LINKS, READER_RULE, READER_ADMIN]
})
export class ReadersModule {}

/** The runner's part of the readers (task 27.3): the clean-up of the stopped and the removed, which the maintenance schedule runs each hour. */
@Module({
  providers: [{ provide: READER_ADMIN, useFactory: createReaderAdmin, inject: [DATABASE, CLOCK] }],
  exports: [READER_ADMIN]
})
export class ReadersRunnerModule {}
