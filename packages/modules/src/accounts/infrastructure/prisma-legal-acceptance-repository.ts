import type { Database } from '../../database/index.js'
import type { LegalAcceptanceRepository, NewAcceptance } from '../application/legal-pages.js'

export class PrismaLegalAcceptanceRepository implements LegalAcceptanceRepository {
  constructor(private readonly database: Pick<Database, 'legalAcceptance'>) {}

  async add(rows: readonly NewAcceptance[]): Promise<void> {
    await this.database.legalAcceptance.createMany({ data: [...rows] })
  }

  async versionsOf(userId: string): Promise<ReadonlyMap<string, string>> {
    const rows = await this.database.legalAcceptance.findMany({
      where: { userId },
      orderBy: { acceptedAt: 'asc' },
      select: { document: true, version: true }
    })
    // Oldest first, so that the latest of each page is the one that stays
    return new Map(rows.map(({ document, version }) => [document, version]))
  }

  async prune(before: Date): Promise<void> {
    await this.database.legalAcceptance.deleteMany({ where: { userId: null, acceptedAt: { lt: before } } })
  }
}
