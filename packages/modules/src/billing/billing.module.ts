import { randomUUID } from 'node:crypto'
import { Logger, Module } from '@nestjs/common'
import type { Clock, Notifier } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, NOTIFIER } from '../nest/index.js'
import { PlansModule, planOf, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { savePlanLimits } from '../service-defaults/index.js'
import { USER_TAG_READER, type UserTagReader, UserTagsModule } from '../user-tags/index.js'
import { BUYING_SWITCH, BuyingSwitch } from './application/buying-switch.js'
import { PAYMENT_GATEWAY, type PaymentGateway } from './application/payment-gateway.js'
import { PLAN_CATALOG, PlanCatalog } from './application/plan-catalog.js'
import { SALES_REQUESTS, SalesRequests } from './application/sales-requests.js'
import { SUBSCRIPTION_COMPARISON, SubscriptionComparison } from './application/subscription-comparison.js'
import { type BillingSettings, SUBSCRIPTIONS, Subscriptions } from './application/subscriptions.js'
import { USER_PLANS, UserPlans } from './application/user-plans.js'
import { PrismaBillingStore } from './infrastructure/prisma-billing-store.js'
import { PrismaCatalogStore } from './infrastructure/prisma-catalog-store.js'
import { PrismaSalesRequestStore } from './infrastructure/prisma-sales-request-store.js'
import { PrismaUserPlanStore } from './infrastructure/prisma-user-plan-store.js'
import { BILLING_JOBS, BillingJobs } from './interfaces/billing.consumer.js'
import { BillingController } from './interfaces/billing.controller.js'
import { AdminComparisonController } from './interfaces/comparison-admin.controller.js'
import { AdminBuyingController } from './interfaces/buying-admin.controller.js'
import { AdminPlansController } from './interfaces/plans-admin.controller.js'
import { PublicPlansController } from './interfaces/public-plans.controller.js'
import { SalesAdminController } from './interfaces/sales-admin.controller.js'
import { WEBHOOK_WARNINGS, WebhookController } from './interfaces/webhook.controller.js'

/** The token of the settings of the billing that the composition root gives: where the buyer comes back to. */
export const BILLING_SETTINGS = Symbol('BillingSettings')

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

/** The switch of buying over the store and the tags of the users (task 17.3). */
export const createBuyingSwitch = (database: Database, tags: UserTagReader, clock: Clock): BuyingSwitch =>
  new BuyingSwitch(new PrismaBillingStore(database), tags, clock)

/** The subscriptions over the store, the gateway, the catalog and the switch (task 17.3). */
export const createSubscriptions = (
  database: Database,
  gateway: PaymentGateway,
  catalog: PlanCatalog,
  buying: BuyingSwitch,
  settings: BillingSettings,
  clock: Clock
): Subscriptions =>
  new Subscriptions(
    new PrismaBillingStore(database),
    gateway,
    catalog,
    buying,
    settings,
    clock,
    randomUUID,
    new Logger(Subscriptions.name)
  )

/** The daily comparison of the subscriptions with the gateway's over the store, the gateway and the handlers of the webhook (task 17.12). */
export const createSubscriptionComparison = (
  database: Database,
  gateway: PaymentGateway,
  subscriptions: Subscriptions,
  notifier: Notifier,
  clock: Clock
): SubscriptionComparison =>
  new SubscriptionComparison(
    new PrismaBillingStore(database),
    gateway,
    subscriptions,
    notifier,
    clock,
    new Logger(SubscriptionComparison.name)
  )

/**
 * Billing (phase 17): the catalog of the plans and their prices, the website's list of them, the admin area's pages, and the subscriptions taken
 * through the gateway with its webhook and the switch of buying. The gateway is the one port of the module; the composition root gives it
 * (`PAYMENT_GATEWAY`), and a deployment that has none set gets `NoPaymentGateway`, which sells nothing (record 0009).
 */
@Module({
  imports: [AccountsModule, PlansModule, UserTagsModule],
  controllers: [
    PublicPlansController,
    AdminPlansController,
    SalesAdminController,
    BillingController,
    WebhookController,
    AdminBuyingController,
    AdminComparisonController
  ],
  providers: [
    {
      provide: PLAN_CATALOG,
      useFactory: createPlanCatalog,
      inject: [DATABASE, USER_LIMITS, PAYMENT_GATEWAY, CLOCK]
    },
    { provide: BUYING_SWITCH, useFactory: createBuyingSwitch, inject: [DATABASE, USER_TAG_READER, CLOCK] },
    {
      provide: SUBSCRIPTIONS,
      useFactory: createSubscriptions,
      inject: [DATABASE, PAYMENT_GATEWAY, PLAN_CATALOG, BUYING_SWITCH, BILLING_SETTINGS, CLOCK]
    },
    {
      provide: SUBSCRIPTION_COMPARISON,
      useFactory: createSubscriptionComparison,
      inject: [DATABASE, PAYMENT_GATEWAY, SUBSCRIPTIONS, NOTIFIER, CLOCK]
    },
    { provide: WEBHOOK_WARNINGS, useFactory: () => new Logger(WebhookController.name) },
    { provide: BILLING_JOBS, useClass: BillingJobs },
    {
      provide: SALES_REQUESTS,
      useFactory: (database: Database, clock: Clock): SalesRequests =>
        new SalesRequests(new PrismaSalesRequestStore(database), clock, randomUUID),
      inject: [DATABASE, CLOCK]
    },
    {
      provide: USER_PLANS,
      useFactory: (database: Database, catalog: PlanCatalog): UserPlans =>
        new UserPlans(new PrismaUserPlanStore(database), catalog),
      inject: [DATABASE, PLAN_CATALOG]
    }
  ],
  exports: [PLAN_CATALOG, SUBSCRIPTIONS, BILLING_JOBS, SALES_REQUESTS, USER_PLANS]
})
export class BillingModule {}
