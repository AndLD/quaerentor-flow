import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import { PERMISSION } from '@quaerentor/contracts'
import type { Clock, ReaderFeed } from '@quaerentor/kernel'
import { createAccessControl } from '../access/index.js'
import { IDENTITY, PrismaServiceKeySwitch, type Identity } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, SERVICE_BOT_NAME } from '../nest/index.js'
import { ReaderAudiences } from './application/reader-audience.js'
import { READER_LINKS, ReaderLinks } from './application/reader-links.js'
import { ReaderRule } from './application/reader-rule.js'
import { READERS, Readers } from './application/readers.js'
import { ReaderInvitationPageController } from './interfaces/reader-invitation-page.controller.js'
import { PrismaReaderRepository } from './infrastructure/prisma-reader-repository.js'

/** The rule of who may have readers over a store: the API and the runner both make it here. */
export const createReaderRule = (database: Database, clock: Clock): ReaderRule => {
  const access = createAccessControl(database, clock)
  const serviceKeys = new PrismaServiceKeySwitch(database)
  return new ReaderRule(
    async (ownerId) => (await access.permissionsOf(ownerId)).includes(PERMISSION.ReadersManage),
    (ownerId) => serviceKeys.isOn(ownerId)
  )
}

/** Whether an owner may have readers now, over a store: what the sweep of the digests asks. */
export const readersAllowedOf = (database: Database, clock: Clock): ((ownerId: string) => Promise<boolean>) => {
  const rule = createReaderRule(database, clock)
  return (ownerId) => rule.allows(ownerId)
}

/** The readers of a bot over a store, for the runner's sending. */
export const createReaders = (database: Database): Readers => new Readers(new PrismaReaderRepository(database))

/** The readers a bot's post may go to, over a store: the runner's stages and the API's start of a run make it here. */
export const createReaderFeed = (database: Database, clock: Clock): ReaderFeed =>
  new ReaderAudiences(createReaders(database), createReaderRule(database, clock))

/** The token of the feed of readers among the providers. */
export const READER_FEED = Symbol('ReaderFeed')

/** What a module that asks the stages' readers adds to its providers. */
export const readerFeedProvider = { provide: READER_FEED, useFactory: createReaderFeed, inject: [DATABASE, CLOCK] }

/** The token of `ReaderRule` among the providers. */
export const READER_RULE = Symbol('ReaderRule')

/**
 * The readers of a bot (phase 27), for the API: the readers, the invitation links and the rule of who may have readers, for the pages that
 * the other tasks of the phase make. Its one route is the open reading of a link for the page of an invitation (27.5).
 */
@Module({
  controllers: [ReaderInvitationPageController],
  providers: [
    { provide: READERS, useFactory: createReaders, inject: [DATABASE] },
    {
      provide: READER_LINKS,
      useFactory: (database: Database, identity: Identity, botName: string, clock: Clock) =>
        new ReaderLinks(new PrismaReaderRepository(database), identity.cipher, botName, clock, randomUUID),
      inject: [DATABASE, IDENTITY, SERVICE_BOT_NAME, CLOCK]
    },
    { provide: READER_RULE, useFactory: createReaderRule, inject: [DATABASE, CLOCK] }
  ],
  exports: [READERS, READER_LINKS, READER_RULE]
})
export class ReadersModule {}
