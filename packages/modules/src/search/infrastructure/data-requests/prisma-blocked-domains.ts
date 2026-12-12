import type { Database } from '../../../database/index.js'
import type { BlockedDomains } from '../../application/guarded-fetcher.js'

/** The block list of domains in the store. */
export class PrismaBlockedDomains implements BlockedDomains {
  constructor(private readonly database: Database) {}

  async anyBlocked(domains: readonly string[]): Promise<boolean> {
    return (await this.database.blockedDomain.count({ where: { domain: { in: [...domains] } } })) > 0
  }
}
