import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import { PERMISSION } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { createAccessControl } from '../access/index.js'
import { IDENTITY, PrismaServiceKeySwitch, type Identity } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, SERVICE_BOT_NAME } from '../nest/index.js'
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

/** The readers of a bot over a store, for the runner's sending. */
export const createReaders = (database: Database): Readers => new Readers(new PrismaReaderRepository(database))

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
