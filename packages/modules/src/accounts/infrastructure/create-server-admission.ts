import type { Clock, JobQueue } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { ServerAdmission } from '../application/server-admission.js'
import { SignUpGate } from '../application/sign-up-gate.js'
import { PrismaSignUpSettings } from './prisma-sign-up-settings.js'
import { PrismaUserRepository } from './prisma-user-repository.js'
import { QueuedApprovalNotice } from './queued-approval-notice.js'

/** The gate of the sign-up as the server's command line uses it: on the store and the queue of the emails, and it needs no user pool. */
export function createServerAdmission(
  database: Database,
  clock: Clock,
  queue: Pick<JobQueue, 'send'>
): ServerAdmission {
  const settings = new PrismaSignUpSettings(database)
  const accounts = new PrismaUserRepository(database)
  const gate = new SignUpGate(settings, accounts, new QueuedApprovalNotice(queue), clock)
  return new ServerAdmission(settings, accounts, gate, clock)
}
