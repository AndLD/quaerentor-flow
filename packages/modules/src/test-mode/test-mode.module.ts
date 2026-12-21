import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { RUNS, type Runs, RunsModule } from '../runs/index.js'
import { createServiceKeyRoom } from '../service-keys/index.js'
import { TEST_MODE, TestMode } from './application/test-mode.js'
import { PrismaTestModeRepository } from './infrastructure/prisma-test-mode-repository.js'
import { TestModeController } from './interfaces/test-mode.controller.js'

/** The API's part of the test mode (record 0013): who may run a test, and the start of one. */
@Module({
  imports: [AccountsModule, RunsModule],
  controllers: [TestModeController],
  providers: [
    {
      provide: TEST_MODE,
      useFactory: (database: Database, runs: Runs, clock: Clock) =>
        new TestMode(new PrismaTestModeRepository(database), runs, createServiceKeyRoom(database, clock), clock),
      inject: [DATABASE, RUNS, CLOCK]
    }
  ]
})
export class TestModeModule {}
