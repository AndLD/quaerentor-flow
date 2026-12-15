import { readEnvironment, systemClock } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import {
  formatMigrationReport,
  LegacyMigration,
  parseMigrationCommand,
  PrismaMigrationStore,
  readLegacyExport
} from '@quaerentor/modules/migration'
import { HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { z } from 'zod'

// The move of 0.1.0's data into the owner's bot (task 11.8): `npm run migrate:0.1.0 -- --from <export> --owner <user id> [--apply]`. It is a
// dry run unless `--apply` is given, and a second run writes nothing.

const environment = readEnvironment(
  z.object({
    DATABASE_URL: z.url(),
    /** The public key of the secrets (record 0008): a token of 0.1.0 is encrypted with it; a dry run needs none. */
    SECRETS_PUBLIC_KEY: z.string().default('')
  }),
  process.env
)

const database = createDatabase(environment.DATABASE_URL)
try {
  const command = parseMigrationCommand(process.argv.slice(2))
  const migration = new LegacyMigration(
    new PrismaMigrationStore(database),
    environment.SECRETS_PUBLIC_KEY === '' ? null : new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY),
    systemClock
  )
  const report = await migration.run(readLegacyExport(command.from, command.environmentFile), {
    owner: command.owner,
    botName: command.botName,
    apply: command.apply
  })
  process.stdout.write(`${formatMigrationReport(report)}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await database.$disconnect()
}
