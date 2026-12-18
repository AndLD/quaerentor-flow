import { Module } from '@nestjs/common'
import { AccountsModule, SESSIONS, SIGN_UP_GATE, type Sessions, type SignUpGate } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { DATABASE } from '../nest/index.js'
import { SIGN_UP_ADMIN, SignUpAdmin } from './application/sign-up-admin.js'
import { PrismaSignUpAdminStore } from './infrastructure/prisma-sign-up-admin-store.js'
import { AdminSignUpController } from './interfaces/admin-signup.controller.js'

/** The sign-up in the admin area (task 13.9): the switches, the waiting list, its approvals and the removal of a person at their request. */
@Module({
  imports: [AccountsModule],
  controllers: [AdminSignUpController],
  providers: [
    {
      provide: SIGN_UP_ADMIN,
      useFactory: (gate: SignUpGate, database: Database, sessions: Sessions) =>
        new SignUpAdmin(gate, new PrismaSignUpAdminStore(database), sessions),
      inject: [SIGN_UP_GATE, DATABASE, SESSIONS]
    }
  ]
})
export class AdminSignUpModule {}
