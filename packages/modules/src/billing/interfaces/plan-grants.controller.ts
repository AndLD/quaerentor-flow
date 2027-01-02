import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  type HttpException,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type GivePlanGrant,
  givePlanGrantSchema,
  PERMISSION,
  type PlanGrant,
  type UserPlanGrants
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { CurrentUser, type User } from '../../accounts/index.js'
import { Audited, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  GRANT_FAILURE,
  type GrantFailure,
  type GrantsOfUser,
  PLAN_GRANTS,
  type PlanGrants,
  type StoredGrant
} from '../application/plan-grants.js'

const grantOf = (grant: StoredGrant): PlanGrant => ({
  id: grant.id,
  plan: grant.planId,
  startsAt: grant.startsAt.toISOString(),
  endsAt: grant.endsAt?.toISOString() ?? null,
  endedAt: grant.endedAt?.toISOString() ?? null,
  endReason: grant.endReason
})

const answerOf = ({ plan, inForce, history }: GrantsOfUser): UserPlanGrants => ({
  plan,
  inForce: inForce === null ? null : grantOf(inForce),
  history: history.map(grantOf)
})

/** The refusal as the routes tell it. */
function refusalOf(failure: GrantFailure): HttpException {
  switch (failure) {
    case GRANT_FAILURE.NoSuchPlan:
      return new NotFoundException('No such plan')
    case GRANT_FAILURE.NoSuchUser:
      return new NotFoundException('No such user')
    case GRANT_FAILURE.NoGrant:
      return new NotFoundException('No plan given to this user is in force')
    case GRANT_FAILURE.FreePlan:
      return new ConflictException({
        code: API_ERROR_CODE.PlanGrantFreePlan,
        message: 'The Free plan is what every user has: giving it gives nothing'
      })
    case GRANT_FAILURE.EndPast:
      return new ConflictException({
        code: API_ERROR_CODE.PlanGrantEndPast,
        message: 'The end of a plan given must be in the future'
      })
    case GRANT_FAILURE.AlreadyPaying:
      return new ConflictException({
        code: API_ERROR_CODE.PlanGrantAlreadyPaying,
        message: 'The user pays for a plan as big as this one, or would lose what they pay for'
      })
  }
}

function resolved(result: Result<GrantsOfUser, GrantFailure>): UserPlanGrants {
  if (!result.ok) throw refusalOf(result.error)
  return answerOf(result.value)
}

/**
 * The free subscription (task 17.6): `plans.manage` gives a user a plan for nothing, with an end or without, reads what was given and takes it back.
 * A gift and a taking back are lines of the audit log; the end that comes by itself is written on the gift and ended by the job of the billing.
 */
@Controller('admin/users/:userId/plan-grants')
@Requires(PERMISSION.PlansManage)
export class PlanGrantsController {
  constructor(@Inject(PLAN_GRANTS) private readonly grants: PlanGrants) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('userId', new ParseUUIDPipe()) userId: string): Answer<UserPlanGrants> {
    return this.grants.of(userId).then(resolved)
  }

  @Post()
  @Audited(AUDIT_ACTION.UserPlanGive, ({ params, body }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: { ...(body as GivePlanGrant) }
  }))
  give(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(givePlanGrantSchema)) { plan, endsAt }: GivePlanGrant,
    @CurrentUser() admin: User
  ): Answer<UserPlanGrants> {
    return this.grants
      .give(userId, { planId: plan, endsAt: endsAt === null ? null : new Date(endsAt) }, admin.id)
      .then(resolved)
  }

  @Delete(':grantId')
  @Audited(AUDIT_ACTION.UserPlanTakeBack, ({ params }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: { grantId: params['grantId'] ?? null }
  }))
  takeBack(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Param('grantId', new ParseUUIDPipe()) grantId: string
  ): Answer<UserPlanGrants> {
    return this.grants.takeBack(userId, grantId).then(resolved)
  }
}
