import { randomUUID } from 'node:crypto'
import { Logger, Module } from '@nestjs/common'
import type { Clock, Logger as AppLogger, Notifier } from '@quaerentor/kernel'
import { ACCESS_CONTROL, type AccessControl, AccessModule } from '../access/index.js'
import { AccountsModule } from '../accounts/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import { GuestRoom, PrismaInvitationStore } from '../bot-invitations/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE, LOGGER, NOTIFIER } from '../nest/index.js'
import { PlansModule, planOf, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { savePlanLimits } from '../service-defaults/index.js'
import { USER_TAG_READER, type UserTagReader, UserTagsModule } from '../user-tags/index.js'
import { ADMIN_BILLING, AdminBilling } from './application/admin-billing.js'
import { BillingNotices, NO_NOTICES } from './application/billing-notices.js'
import { BUYING_SWITCH, BuyingSwitch } from './application/buying-switch.js'
import { PAYMENT_MODE, PERMISSION } from '@quaerentor/contracts'
import {
  NO_GATEWAY,
  PAYMENT_GATEWAY,
  type PaymentGateway,
  TEST_PAYMENT_GATEWAY
} from './application/payment-gateway.js'
import { PLAN_CATALOG, PlanCatalog } from './application/plan-catalog.js'
import { PROMO_CODES, PromoCodes } from './application/promo-codes.js'
import { SALES_REQUESTS, SalesRequests } from './application/sales-requests.js'
import {
  type ComparisonTell,
  SUBSCRIPTION_COMPARISON,
  SubscriptionComparison,
  TEST_SUBSCRIPTION_COMPARISON
} from './application/subscription-comparison.js'
import {
  type BillingSettings,
  type StoreSettings,
  SUBSCRIPTIONS,
  Subscriptions,
  TEST_SUBSCRIPTIONS
} from './application/subscriptions.js'
import { TEST_PAYMENTS, TestPayments } from './application/test-payments.js'
import { PLAN_GRANTS, PlanGrants } from './application/plan-grants.js'
import { PrismaAdminBillingStore } from './infrastructure/prisma-admin-billing-store.js'
import { afterTrialEnd, PLAN_CHOICES, PlanChoices, reportedTo } from './application/plan-choices.js'
import { TRIALS, Trials } from './application/trials.js'
import type { BillingScope } from './application/billing-store.js'
import { PrismaBillingStore } from './infrastructure/prisma-billing-store.js'
import { PrismaCatalogStore } from './infrastructure/prisma-catalog-store.js'
import { PrismaPromoStore } from './infrastructure/prisma-promo-store.js'
import { PrismaSalesRequestStore } from './infrastructure/prisma-sales-request-store.js'
import { PrismaPlanGrantStore } from './infrastructure/prisma-plan-grant-store.js'
import { PrismaPlanChoiceStore } from './infrastructure/prisma-plan-choice-store.js'
import { PrismaTrialStore } from './infrastructure/prisma-trial-store.js'
import { BILLING_JOB_WARNINGS, BILLING_JOBS, BillingJobs } from './interfaces/billing.consumer.js'
import { BillingController } from './interfaces/billing.controller.js'
import { BillingAdminController } from './interfaces/billing-admin.controller.js'
import { AdminComparisonController } from './interfaces/comparison-admin.controller.js'
import { AdminBuyingController } from './interfaces/buying-admin.controller.js'
import { TrialController } from './interfaces/trial.controller.js'
import { AdminTrialController } from './interfaces/trial-admin.controller.js'
import { AdminPlansController } from './interfaces/plans-admin.controller.js'
import { AdminPromoCodesController } from './interfaces/promo-admin.controller.js'
import { PromoController } from './interfaces/promo.controller.js'
import { PlanChoiceController } from './interfaces/plan-choice.controller.js'
import { PlanGrantsController } from './interfaces/plan-grants.controller.js'
import { PublicPlansController } from './interfaces/public-plans.controller.js'
import { SalesAdminController } from './interfaces/sales-admin.controller.js'
import { WEBHOOK_WARNINGS, WebhookController } from './interfaces/webhook.controller.js'
import { TestPaymentsController } from './interfaces/test-payments.controller.js'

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

/** The part of the store that the subscriptions of a gateway's store read: its gateway and its mode (17.15). */
const scopeOf = (gateway: PaymentGateway, mode: StoreSettings['mode']): BillingScope => ({
  gateway: gateway.name,
  mode
})

/** The switch of buying over the store and the tags of the users (task 17.3); closed whatever it says with no live store (17.15). */
export const createBuyingSwitch = (
  database: Database,
  tags: UserTagReader,
  clock: Clock,
  live: PaymentGateway
): BuyingSwitch =>
  new BuyingSwitch(
    new PrismaBillingStore(database, scopeOf(live, PAYMENT_MODE.Live)),
    tags,
    clock,
    live.name !== NO_GATEWAY
  )

/** The test store's subscriptions ask no switch: the page of test payments alone reaches them, whatever the switch says (17.15). */
const OPEN_FOR_TESTS = { isOpenFor: (): Promise<boolean> => Promise.resolve(true) }

/** The promo codes over their store, each payment held to the lowest price the gateway takes (task 17.5). */
export const createPromoCodes = (database: Database, gateway: PaymentGateway, clock: Clock): PromoCodes =>
  new PromoCodes(new PrismaPromoStore(database), clock, randomUUID, gateway.lowestPaymentCents)

/** The subscriptions of one store over the store, its gateway, the catalog, the switch and the promo codes (tasks 17.3, 17.5), in the store's mode (17.15). */
export const createSubscriptions = (
  database: Database,
  gateway: PaymentGateway,
  catalog: PlanCatalog,
  buying: Pick<BuyingSwitch, 'isOpenFor'>,
  settings: StoreSettings,
  clock: Clock,
  promos: PromoCodes | null = null,
  /** What the users are told through: only the live store tells them; a test payment is nobody's and tells none (17.8, 17.15). */
  notifier: Notifier | null = null
): Subscriptions =>
  new Subscriptions(
    new PrismaBillingStore(database, scopeOf(gateway, settings.mode)),
    gateway,
    catalog,
    buying,
    settings,
    clock,
    randomUUID,
    new Logger(Subscriptions.name),
    promos,
    notifier === null ? NO_NOTICES : new BillingNotices(notifier, new Logger(BillingNotices.name))
  )

/** The daily comparison of the subscriptions with the gateway's over the store, the gateway and the handlers of the webhook (task 17.12). */
export const createSubscriptionComparison = (
  database: Database,
  gateway: PaymentGateway,
  subscriptions: Subscriptions,
  notifier: ComparisonTell,
  clock: Clock
): SubscriptionComparison =>
  new SubscriptionComparison(
    new PrismaBillingStore(database, scopeOf(gateway, gateway.mode ?? PAYMENT_MODE.Live)),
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
  imports: [AccessModule, AccountsModule, BotsModule, PlansModule, UserTagsModule],
  controllers: [
    PublicPlansController,
    AdminPlansController,
    SalesAdminController,
    PlanGrantsController,
    BillingController,
    WebhookController,
    TestPaymentsController,
    AdminBuyingController,
    BillingAdminController,
    PromoController,
    AdminPromoCodesController,
    TrialController,
    AdminTrialController,
    PlanChoiceController,
    AdminComparisonController
  ],
  providers: [
    {
      provide: PLAN_CATALOG,
      useFactory: createPlanCatalog,
      inject: [DATABASE, USER_LIMITS, PAYMENT_GATEWAY, CLOCK]
    },
    {
      provide: BUYING_SWITCH,
      useFactory: createBuyingSwitch,
      inject: [DATABASE, USER_TAG_READER, CLOCK, PAYMENT_GATEWAY]
    },
    { provide: PROMO_CODES, useFactory: createPromoCodes, inject: [DATABASE, PAYMENT_GATEWAY, CLOCK] },
    {
      provide: SUBSCRIPTIONS,
      useFactory: (
        database: Database,
        live: PaymentGateway,
        catalog: PlanCatalog,
        buying: BuyingSwitch,
        settings: BillingSettings,
        clock: Clock,
        promos: PromoCodes,
        notifier: Notifier
      ): Subscriptions =>
        createSubscriptions(
          database,
          live,
          catalog,
          buying,
          { mode: PAYMENT_MODE.Live, returnUrl: settings.returnUrl },
          clock,
          promos,
          notifier
        ),
      inject: [DATABASE, PAYMENT_GATEWAY, PLAN_CATALOG, BUYING_SWITCH, BILLING_SETTINGS, CLOCK, PROMO_CODES, NOTIFIER]
    },
    {
      provide: TEST_SUBSCRIPTIONS,
      useFactory: (
        database: Database,
        test: PaymentGateway,
        catalog: PlanCatalog,
        settings: BillingSettings,
        clock: Clock
      ): Subscriptions =>
        // The same promo codes as a user's; a use by a test payment counts nowhere (`USES_COUNTED`)
        createSubscriptions(
          database,
          test,
          catalog,
          OPEN_FOR_TESTS,
          { mode: PAYMENT_MODE.Test, returnUrl: settings.testReturnUrl },
          clock,
          createPromoCodes(database, test, clock)
        ),
      inject: [DATABASE, TEST_PAYMENT_GATEWAY, PLAN_CATALOG, BILLING_SETTINGS, CLOCK]
    },
    {
      provide: TEST_PAYMENTS,
      useFactory: (
        database: Database,
        test: PaymentGateway,
        subscriptions: Subscriptions,
        trials: Trials,
        catalog: PlanCatalog,
        limits: UserLimits,
        access: Pick<AccessControl, 'permissionsOf'>
      ): TestPayments =>
        new TestPayments(
          subscriptions,
          new PrismaBillingStore(database, scopeOf(test, PAYMENT_MODE.Test)),
          trials,
          {
            // The admin is signed in: their record is there
            plansOf: (userId) =>
              database.user.findUniqueOrThrow({
                where: { id: userId },
                select: { plan: true, planWithoutTests: true }
              }),
            limitsOfPlan: (planId) => limits.limitsOfPlan(planOf(planId)),
            listPublic: () => catalog.listPublic()
          },
          test.name !== NO_GATEWAY,
          {
            holding: async () => {
              const [subscriptions, trials] = await Promise.all([
                database.subscription.findMany({
                  where: { mode: PAYMENT_MODE.Test, state: { not: 'ended' }, userId: { not: null } },
                  select: { userId: true }
                }),
                database.trial.findMany({ where: { kind: 'test', endedAt: null }, select: { userId: true } })
              ])
              const ids = [...subscriptions, ...trials].map(({ userId }) => userId)
              return [...new Set(ids.filter((id): id is string => id !== null))]
            },
            mayTest: async (userId) => (await access.permissionsOf(userId)).includes(PERMISSION.BillingTest)
          }
        ),
      inject: [DATABASE, TEST_PAYMENT_GATEWAY, TEST_SUBSCRIPTIONS, TRIALS, PLAN_CATALOG, USER_LIMITS, ACCESS_CONTROL]
    },
    {
      provide: SUBSCRIPTION_COMPARISON,
      useFactory: createSubscriptionComparison,
      inject: [DATABASE, PAYMENT_GATEWAY, SUBSCRIPTIONS, NOTIFIER, CLOCK]
    },
    {
      // The test store is compared with its own subscriptions alone, and what the comparison repairs there is told to nobody: it is on the page of test payments
      provide: TEST_SUBSCRIPTION_COMPARISON,
      useFactory: (database: Database, test: PaymentGateway, subscriptions: Subscriptions, clock: Clock) =>
        createSubscriptionComparison(database, test, subscriptions, { tellAdmins: () => Promise.resolve() }, clock),
      inject: [DATABASE, TEST_PAYMENT_GATEWAY, TEST_SUBSCRIPTIONS, CLOCK]
    },
    { provide: WEBHOOK_WARNINGS, useFactory: () => new Logger(WebhookController.name) },
    { provide: BILLING_JOB_WARNINGS, useFactory: () => new Logger(BillingJobs.name) },
    { provide: BILLING_JOBS, useClass: BillingJobs },
    {
      provide: ADMIN_BILLING,
      useFactory: (database: Database): AdminBilling => new AdminBilling(new PrismaAdminBillingStore(database)),
      inject: [DATABASE]
    },
    {
      provide: SALES_REQUESTS,
      useFactory: (database: Database, clock: Clock): SalesRequests =>
        new SalesRequests(new PrismaSalesRequestStore(database), clock, randomUUID),
      inject: [DATABASE, CLOCK]
    },
    {
      provide: PLAN_GRANTS,
      useFactory: (database: Database, catalog: PlanCatalog, clock: Clock): PlanGrants =>
        new PlanGrants(new PrismaPlanGrantStore(database), catalog, clock, randomUUID),
      inject: [DATABASE, PLAN_CATALOG, CLOCK]
    },
    {
      provide: PLAN_CHOICES,
      useFactory: (
        database: Database,
        limits: UserLimits,
        bots: Bots,
        notifier: Notifier,
        clock: Clock,
        log: AppLogger
      ): PlanChoices =>
        new PlanChoices(
          new PrismaPlanChoiceStore(database),
          // The room of the guests of a shared bot, as the runner's upkeep builds it: a smaller plan places the guests oldest first, or as the owner chose
          {
            limits,
            schedules: bots,
            guests: new GuestRoom(new PrismaInvitationStore(database), limits, notifier, clock, log)
          },
          notifier,
          clock,
          reportedTo(log)
        ),
      inject: [DATABASE, USER_LIMITS, BOTS, NOTIFIER, CLOCK, LOGGER]
    },
    {
      provide: TRIALS,
      // The account is on the plan it holds without the trial when this runs; the rule of the plan noted the shrink, and what stays active (17.9) is applied now
      useFactory: (
        database: Database,
        buying: BuyingSwitch,
        notifier: Notifier,
        choices: PlanChoices,
        clock: Clock
      ): Trials =>
        new Trials(new PrismaTrialStore(database), buying, notifier, afterTrialEnd(choices), clock, randomUUID),
      inject: [DATABASE, BUYING_SWITCH, NOTIFIER, PLAN_CHOICES, CLOCK]
    }
  ],
  exports: [
    PLAN_CATALOG,
    PROMO_CODES,
    SUBSCRIPTIONS,
    TEST_SUBSCRIPTIONS,
    BILLING_JOBS,
    SALES_REQUESTS,
    PLAN_GRANTS,
    TRIALS,
    PLAN_CHOICES
  ]
})
export class BillingModule {}
