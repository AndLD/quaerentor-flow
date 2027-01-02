import {
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  type HttpException,
  Inject,
  Post,
  UseGuards
} from '@nestjs/common'
import { API_ERROR_CODE, type MyTrial } from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer } from '../../nest/index.js'
import { TRIAL_REFUSAL, TRIALS, type TrialRefusal, type Trials } from '../application/trials.js'

/** The refusal as the route tells it. */
function refusalOf(refusal: TrialRefusal): HttpException {
  switch (refusal) {
    case TRIAL_REFUSAL.BuyingClosed:
      return new ForbiddenException({
        code: API_ERROR_CODE.BuyingClosed,
        message: 'Buying is not open for this account, so no trial begins'
      })
    case TRIAL_REFUSAL.Used:
      return new ConflictException({ code: API_ERROR_CODE.TrialUsed, message: 'The account had its trial already' })
    case TRIAL_REFUSAL.Running:
      return new ConflictException({ code: API_ERROR_CODE.TrialRunning, message: 'A trial of the account is running' })
    case TRIAL_REFUSAL.Covered:
      return new ConflictException({
        code: API_ERROR_CODE.TrialCovered,
        message: 'The account holds the plan of the trial or a bigger one'
      })
  }
}

/** The trial begun, or its refusal as the routes tell it. */
export function trialAnswerOf<T>(result: Result<T, TrialRefusal>): T {
  if (!result.ok) throw refusalOf(result.error)
  return result.value
}

/** The trial of the signed-in user (task 17.4): where they stand with it, and its start by a press. */
@Controller('billing/trial')
@UseGuards(SignedIn)
export class TrialController {
  constructor(@Inject(TRIALS) private readonly trials: Trials) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  mine(@CurrentUser() user: User): Answer<MyTrial> {
    return this.trials.mine(user.id)
  }

  @Post()
  @HttpCode(200)
  start(@CurrentUser() user: User): Answer<MyTrial> {
    return this.trials.start(user.id).then(trialAnswerOf)
  }
}
