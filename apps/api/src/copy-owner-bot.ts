import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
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

/** The names of the values of 0.1.0's environment that are secrets. */
const SECRET_NAME = /TOKEN|KEY|URI|SECRET|PASSWORD/

/** The values of an environment file, without the quotes or the `export` that a file written by hand may have. */
const valuesOf = (file: string): Record<string, string> =>
  Object.fromEntries(
    Object.entries(parseEnvironmentFile(readFileSync(file, 'utf8'))).map(([name, value]) => [
      name.replace(/^export\s+/, ''),
      value.replace(/^(["'])(.*)\1$/, '$2')
    ])
  )

/** Where the lines of the copy go. */
export interface Output {
  out(line: string): void
  err(line: string): void
}

/** Runs the command and says how it went: every line it writes, a failure's too, is cleaned of the secrets it knows of. */
export async function copyOwnerBot(
  args: readonly string[],
  processEnvironment: NodeJS.ProcessEnv,
  output: Output
): Promise<number> {
  const secrets: string[] = []
  const clean = (text: string): string => outputCleaner(secrets, [processEnvironment['DATABASE_URL'] ?? ''])(text)
  let database: ReturnType<typeof createDatabase> | undefined
  try {
    const command = parseCopyCommand(args)
    const copy = copyValuesOf(valuesOf(command.copyFile))
    secrets.push(copy.botToken, copy.geminiKey, copy.tavilyKey)
    const data = readLegacyExport(command.from, `${command.from}/news-bot.env`)
    secrets.push(
      ...Object.entries(data.environment)
        .filter(([name]) => SECRET_NAME.test(name))
        .map(([, value]) => value)
    )
    const environment = readEnvironment(
      z.object({
        DATABASE_URL: z.url(),
        SECRETS_PUBLIC_KEY: z.string().min(1),
        TELEGRAM_API_URL: z.url().default('https://api.telegram.org')
      }),
      processEnvironment
    )
    database = createDatabase(environment.DATABASE_URL)
    const report = await new OwnerBotCopy(
      new PrismaMigrationStore(database),
      new TelegramChatDirectory(environment.TELEGRAM_API_URL),
      new HybridSecretEncrypter(environment.SECRETS_PUBLIC_KEY),
      systemClock
    ).run(data, copy, command)
    output.out(clean(formatCopyReport(report)))
    return 0
  } catch (error) {
    output.err(clean((error as Error).message))
    return 1
  } finally {
    await database?.$disconnect()
  }
}

/** What the command writes to and ends with: the process's own, or a test's. */
export interface Streams {
  readonly stdout: { write(text: string): unknown }
  readonly stderr: { write(text: string): unknown }
  exitCode?: number | string | null | undefined
}

/** Runs the command line of a process that was started on this file; a process that only imports it is left alone. */
export async function asProcess(
  [, entry = '', ...args]: readonly string[],
  processEnvironment: NodeJS.ProcessEnv,
  streams: Streams
): Promise<void> {
  if (import.meta.url !== pathToFileURL(entry).href) return
  streams.exitCode = await copyOwnerBot(args, processEnvironment, {
    out: (line) => streams.stdout.write(`${line}\n`),
    err: (line) => streams.stderr.write(`${line}\n`)
  })
}

await asProcess(process.argv, process.env, process)
