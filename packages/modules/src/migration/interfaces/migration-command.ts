import { join } from 'node:path'
import type { MigrationReport } from '../application/legacy-migration.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The default name of the owner's bot. */
export const DEFAULT_BOT_NAME = 'News digest'

export const USAGE = [
  'Usage: npm run migrate:0.1.0 -- --from <export folder> --owner <user id> [--env <file>] [--name <bot name>] [--apply]',
  '  --from   the export of 0.1.0: config/ (the five owner files) and store/ (each collection as <name>.jsonl)',
  '  --owner  the id of the owner in the service: the one the API access token names',
  "  --env    the environment file of 0.1.0's process (default: <export folder>/news-bot.env)",
  `  --name   the name of the bot (default: ${DEFAULT_BOT_NAME})`,
  '  --apply  write the rows; without it nothing is written and the report says what would be'
].join('\n')

/** The command line is not what the move takes. */
export class UsageError extends Error {
  constructor(problem: string) {
    super(`${problem}\n${USAGE}`)
    this.name = 'UsageError'
  }
}

export interface MigrationCommand {
  readonly from: string
  readonly environmentFile: string
  readonly owner: string
  readonly botName: string
  readonly apply: boolean
}

const VALUE_FLAGS = ['--from', '--owner', '--env', '--name'] as const

/** The command a command line asks; a run is a dry run unless it says `--apply`. */
export function parseMigrationCommand(args: readonly string[]): MigrationCommand {
  const values = new Map<string, string>()
  let apply = false
  for (let index = 0; index < args.length; index += 1) {
    const flag = String(args[index])
    if (flag === '--apply') {
      apply = true
    } else if ((VALUE_FLAGS as readonly string[]).includes(flag)) {
      const value = args[index + 1]
      if (value === undefined || value.startsWith('--')) throw new UsageError(`${flag} needs a value`)
      values.set(flag, value)
      index += 1
    } else {
      throw new UsageError(`Unknown argument ${flag}`)
    }
  }
  const from = values.get('--from')
  const owner = values.get('--owner')
  if (from === undefined) throw new UsageError('--from is needed')
  if (owner === undefined || !UUID.test(owner)) throw new UsageError('--owner is needed, and is a user id (a UUID)')
  return {
    from,
    environmentFile: values.get('--env') ?? join(from, 'news-bot.env'),
    owner: owner.toLowerCase(),
    botName: values.get('--name') ?? DEFAULT_BOT_NAME,
    apply
  }
}

/** The report as the lines the owner reads: a row for each table, then what was left and what was not exact. */
export function formatMigrationReport(report: MigrationReport): string {
  const header = report.applied
    ? 'The move of 0.1.0 (applied):'
    : 'The move of 0.1.0 (dry run: nothing was written; run again with --apply to write):'
  const rows = report.tables.map(
    ({ table, planned, present, missing, written }) =>
      `  ${table.padEnd(12)} ${String(planned).padStart(6)} planned  ${String(present).padStart(6)} present  ${String(missing).padStart(6)} ${report.applied ? 'missing' : 'to write'}  ${String(written).padStart(6)} written`
  )
  return [
    header,
    ...rows,
    ...(report.left.length === 0 ? [] : ['Left for later:', ...report.left.map((line) => `  - ${line}`)]),
    ...(report.notes.length === 0 ? [] : ['Not exact:', ...report.notes.map((line) => `  - ${line}`)])
  ].join('\n')
}
