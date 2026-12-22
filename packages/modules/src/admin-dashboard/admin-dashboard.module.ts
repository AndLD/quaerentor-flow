import { Module } from '@nestjs/common'
import type { Clock, JobQueue, Logger, Notifier, ResourceSamples } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, JOB_QUEUE, LOGGER, NOTIFIER, RESOURCE_SAMPLES, RUN_SETTINGS } from '../nest/index.js'
import { type RunSettings, saveTestLimits, testLimitsOf, withStoredTestLimits } from '../runs/index.js'
import { createServiceKeyRepository } from '../service-keys/index.js'
import { SERVICE_RESOURCES, ServiceResourcesOfAdmin } from './application/service-resources.js'
import { PrismaServiceResourcesStore } from './infrastructure/prisma-service-resources-store.js'
import { ServiceResourcesController } from './interfaces/service-resources.controller.js'
import { ADMIN_WATCH, AdminWatch } from './application/admin-watch.js'
import { DASHBOARD, Dashboard } from './application/dashboard.js'
import { RESOURCE_SAMPLER, ResourceSampler } from './application/resource-sampler.js'
import { USAGE_HISTORY, UsageHistory } from './application/usage-history.js'
import { NodeMachine } from './infrastructure/node-machine.js'
import { PrismaTopicJudgements } from '../test-mode/index.js'
import { PrismaDashboardStore } from './infrastructure/prisma-dashboard-store.js'
import { AdminWatchConsumer } from './interfaces/admin-watch.consumer.js'
import { DashboardController } from './interfaces/dashboard.controller.js'

/** The dashboard of the admin area (task 13.7). */
@Module({
  imports: [AccountsModule],
  controllers: [DashboardController, ServiceResourcesController],
  providers: [
    {
      provide: DASHBOARD,
      useFactory: (database: Database, queue: JobQueue, clock: Clock) =>
        new Dashboard(
          new PrismaDashboardStore(database),
          queue,
          new NodeMachine(),
          clock,
          new PrismaTopicJudgements(database)
        ),
      inject: [DATABASE, JOB_QUEUE, CLOCK]
    },
    {
      provide: ADMIN_WATCH,
      useFactory: (dashboard: Dashboard, notifier: Notifier, queue: JobQueue, database: Database, clock: Clock) =>
        new AdminWatch(dashboard, notifier, queue, new PrismaDashboardStore(database), clock),
      inject: [DASHBOARD, NOTIFIER, JOB_QUEUE, DATABASE, CLOCK]
    },
    AdminWatchConsumer,
    {
      provide: RESOURCE_SAMPLER,
      useFactory: (samples: ResourceSamples, database: Database, queue: JobQueue, clock: Clock, log: Logger) =>
        new ResourceSampler(samples, new PrismaDashboardStore(database), queue, new NodeMachine(), clock, log),
      inject: [RESOURCE_SAMPLES, DATABASE, JOB_QUEUE, CLOCK, LOGGER]
    },
    {
      provide: USAGE_HISTORY,
      useFactory: (samples: ResourceSamples, queue: JobQueue, clock: Clock) =>
        new UsageHistory(samples, queue, new NodeMachine(), clock),
      inject: [RESOURCE_SAMPLES, JOB_QUEUE, CLOCK]
    },
    {
      provide: SERVICE_RESOURCES,
      useFactory: (database: Database, settings: RunSettings, clock: Clock) =>
        new ServiceResourcesOfAdmin(
          createServiceKeyRepository(database),
          new PrismaServiceResourcesStore(database),
          {
            read: () => testLimitsOf(withStoredTestLimits(database, settings)),
            save: (limits, at) => saveTestLimits(database, limits, at)
          },
          clock
        ),
      inject: [DATABASE, RUN_SETTINGS, CLOCK]
    }
  ]
})
export class AdminDashboardModule {}
