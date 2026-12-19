import { secretCleaner, REDACTED, type CleanSecrets } from '@quaerentor/kernel'
import type { TelegramChat } from '../application/chat-directory.js'
import type { CopyReport } from '../application/owner-bot-copy.js'
import { formatMigrationReport, UsageError } from './migration-command.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const DEFAULT_COPY_NAME = 'News digest (copy)'

export const COPY_USAGE =
  'Usage: copy-owner-bot --from <export folder> --copy <file with the COPY_ values> [--owner <user id>] [--name <bot name>] [--apply]'

export interface CopyCommand {
  readonly from: string
  readonly copyFile: string
  readonly owner?: string
  readonly botName: string
  readonly apply: boolean
}

const VALUE_FLAGS = ['--from', '--copy', '--owner', '--name'] as const

/** The command a command line asks; a run is a dry run unless it says `--apply`. */
export function parseCopyCommand(args: readonly string[]): CopyCommand {
  const values = new Map<string, string>()
  let apply = false
  for (let index = 0; index < args.length; index += 1) {
    const flag = String(args[index])
    if (flag === '--apply') {
      apply = true
      continue
    }
    const value = args[index + 1]
    if (!(VALUE_FLAGS as readonly string[]).includes(flag) || value === undefined || value.startsWith('--')) {
      // The argument is not repeated: a value pasted in the wrong place may be a secret
      throw new UsageError(`An argument is unknown or lacks its value\n${COPY_USAGE}`)
    }
    values.set(flag, value)
    index += 1
  }
  const from = values.get('--from')
  const copyFile = values.get('--copy')
  const owner = values.get('--owner')
  if (from === undefined || copyFile === undefined) throw new UsageError(`--from and --copy are needed\n${COPY_USAGE}`)
  if (owner !== undefined && !UUID.test(owner)) throw new UsageError('--owner is a user id (a UUID)')
  return {
    from,
    copyFile,
    ...(owner === undefined ? {} : { owner: owner.toLowerCase() }),
    botName: values.get('--name') ?? DEFAULT_COPY_NAME,
    apply
  }
}

const CONNECTION_ADDRESS = /\b(?:postgres(?:ql)?|rediss?|mongodb(?:\+srv)?):\/\/\S+/g
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g

/** The parts of a connection address that an error of the store may name on their own. */
function partsOf(address: string): string[] {
  const url = URL.parse(address)
  return url === null ? [address] : [address, url.password, decodeURIComponent(url.password), url.host, url.hostname]
}

/**
 * The cleaning of every line the copy prints, which the owner may paste into a chat: the given secrets, a connection address whole, what
 * has the form of a token or a key, and an email.
 */
export function outputCleaner(secrets: readonly string[], addresses: readonly string[]): CleanSecrets {
  const clean = secretCleaner([...secrets, ...addresses.flatMap(partsOf)])
  return (text) => clean(text.replace(CONNECTION_ADDRESS, REDACTED).replace(EMAIL, REDACTED))
}

const chatLine = ({ id, title, username }: TelegramChat): string =>
  `"${title ?? 'no title'}" (${username === null ? 'private' : `@${username}`}, id ${String(id)})`

/** The report of the copy as the owner reads it: the channel first, then the rows. */
export function formatCopyReport(report: CopyReport): string {
  const { migration, bot, channel, kept, tavily, present, warnings } = report
  return [
    `The copy of the bot of 0.1.0 ${migration.applied ? '(applied)' : '(dry run: nothing is written)'}`,
    `  The copy posts to:    ${chatLine(channel)} with @${bot.username ?? String(bot.id)}`,
    ...kept.map((chat) => `  0.1.0 goes on alone:  ${chatLine(chat)}`),
    '  Deliveries of 0.1.0:  none come with the copy (0 rows below)',
    "  Schedule:             none, the copy comes paused; the keys are the copy's own",
    `  Search:               ${tavily ? "the sources as 0.1.0 has them, with the copy's key of Tavily" : 'no Tavily: Google News and the feeds are switched on'}`,
    ...(present
      ? ['  The copy is in the service already: its bot and channel stay, only missing rows are added.']
      : []),
    ...warnings.map((warning) => `  Warning: ${warning}`),
    ...formatMigrationReport(migration).split('\n').slice(1),
    ...(migration.applied ? [] : ['Run the same command with --apply to write.'])
  ].join('\n')
}
