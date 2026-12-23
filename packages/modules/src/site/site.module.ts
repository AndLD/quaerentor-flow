import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import { ACCESS_CONTROL, AccessModule, type AccessControl } from '../access/index.js'
import { AccountsModule, SESSIONS, type Sessions } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER } from '../nest/index.js'
import { CONTENT_VISIBILITY, ContentVisibility } from './application/content-visibility.js'
import { PrismaContentVisibilityRepository } from './infrastructure/prisma-content-visibility-repository.js'
import { AdminContentController } from './interfaces/admin-content.controller.js'
import { ContentController } from './interfaces/content.controller.js'

/** The website's module (record 0002): which public content is visible (task 14.14). */
@Module({
  imports: [AccountsModule, AccessModule],
  controllers: [ContentController, AdminContentController],
  providers: [
    {
      provide: CONTENT_VISIBILITY,
      useFactory: (database: Database, sessions: Sessions, access: AccessControl, clock: Clock, logger: Logger) =>
        new ContentVisibility(new PrismaContentVisibilityRepository(database), sessions, access, clock, logger),
      inject: [DATABASE, SESSIONS, ACCESS_CONTROL, CLOCK, LOGGER]
    }
  ]
})
export class SiteModule {}
