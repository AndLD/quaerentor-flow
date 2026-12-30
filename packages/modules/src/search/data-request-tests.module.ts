import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { DATA_REQUEST_TESTS, DataRequestTests, testsPerDayOf } from './application/data-request-tests.js'
import { OUTSIDE_DOOR, type OutsideDoor } from './application/outside-door.js'
import { OutsideRequests, PERSON_TURN_WAIT_MS } from './application/outside-requests.js'
import { createUserLimits } from '../plans/index.js'
import { DataRequestsModule } from './data-requests.module.js'
import { HtmlPageReader } from './infrastructure/data-requests/html-page-reader.js'
import { PrismaDataRequestTestRepository } from './infrastructure/data-requests/prisma-data-request-test-repository.js'
import { OutsideDoorModule } from './outside-door.module.js'

export { REQUESTS_OVER } from './data-requests.module.js'

/** The users' data requests under their guards, with the daily limit of their tests (11.10): the API's and the runner's. */
@Module({
  imports: [DataRequestsModule, OutsideDoorModule],
  providers: [
    {
      // A person waits for a test: it goes through the door as the runs' requests do, but is tried once and told at once when its source is busy
      provide: DATA_REQUEST_TESTS,
      useFactory: (door: OutsideDoor, database: Database, clock: Clock) =>
        new DataRequestTests(
          new OutsideRequests(door, new HtmlPageReader(), { maxWaitMs: PERSON_TURN_WAIT_MS, maxTries: 1 }),
          new PrismaDataRequestTestRepository(database, randomUUID),
          testsPerDayOf(createUserLimits(database, clock)),
          clock
        ),
      inject: [OUTSIDE_DOOR, DATABASE, CLOCK]
    }
  ],
  exports: [DataRequestsModule, DATA_REQUEST_TESTS]
})
export class DataRequestTestsModule {}
