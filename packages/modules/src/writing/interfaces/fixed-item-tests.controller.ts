import { BOT_NEED, BotHolder, BotNeeds, type BotHolding } from '../../bot-access/index.js'
import {
  type FixedItemTest,
  type FixedItemTestResult,
  fixedItemTestSchema,
  API_ERROR_CODE
} from '@quaerentor/contracts'
import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  UseGuards
} from '@nestjs/common'
import { SignedIn } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  FIXED_ITEM_TEST_FAILURE,
  FIXED_ITEM_TESTS,
  type FixedItemTests
} from '../application/fixed-items/test-fixed-item.js'

/** The test of the editor of the requests (12.14). */
@Controller('bots')
@UseGuards(SignedIn)
export class FixedItemTestsController {
  constructor(@Inject(FIXED_ITEM_TESTS) private readonly tests: FixedItemTests) {}

  @Post(':botId/fixed-item-tests')
  @BotNeeds(BOT_NEED.Edit)
  @HttpCode(200)
  test(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(fixedItemTestSchema)) body: FixedItemTest
  ): Answer<FixedItemTestResult> {
    return this.tests.test(owner, botId, body).then((result) => {
      if (result.ok) return result.value
      if (result.error === FIXED_ITEM_TEST_FAILURE.NotFound) throw new NotFoundException('No such bot')
      throw new HttpException(
        { code: API_ERROR_CODE.DataRequestTestLimit, message: 'The day allows no more tests of data requests' },
        HttpStatus.TOO_MANY_REQUESTS
      )
    })
  }
}
