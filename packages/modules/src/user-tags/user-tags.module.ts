import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { randomUUID } from 'node:crypto'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { USER_TAG_READER, USER_TAGS, UserTags } from './application/user-tags.js'
import { PrismaUserTagStore } from './infrastructure/prisma-user-tag-store.js'
import { UserTagsController } from './interfaces/user-tags.controller.js'

const tagProviders = [
  {
    provide: USER_TAGS,
    useFactory: (database: Database, clock: Clock) => new UserTags(new PrismaUserTagStore(database), clock, randomUUID),
    inject: [DATABASE, CLOCK]
  },
  { provide: USER_TAG_READER, useExisting: USER_TAGS }
]

/** The tags the admins put on users (task 13.20), and the port that other modules read them through. */
@Module({ controllers: [UserTagsController], providers: tagProviders, exports: [USER_TAG_READER] })
export class UserTagsModule {}

/** The runner's part of the tags: the port alone, which the review of the bots library reads when a bot follows its sources by itself (I-203). */
@Module({ providers: tagProviders, exports: [USER_TAG_READER] })
export class UserTagsRunnerModule {}
