import { Module } from '@nestjs/common'
import { AccountsModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { DATABASE } from '../nest/index.js'
import { PublishingModule, RUN_REPORTS, type RunReports } from '../publishing/index.js'
import { RUNS, type Runs, RunsModule } from '../runs/index.js'
import { BOT_ADMIN, BotAdmin } from './application/bot-admin.js'
import { PrismaBotAdminStore } from './infrastructure/prisma-bot-admin-store.js'
import { AdminBotsController } from './interfaces/admin-bots.controller.js'

/** The bots and the runs of every user in the admin area (task 13.4): their list, their pages, and pause, resume and run now. */
@Module({
  imports: [AccountsModule, BotsModule, PublishingModule, RunsModule],
  controllers: [AdminBotsController],
  providers: [
    {
      provide: BOT_ADMIN,
      useFactory: (database: Database, bots: Bots, runs: Runs, reports: RunReports) =>
        new BotAdmin(new PrismaBotAdminStore(database), bots, runs, reports),
      inject: [DATABASE, BOTS, RUNS, RUN_REPORTS]
    }
  ]
})
export class AdminBotsModule {}
