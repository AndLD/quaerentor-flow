import {
  BadGatewayException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Put
} from '@nestjs/common'
import {
  type AdminPlan,
  type AdminPlans,
  AUDIT_ACTION,
  AUDIT_TARGET,
  type ChangePlan,
  changePlanSchema,
  type DefaultsChanged,
  PERMISSION,
  type PlanChanged,
  type PlanLimits,
  planLimitsSchema,
  type PlanOrder,
  planOrderSchema,
  type SetPlanPrices,
  setPlanPricesSchema
} from '@quaerentor/contracts'
import type { Result } from '@quaerentor/kernel'
import { Audited, Requires } from '../../access/index.js'
import { CurrentUser, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { CATALOG_FAILURE, type CatalogFailure, PLAN_CATALOG, type PlanCatalog } from '../application/plan-catalog.js'

const CHANGED: DefaultsChanged = { changed: true }

/** The refusal as the route tells it. */
function refusalOf(failure: CatalogFailure): HttpException {
  switch (failure) {
    case CATALOG_FAILURE.NotFound:
      return new NotFoundException('No such plan')
    case CATALOG_FAILURE.FreePlan:
      return new ConflictException('The free plan has no price to set')
    case CATALOG_FAILURE.GatewayRefused:
      return new BadGatewayException('The payment gateway did not make the price; nothing was changed')
    case CATALOG_FAILURE.WrongOrder:
      return new ConflictException('The order must name each plan once')
  }
}

/** The answer of a change of one plan, or its refusal. */
function answerOf(result: Result<AdminPlan, CatalogFailure>): PlanChanged {
  if (!result.ok) throw refusalOf(result.error)
  return { plan: result.value }
}

/** The plans in the admin area (task 17.2): `plans.manage` reads and changes them, and each change is a line of the audit log. */
@Controller('admin')
@Requires(PERMISSION.PlansManage)
export class AdminPlansController {
  constructor(@Inject(PLAN_CATALOG) private readonly catalog: PlanCatalog) {}

  @Get('plans')
  @Header('Cache-Control', 'no-store')
  list(): Answer<AdminPlans> {
    return this.catalog.listForAdmin()
  }

  @Put('plans-order')
  @Audited(AUDIT_ACTION.PlanOrder, ({ body }) => ({
    type: AUDIT_TARGET.Plan,
    id: null,
    change: { ...(body as PlanOrder) }
  }))
  async reorder(@Body(new ZodValidationPipe(planOrderSchema)) order: PlanOrder): Promise<AdminPlans> {
    const result = await this.catalog.reorder(order.ids)
    if (!result.ok) throw refusalOf(result.error)
    return result.value
  }

  @Put('plans/:planId')
  @Audited(AUDIT_ACTION.PlanChange, ({ params, body }) => ({
    type: AUDIT_TARGET.Plan,
    id: params['planId'] ?? null,
    change: { ...(body as ChangePlan) }
  }))
  async change(
    @Param('planId') planId: string,
    @Body(new ZodValidationPipe(changePlanSchema)) change: ChangePlan
  ): Promise<PlanChanged> {
    return answerOf(await this.catalog.change(planId, change))
  }

  @Put('plans/:planId/prices')
  @Audited(AUDIT_ACTION.PlanPrices, ({ params, body }) => ({
    type: AUDIT_TARGET.Plan,
    id: params['planId'] ?? null,
    change: { ...(body as SetPlanPrices) }
  }))
  async setPrices(
    @Param('planId') planId: string,
    @Body(new ZodValidationPipe(setPlanPricesSchema)) prices: SetPlanPrices,
    @CurrentUser() admin: User
  ): Promise<PlanChanged> {
    return answerOf(await this.catalog.setPrices(planId, prices, admin.id))
  }

  @Put('plans/:planId/limits')
  @Audited(AUDIT_ACTION.DefaultsPlanLimits, ({ params, body }) => ({
    type: AUDIT_TARGET.Defaults,
    id: `plan:${params['planId'] ?? ''}`,
    change: { ...(body as PlanLimits) }
  }))
  async changeLimits(
    @Param('planId') planId: string,
    @Body(new ZodValidationPipe(planLimitsSchema)) limits: PlanLimits
  ): Promise<DefaultsChanged> {
    answerOf(await this.catalog.changeLimits(planId, limits))
    return CHANGED
  }
}
