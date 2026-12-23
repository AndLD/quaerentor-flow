import { Controller, Get, Inject, UseGuards } from '@nestjs/common'
import type { Plans, Usage } from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import type { Answer } from '../../nest/index.js'
import { USER_LIMITS, type UserLimits } from '../application/user-limits.js'

/** The signed-in user's limits and what they use of them (the route `getLimits` of the contracts). */
@Controller('account/limits')
@UseGuards(SignedIn)
export class PlansController {
  constructor(@Inject(USER_LIMITS) private readonly limits: UserLimits) {}

  @Get()
  read(@CurrentUser() user: User): Answer<Usage> {
    return this.limits.usageOf(user.id)
  }
}

/** The plans of the service with their limits (the route `listPlans`), open to everyone: the website's plans page shows what holds now. */
@Controller('plans')
export class PublicPlansController {
  constructor(@Inject(USER_LIMITS) private readonly limits: UserLimits) {}

  @Get()
  list(): Answer<Plans> {
    return this.limits.plans().then((plans) => ({ plans }))
  }
}
