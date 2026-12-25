import { testLimitsSchema } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { RunSettings } from '../application/runs.js'
import type { TestRunLimits } from '../domain/test-runs.js'

/** The one row of the limits an admin set (task 21.7). */
const ROW = 1

/** The limits an admin set, read at each use so that a change applies at once; a row that no longer fits its form counts as none. */
export const storedTestLimits =
  (database: Database, keptForTestsPercent?: number): (() => Promise<TestRunLimits | undefined>) =>
  async () => {
    const row = await database.testModeLimits.findUnique({ where: { id: ROW } })
    const limits = row?.limits
    // A row saved before the share kept for the tests existed takes the configuration's value for it, not the schema's default (13.21)
    const saved =
      typeof limits === 'object' && limits !== null && !Array.isArray(limits) && keptForTestsPercent !== undefined
        ? { keptForTestsPercent, ...limits }
        : limits
    return testLimitsSchema.safeParse(saved).data
  }

export const saveTestLimits = async (database: Database, limits: TestRunLimits, at: Date): Promise<void> => {
  const data = { limits: { ...limits }, updatedAt: at }
  await database.testModeLimits.upsert({ where: { id: ROW }, create: { id: ROW, ...data }, update: data })
}

/** The settings of the runs with the limits an admin may set read from the store. */
export const withStoredTestLimits = (database: Database, settings: RunSettings): RunSettings => ({
  ...settings,
  storedTestLimits: storedTestLimits(database, settings.testRuns?.keptForTestsPercent)
})
