import type { Clock } from '@quaerentor/kernel'
import type { Database } from '../../database/index.js'
import { storedPlanLimits } from '../../service-defaults/index.js'
import { UserLimits } from '../application/user-limits.js'
import { PrismaLimitStore } from './prisma-limit-store.js'

/** The limits of the users on the store alone, for the server's command line. */
export const createUserLimits = (database: Database, clock: Clock): UserLimits =>
  new UserLimits(new PrismaLimitStore(database), clock, storedPlanLimits(database))
