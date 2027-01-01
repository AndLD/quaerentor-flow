import { Body, Controller, Get, Header, Inject, Put, UnprocessableEntityException, UseGuards } from '@nestjs/common'
import { API_ERROR_CODE, type PlanChoice, type SavePlanChoice, savePlanChoiceSchema } from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { PLAN_CHOICES, type PlanChoices } from '../application/plan-choices.js'

/** What a user keeps active after their plan shrank (task 17.9): what the page shows, and the choice it saves. */
@Controller('billing/plan-choice')
@UseGuards(SignedIn)
export class PlanChoiceController {
  constructor(@Inject(PLAN_CHOICES) private readonly choices: PlanChoices) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  mine(@CurrentUser() user: User): Answer<PlanChoice> {
    return this.choices.mine(user.id)
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  save(
    @Body(new ZodValidationPipe(savePlanChoiceSchema)) save: SavePlanChoice,
    @CurrentUser() user: User
  ): Answer<PlanChoice> {
    return this.choices.save(user.id, save).then((result) => {
      if (!result.ok)
        throw new UnprocessableEntityException({ code: API_ERROR_CODE.PlanChoiceRefused, message: result.error })
      return result.value
    })
  }
}
