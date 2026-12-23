import { Module } from '@nestjs/common'
import type { Clock, Logger } from '@quaerentor/kernel'
import { ACCESS_CONTROL, AccessModule, type AccessControl } from '../access/index.js'
import { AccountsModule, FILE_STORAGE, type FileStorage, SESSIONS, type Sessions } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER } from '../nest/index.js'
import { CONTENT_VISIBILITY, ContentVisibility } from './application/content-visibility.js'
import { SITE_CONTENT, SiteContent } from './application/site-content.js'
import { PrismaContentVisibilityRepository } from './infrastructure/prisma-content-visibility-repository.js'
import { PrismaSiteDocuments } from './infrastructure/prisma-site-documents.js'
import { AdminContentController } from './interfaces/admin-content.controller.js'
import { AdminSiteContentController } from './interfaces/admin-site-content.controller.js'
import { ContentController } from './interfaces/content.controller.js'
import { SiteWordsController } from './interfaces/site-words.controller.js'

/** The website's module (record 0002): which public content is visible (task 14.14), and the words an admin edits (task 14.10). */
@Module({
  imports: [AccountsModule, AccessModule],
  controllers: [ContentController, AdminContentController, SiteWordsController, AdminSiteContentController],
  providers: [
    {
      provide: CONTENT_VISIBILITY,
      useFactory: (database: Database, sessions: Sessions, access: AccessControl, clock: Clock, logger: Logger) =>
        new ContentVisibility(new PrismaContentVisibilityRepository(database), sessions, access, clock, logger),
      inject: [DATABASE, SESSIONS, ACCESS_CONTROL, CLOCK, LOGGER]
    },
    {
      provide: SITE_CONTENT,
      useFactory: (
        database: Database,
        files: FileStorage,
        visibility: ContentVisibility,
        clock: Clock,
        logger: Logger
      ) => new SiteContent(new PrismaSiteDocuments(database), files, visibility, clock, logger),
      inject: [DATABASE, FILE_STORAGE, CONTENT_VISIBILITY, CLOCK, LOGGER]
    }
  ]
})
export class SiteModule {}
