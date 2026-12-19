export { LegacyMigration, SecretsNotConfigured } from './application/legacy-migration.js'
export type { MigrationOptions, MigrationReport, TableReport } from './application/legacy-migration.js'
export { LegacyConfigurationInvalid } from './application/legacy-configuration.js'
export { LegacyExportInvalid, readLegacyExport } from './infrastructure/legacy-export-reader.js'
export { PrismaMigrationStore } from './infrastructure/prisma-migration-store.js'
export {
  formatMigrationReport,
  parseMigrationCommand,
  UsageError,
  type MigrationCommand
} from './interfaces/migration-command.js'
