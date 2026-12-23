import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { USER_LIMITS, UserLimits } from './application/user-limits.js'
import { PrismaLimitStore } from './infrastructure/prisma-limit-store.js'
import { storedPlanLimits } from '../service-defaults/index.js'
import { PlansController, PublicPlansController } from './interfaces/plans.controller.js'

/** The facade of the limits, which both processes take. */
const limitsProvider = {
  provide: USER_LIMITS,
  useFactory: (database: Database, clock: Clock): UserLimits =>
    new UserLimits(new PrismaLimitStore(database), clock, storedPlanLimits(database)),
  inject: [DATABASE, CLOCK]
}

/** The API's part of the plans: the limits of the signed-in user and what they use of them. */
@Module({
  imports: [AccountsModule],
  controllers: [PlansController, PublicPlansController],
  providers: [limitsProvider],
  exports: [USER_LIMITS]
})
export class PlansModule {}

/** The runner's part of the plans: the limits a run's start reads. */
@Module({ providers: [limitsProvider], exports: [USER_LIMITS] })
export class PlansRunnerModule {}
