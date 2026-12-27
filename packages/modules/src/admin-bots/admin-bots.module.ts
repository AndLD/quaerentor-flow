import { Module } from '@nestjs/common'
import { AUDIT_LOG, AccessModule, type AuditLog } from '../access/index.js'
import { AccountsModule } from '../accounts/index.js'
import { BOT_INVITATIONS, type BotInvitations, BotInvitationsModule } from '../bot-invitations/index.js'
import { BOT_HISTORY, type BotHistory, BOTS, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import type { Clock, JobQueue } from '@quaerentor/kernel'
import { CLOCK, DATABASE, JOB_QUEUE } from '../nest/index.js'
import {
  POST_STATISTICS,
  PUBLICATIONS,
  type PostStatistics,
  type Publications,
  PublishingModule,
  RUN_ERASER,
  RUN_REPORTS,
  type RunEraser,
  type RunReports
} from '../publishing/index.js'
import { RUNS, type Runs, RunsModule } from '../runs/index.js'
import { ADMIN_BOT_HISTORY, AdminBotHistory } from './application/admin-bot-history.js'
import { BOT_ADMIN, BotAdmin } from './application/bot-admin.js'
import { ADMIN_POSTS, AdminPosts } from './application/admin-posts.js'
import { RunClearing } from './application/run-clearing.js'
import { PrismaAdminPostStore } from './infrastructure/prisma-admin-post-store.js'
import { PrismaBotAdminStore } from './infrastructure/prisma-bot-admin-store.js'
import { ADMIN_GUESTS, AdminGuests } from './application/admin-guests.js'
import { PrismaAdminGuestStore } from './infrastructure/prisma-admin-guest-store.js'
import { AdminGuestsController } from './interfaces/admin-guests.controller.js'
import { AdminBotsController } from './interfaces/admin-bots.controller.js'
import { AdminPostsController } from './interfaces/admin-posts.controller.js'

/**
 * The bots, the runs and the posts of every user in the admin area (tasks 13.4 and 13.5): their lists and pages, pause, resume and run now,
 * and a post's take-down, resend and statistics.
 */
@Module({
  imports: [AccessModule, AccountsModule, BotsModule, BotInvitationsModule, PublishingModule, RunsModule],
  controllers: [AdminBotsController, AdminPostsController, AdminGuestsController],
  providers: [
    {
      provide: BOT_ADMIN,
      useFactory: (
        database: Database,
        bots: Bots,
        runs: Runs,
        reports: RunReports,
        eraser: RunEraser,
        queue: JobQueue,
        clock: Clock
      ) =>
        new BotAdmin(
          new PrismaBotAdminStore(database),
          bots,
          runs,
          reports,
          new RunClearing(runs, bots, reports, eraser, queue, clock)
        ),
      inject: [DATABASE, BOTS, RUNS, RUN_REPORTS, RUN_ERASER, JOB_QUEUE, CLOCK]
    },
    {
      provide: ADMIN_BOT_HISTORY,
      useFactory: (history: BotHistory, log: AuditLog) => new AdminBotHistory(history, log),
      inject: [BOT_HISTORY, AUDIT_LOG]
    },
    {
      provide: ADMIN_GUESTS,
      useFactory: (database: Database, invitations: BotInvitations) =>
        new AdminGuests(new PrismaAdminGuestStore(database), (botId, userId) => invitations.remove(botId, userId)),
      inject: [DATABASE, BOT_INVITATIONS]
    },
    {
      provide: ADMIN_POSTS,
      useFactory: (database: Database, publications: Publications, statistics: PostStatistics) =>
        new AdminPosts(new PrismaAdminPostStore(database), publications, statistics),
      inject: [DATABASE, PUBLICATIONS, POST_STATISTICS]
    }
  ]
})
export class AdminBotsModule {}
