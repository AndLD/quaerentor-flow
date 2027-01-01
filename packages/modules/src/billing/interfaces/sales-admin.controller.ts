import {
  Controller,
  Delete,
  Get,
  Header,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Put,
  Body,
  ParseUUIDPipe
} from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  type GiveUserPlan,
  giveUserPlanSchema,
  PERMISSION,
  type SalesRequests as SalesRequestsAnswer,
  type UserPlanGiven
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { SALES_REQUESTS, type SalesRequests } from '../application/sales-requests.js'
import { USER_PLAN_FAILURE, USER_PLANS, type UserPlans } from '../application/user-plans.js'

/**
 * The requests of "Contact sales" and the plan an admin gives a user (task 17.10): `plans.manage` reads and deletes the requests and gives a plan, and each
 * deletion and each gift is a line of the audit log. The entry of a deletion names the request's id and none of the words that a visitor wrote.
 */
@Controller('admin')
@Requires(PERMISSION.PlansManage)
export class SalesAdminController {
  constructor(
    @Inject(SALES_REQUESTS) private readonly requests: SalesRequests,
    @Inject(USER_PLANS) private readonly plans: UserPlans
  ) {}

  @Get('sales-requests')
  @Header('Cache-Control', 'no-store')
  list(): Promise<SalesRequestsAnswer> {
    return this.requests.waiting().then((requests) => ({ requests: [...requests] }))
  }

  @Delete('sales-requests/:requestId')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.SalesRequestDelete, ({ params }) => ({
    type: AUDIT_TARGET.SalesRequest,
    id: params['requestId'] ?? null,
    change: {}
  }))
  delete(@Param('requestId', new ParseUUIDPipe()) requestId: string): Promise<SalesRequestsAnswer> {
    return this.requests.delete(requestId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such request')
      return { requests: [...result.value] }
    })
  }

  @Put('users/:userId/plan')
  @Audited(AUDIT_ACTION.UserPlanGive, ({ params, body }) => ({
    type: AUDIT_TARGET.User,
    id: params['userId'] ?? null,
    change: { ...(body as GiveUserPlan) }
  }))
  give(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(giveUserPlanSchema)) { plan }: GiveUserPlan
  ): Answer<UserPlanGiven> {
    return this.plans.give(userId, plan).then((result) => {
      if (result.ok) return { plan: result.value }
      throw new HttpException(result.error === USER_PLAN_FAILURE.NoSuchPlan ? 'No such plan' : 'No such user', 404)
    })
  }
}
