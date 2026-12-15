import { Controller, Get, Inject, UseGuards } from '@nestjs/common'
import type { Usage } from '@quaerentor/contracts'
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
