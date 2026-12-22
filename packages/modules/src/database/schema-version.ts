import type { Database } from './database.js'

/** The newest migration this build needs: a test keeps it in step with the folder of migrations. */
export const REQUIRED_MIGRATION = '20261231030000_telegram_notification_choices'

export class SchemaOutOfDate extends Error {
  constructor() {
    super(`The store has not had the migration ${REQUIRED_MIGRATION} yet`)
    this.name = 'SchemaOutOfDate'
  }
}

/** Refuses a store whose schema is older than this build needs; a newer one is fine (expand, then contract, record 0003). */
export async function assertSchemaIsCurrent(database: Database): Promise<void> {
  const applied = await database.$queryRaw<unknown[]>`
    select 1 from information_schema.tables where table_name = '_prisma_migrations'`
  const current =
    applied.length > 0 &&
    (
      await database.$queryRaw<unknown[]>`
        select 1 from _prisma_migrations where migration_name = ${REQUIRED_MIGRATION} and finished_at is not null`
    ).length > 0
  if (!current) throw new SchemaOutOfDate()
}
