import { ACCEPTED_LEGAL_DOCUMENTS } from '@quaerentor/contracts'
import { USER_ACCESS } from '../../accounts/index.js'
import type { Database } from '../../database/index.js'
import { acceptanceKey, type LegalAdminStore } from '../application/legal-admin.js'

export class PrismaLegalAdminStore implements LegalAdminStore {
  constructor(private readonly database: Pick<Database, 'legalAcceptance' | 'legalVersion' | 'user'>) {}

  async acceptedCounts(): Promise<ReadonlyMap<string, number>> {
    // One row per acceptance of a user: a person who accepted the same version twice counts once
    const rows = await this.database.legalAcceptance.groupBy({
      by: ['document', 'version', 'userId'],
      where: { userId: { not: null }, document: { in: [...ACCEPTED_LEGAL_DOCUMENTS] } }
    })
    const counts = new Map<string, number>()
    for (const { document, version } of rows) {
      const key = acceptanceKey(document, version)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }

  activeUsers(): Promise<number> {
    return this.database.user.count({ where: { access: USER_ACCESS.Active } })
  }

  async rememberEmailChoice(document: string, version: string, choice: boolean): Promise<void> {
    await this.database.legalVersion.updateMany({ where: { document, version }, data: { emailChoice: choice } })
  }

  async emailChoiceOf(document: string, version: string): Promise<boolean | null> {
    const row = await this.database.legalVersion.findUnique({
      where: { document_version: { document, version } },
      select: { emailChoice: true }
    })
    return row?.emailChoice ?? null
  }
}
