import type { Limit } from '@quaerentor/contracts'
import type { Database } from '../../../database/index.js'
import { reached } from '../../../plans/index.js'
import type { DataRequestTestRepository } from '../../application/data-request-tests.js'

/** The tests of data requests in the store, counted under a lock of the user's row so that tests sent at once cannot pass the limit. */
export class PrismaDataRequestTestRepository implements DataRequestTestRepository {
  constructor(
    private readonly database: Database,
    private readonly newId: () => string
  ) {}

  take(userId: string, at: Date, since: Date, limit: Limit): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      await transaction.$queryRaw`select id from users where id = ${userId}::uuid for update`
      // The tests older than the day count no more
      await transaction.dataRequestTest.deleteMany({ where: { userId, sentAt: { lt: since } } })
      if (reached(await transaction.dataRequestTest.count({ where: { userId } }), limit)) return false
      await transaction.dataRequestTest.create({ data: { id: this.newId(), userId, sentAt: at } })
      return true
    })
  }
}
