import { randomUUID } from 'node:crypto'
import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { PlansModule, planOf, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { savePlanLimits } from '../service-defaults/index.js'
import { PAYMENT_GATEWAY, type PaymentGateway } from './application/payment-gateway.js'
import { PLAN_CATALOG, PlanCatalog } from './application/plan-catalog.js'
import { NoPaymentGateway } from './infrastructure/no-payment-gateway.js'
import { PrismaCatalogStore } from './infrastructure/prisma-catalog-store.js'
import { AdminPlansController } from './interfaces/plans-admin.controller.js'
import { PublicPlansController } from './interfaces/public-plans.controller.js'

/** The catalog of the plans over a store and a gateway (task 17.2). */
export const createPlanCatalog = (
  database: Database,
  limits: UserLimits,
  gateway: PaymentGateway,
  clock: Clock
): PlanCatalog =>
  new PlanCatalog(
    new PrismaCatalogStore(database),
    gateway,
    { limitsOfPlan: (plan) => limits.limitsOfPlan(planOf(plan)) },
    clock,
    randomUUID,
    (plan, planLimits, at) => savePlanLimits(database, plan, planLimits, at)
  )

/**
 * Billing (phase 17): the catalog of the plans and their prices, the website's list of them, and the admin area's page. The gateway is the one port of
 * the module; a deployment that has none set gets `NoPaymentGateway`, and the prices then wait for one (record 0009).
 */
@Module({
  imports: [AccountsModule, PlansModule],
  controllers: [PublicPlansController, AdminPlansController],
  providers: [
    { provide: PAYMENT_GATEWAY, useFactory: (): PaymentGateway => new NoPaymentGateway() },
    {
      provide: PLAN_CATALOG,
      useFactory: createPlanCatalog,
      inject: [DATABASE, USER_LIMITS, PAYMENT_GATEWAY, CLOCK]
    }
  ],
  exports: [PLAN_CATALOG, PAYMENT_GATEWAY]
})
export class BillingModule {}
