import type { Database } from '../../../src/database/index.js'
import { LARGE_LIMITS, type NumberedLimits } from './no-limits.js'

/** Raises the limits of a user to the large ones of the tests, as an admin would, so that a test of something else is not held by the Free plan. */
export async function raiseLimits(
  database: Database,
  userId: string,
  limits: Partial<NumberedLimits> = {}
): Promise<void> {
  const data = { ...LARGE_LIMITS, ...limits, updatedAt: new Date(0) }
  await database.userLimitOverride.upsert({ where: { userId }, create: { userId, ...data }, update: data })
}
