import { Logger, Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import {
  ACCOUNT_DELETIONS,
  ACCOUNT_ERASURE,
  AccountDataModule,
  type AccountDeletions,
  type AccountErasure
} from '../account-data/index.js'
import { AccountsModule, IDENTITY, SESSIONS, type Identity, type Sessions } from '../accounts/index.js'
import { BotInvitationsModule, GUEST_ROOM, type GuestRoom } from '../bot-invitations/index.js'
import { BOTS, type Bots, BotsModule } from '../bots/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { PlansModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import { randomUUID } from 'node:crypto'
import { PENDING_DELETIONS, PendingDeletions } from './application/pending-deletions.js'
import { USER_SECURITY, UserSecurity } from './application/user-security.js'
import { LIMIT_PRESETS, LimitPresets } from './application/limit-presets.js'
import { USER_ADMIN, UserAdmin } from './application/user-admin.js'
import { PrismaPendingDeletionStore } from './infrastructure/prisma-pending-deletion-store.js'
import { PrismaLimitPresetStore } from './infrastructure/prisma-limit-preset-store.js'
import { LimitPresetsController } from './interfaces/limit-presets.controller.js'
import { PrismaUserAdminStore } from './infrastructure/prisma-user-admin-store.js'
import { AdminUsersController } from './interfaces/admin-users.controller.js'
import { PendingDeletionsController } from './interfaces/pending-deletions.controller.js'
import { UserSecurityController } from './interfaces/user-security.controller.js'

/**
 * The users of the admin area (task 13.3): the list with a search, a user's page, the block, and the raised limits; and (task 13.11) their sign-in
 * and the deletions that wait.
 */
@Module({
  imports: [AccountsModule, AccountDataModule, BotsModule, BotInvitationsModule, PlansModule],
  controllers: [AdminUsersController, LimitPresetsController, UserSecurityController, PendingDeletionsController],
  providers: [
    {
      provide: USER_ADMIN,
      useFactory: (
        database: Database,
        limits: UserLimits,
        sessions: Sessions,
        bots: Bots,
        clock: Clock,
        room: GuestRoom
      ) => new UserAdmin(new PrismaUserAdminStore(database), limits, sessions, bots, clock, room),
      inject: [DATABASE, USER_LIMITS, SESSIONS, BOTS, CLOCK, GUEST_ROOM]
    },
    {
      provide: USER_SECURITY,
      useFactory: (database: Database, sessions: Sessions, identity: Identity) =>
        new UserSecurity(new PrismaUserAdminStore(database), sessions, identity.admin, new Logger(UserSecurity.name)),
      inject: [DATABASE, SESSIONS, IDENTITY]
    },
    {
      provide: PENDING_DELETIONS,
      useFactory: (database: Database, deletions: AccountDeletions, erasure: AccountErasure) =>
        new PendingDeletions(new PrismaPendingDeletionStore(database), deletions, erasure),
      inject: [DATABASE, ACCOUNT_DELETIONS, ACCOUNT_ERASURE]
    },
    {
      provide: LIMIT_PRESETS,
      useFactory: (database: Database, clock: Clock) =>
        new LimitPresets(new PrismaLimitPresetStore(database), clock, randomUUID),
      inject: [DATABASE, CLOCK]
    }
  ]
})
export class AdminUsersModule {}
