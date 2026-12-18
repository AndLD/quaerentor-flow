import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule, SESSIONS, type Sessions } from '../accounts/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { PlansModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { USER_ADMIN, UserAdmin } from './application/user-admin.js'
import { PrismaUserAdminStore } from './infrastructure/prisma-user-admin-store.js'
import { AdminUsersController } from './interfaces/admin-users.controller.js'

/** The users of the admin area (task 13.3): the list with a search, a user's page, the block, and the raised limits. */
@Module({
  imports: [AccountsModule, BotsModule, PlansModule],
  controllers: [AdminUsersController],
  providers: [
    {
      provide: USER_ADMIN,
      useFactory: (database: Database, limits: UserLimits, sessions: Sessions, bots: Bots, clock: Clock) =>
        new UserAdmin(new PrismaUserAdminStore(database), limits, sessions, bots, clock),
      inject: [DATABASE, USER_LIMITS, SESSIONS, BOTS, CLOCK]
    }
  ]
})
export class AdminUsersModule {}
