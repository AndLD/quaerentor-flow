import { readFileSync } from 'node:fs'
import { readEnvironment, systemClock } from '@quaerentor/kernel'
import { createDatabase } from '@quaerentor/modules/database'
import {
  copyValuesOf,
  formatCopyReport,
  outputCleaner,
  OwnerBotCopy,
  parseCopyCommand,
  parseEnvironmentFile,
  PrismaMigrationStore,
  readLegacyExport,
  TelegramChatDirectory
} from '@quaerentor/modules/migration'
import { HybridSecretEncrypter } from '@quaerentor/modules/secrets'
import { z } from 'zod'

// The copy of the bot of 0.1.0 into the service with a test channel (task 16.10), which deploy/service/copy-bot.sh runs. It is a dry run
// unless `--apply` is given, a second run writes nothing, and no line it prints holds a secret.

/** The values of an environment file, without the quotes or the `export` that a file written by hand may have. */
const valuesOf = (file: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(parseEnvironmentFile(readFileSync(file, 'utf8'))).map(([name, value]) => [
      name.replace(/^export\s+/, ''),
      value.replace(/^(["'])(.*)\1$/, '$2')
    ])
  )

const secrets: string[] = []
const addresses = [process.env['DATABASE_URL'] ?? '']
let database: ReturnType<typeof createDatabase> | undefined
try {
  const command = parseCopyCommand(process.argv.slice(2))
  const copy = copyValuesOf(valuesOf(command.copyFile))
  secrets.push(copy.botToken, copy.geminiKey, copy.tavilyKey)
  const data = readLegacyExport(command.from, `${command.from}/news-bot.env`)
  secrets.push(
    ...Object.entries(data.environment)
      .filter(([name]) => /TOKEN|KEY|URI|SECRET|PASSWORD/.test(name))
      .map(([, value]) => value)
  )
  const environment = readEnvironment(
    z.object({
      DATABASE_URL: z.url(),
      SECRETS_PUBLIC_KEY: z.string().min(1),
      TELEGRAM_API_URL: z.url().default('https://api.telegram.org')
    }),
    process.env
  )
  database = createDatabase(environment.DATABASE_URL)
  const report = await new OwnerBotCopy(
    new PrismaMigrationStore(database),
    new TelegramChatDirectory(environment.TELEGRAM_API_URL),
    new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY),
    systemClock
  ).run(data, copy, command)
  process.stdout.write(`${outputCleaner(secrets, addresses)(formatCopyReport(report))}\n`)
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`${outputCleaner(secrets, addresses)(message)}\n`)
  process.exitCode = 1
} finally {
  await database?.$disconnect()
}
