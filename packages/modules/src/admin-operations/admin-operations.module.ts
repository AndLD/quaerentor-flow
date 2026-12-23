import { Module } from '@nestjs/common'
import type { JobQueue } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { DATABASE, JOB_QUEUE } from '../nest/index.js'
import { FAILED_JOBS, FailedJobs } from './application/failed-jobs.js'
import { RUNNER_GROUPS, RunnerGroups } from './application/runner-groups.js'
import { PrismaRunnerStore } from './infrastructure/prisma-runner-store.js'
import { OperationsController } from './interfaces/operations.controller.js'

/** The queues and the runner groups of the admin area (task 13.12). */
@Module({
  imports: [AccountsModule, BotsModule],
  controllers: [OperationsController],
  providers: [
    {
      provide: FAILED_JOBS,
      useFactory: (database: Database, queue: JobQueue) => new FailedJobs(new PrismaRunnerStore(database), queue),
      inject: [DATABASE, JOB_QUEUE]
    },
    {
      provide: RUNNER_GROUPS,
      useFactory: (database: Database, queue: JobQueue, bots: Bots) =>
        new RunnerGroups(new PrismaRunnerStore(database), queue, bots),
      inject: [DATABASE, JOB_QUEUE, BOTS]
    }
  ]
})
export class AdminOperationsModule {}
