import type { Logger } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { ServerAdmission } from '../application/server-admission.js'
import { SignUpGate } from '../application/sign-up-gate.js'
import { LoggedApprovalNotice } from './logged-approval-notice.js'
import { PrismaSignUpSettings } from './prisma-sign-up-settings.js'
import { PrismaUserRepository } from './prisma-user-repository.js'

/** The gate of the sign-up as the server's command line uses it, on the store alone: it needs no user pool. */
export function createServerAdmission(database: Database, clock: Clock, logger: Pick<Logger, 'log'>): ServerAdmission {
  const settings = new PrismaSignUpSettings(database)
  const accounts = new PrismaUserRepository(database)
  const gate = new SignUpGate(settings, accounts, new LoggedApprovalNotice(logger), clock)
  return new ServerAdmission(settings, accounts, gate, clock)
}
