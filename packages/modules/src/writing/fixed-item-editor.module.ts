import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import { CLOCK } from '../nest/index.js'
import {
  DATA_REQUEST_TESTS,
  DATA_REQUESTS,
  type DataRequests,
  type DataRequestTests,
  DataRequestTestsModule
} from '../search/index.js'
import { FIXED_ITEM_TESTS, FixedItemTests } from './application/fixed-items/test-fixed-item.js'
import { FixedItemTestsController } from './interfaces/fixed-item-tests.controller.js'

/** The API's part of the fixed items: the test of the editor of their requests (12.14). */
@Module({
  imports: [AccountsModule, BotsModule, DataRequestTestsModule],
  controllers: [FixedItemTestsController],
  providers: [
    {
      provide: FIXED_ITEM_TESTS,
      useFactory: (bots: Bots, tests: DataRequestTests, requests: DataRequests, clock: Clock) =>
        new FixedItemTests(bots, tests, (html, selector) => requests.textAt(html, selector), clock),
      inject: [BOTS, DATA_REQUEST_TESTS, DATA_REQUESTS, CLOCK]
    }
  ]
})
export class FixedItemEditorModule {}
