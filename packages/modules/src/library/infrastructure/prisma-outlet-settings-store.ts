import type { Database } from '../../database/index.js'
import type { OutletSettingsStore } from '../application/outlet-settings.js'

/** The service's switch in its one row; with none the bots take new sources, as they always did. */
export class PrismaOutletSettingsStore implements OutletSettingsStore {
  constructor(private readonly database: Database) {}

  async botsTakeSources(): Promise<boolean> {
    const row = await this.database.outletSettings.findUnique({ where: { id: 1 } })
    return row?.botsTakeSources ?? true
  }

  async save(botsTakeSources: boolean, at: Date): Promise<void> {
    await this.database.outletSettings.upsert({
      where: { id: 1 },
      create: { id: 1, botsTakeSources, updatedAt: at },
      update: { botsTakeSources, updatedAt: at }
    })
  }
}
