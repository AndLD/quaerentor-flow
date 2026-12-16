import type { BotConfiguration } from '@quaerentor/contracts'
import type { FeedMissing, FeedState, LibraryKind, LibraryVisibility } from '@quaerentor/kernel'
import type { Stages } from '../../runs/index.js'

// The rows the move writes, with the columns of the store's tables (prisma/schema), one interface for each.

export interface UserRow {
  readonly id: string
  readonly language: string
  readonly timeZone: string
  readonly createdAt: Date
}

export interface BotRow {
  readonly id: string
  readonly userId: string
  readonly name: string
  readonly state: string
  readonly pauseReason: string | null
  readonly version: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

export interface BotVersionRow {
  readonly botId: string
  readonly version: number
  readonly configuration: BotConfiguration
  readonly createdAt: Date
}

/** A secret as the store keeps it: its record, never the value. */
interface SecretRecord {
  readonly record: string
  readonly hint: string
  readonly keyId: string
  readonly createdAt: Date
  readonly updatedAt: Date
}

export interface BotSecretRow extends SecretRecord {
  readonly botId: string
  readonly destinationId: string
}

export interface UserApiKeyRow extends SecretRecord {
  readonly userId: string
  readonly provider: string
}

export interface RunRow {
  readonly id: string
  readonly botId: string
  readonly userId: string
  readonly botVersion: number
  readonly trigger: string
  readonly state: string
  readonly skipReason: null
  readonly windowFrom: Date
  readonly windowTo: Date
  readonly stages: Stages
  readonly createdAt: Date
  readonly updatedAt: Date
}

export interface NewsItemRow {
  readonly id: string
  readonly botId: string
  readonly runId: string
  readonly title: string
  readonly link: string
  readonly normalizedLink: string
  readonly source: string
  readonly summary: string
  readonly publishedAt: Date
  readonly foundBy: readonly string[]
  readonly topicId: string
  readonly partId: string | null
  readonly importance: number
  readonly createdAt: Date
}

/** One message of a delivery: what 0.1.0 kept of it is its id, which is all that a take-down needs. */
export interface MovedMessage {
  readonly kind: 'text'
  readonly body: string
  readonly id: number
}

export interface DeliveryRow {
  readonly runId: string
  readonly destinationId: string
  readonly botId: string
  readonly chat: string
  readonly messages: readonly MovedMessage[]
  readonly state: string
  readonly error: string | null
  readonly retentionDays: number | null
  readonly deliveredAt: Date | null
  readonly deletedAt: Date | null
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** An entry of the shared library: an outlet that the runs of 0.1.0 found, or a feed they read. */
export interface LibraryEntryRow {
  readonly id: string
  readonly kind: LibraryKind
  readonly address: string
  readonly name: string
  readonly visibility: LibraryVisibility
  readonly addedBy: string
  readonly feedState: FeedState | null
  readonly failedChecks: number
  readonly checkedAt: Date | null
  readonly feedId: string | null
  readonly feedMissing: FeedMissing | null
  readonly feedByHand: boolean
  readonly feedSearchedAt: Date | null
  readonly createdAt: Date
  readonly updatedAt: Date
}

/** That the bot uses an entry of the library. */
export interface LibraryUseRow {
  readonly entryId: string
  readonly botId: string
  readonly found: boolean
  readonly keptRuns: number
  readonly topics: readonly string[]
  readonly foundByRun: string | null
  readonly feedLanguage: string | null
  readonly createdAt: Date
}

/** The tables the move writes, in the order it writes them: a row follows the rows it refers to. */
export interface MigrationRows {
  readonly users: readonly UserRow[]
  readonly bots: readonly BotRow[]
  readonly botVersions: readonly BotVersionRow[]
  readonly botSecrets: readonly BotSecretRow[]
  readonly userApiKeys: readonly UserApiKeyRow[]
  readonly runs: readonly RunRow[]
  readonly newsItems: readonly NewsItemRow[]
  readonly deliveries: readonly DeliveryRow[]
  readonly libraryEntries: readonly LibraryEntryRow[]
  readonly libraryUses: readonly LibraryUseRow[]
}

export type MigrationTable = keyof MigrationRows

export const MIGRATION_TABLES: readonly MigrationTable[] = [
  'users',
  'bots',
  'botVersions',
  'botSecrets',
  'userApiKeys',
  'runs',
  'newsItems',
  'deliveries',
  'libraryEntries',
  'libraryUses'
]

/** A row of any table. */
export type AnyRow = MigrationRows[MigrationTable][number]

/** The key of a row, by which a second run finds it already written: its primary key, parts joined with a slash. */
const ROW_KEY: { readonly [Table in MigrationTable]: (row: MigrationRows[Table][number]) => string } = {
  users: (row) => row.id,
  bots: (row) => row.id,
  botVersions: (row) => `${row.botId}/${String(row.version)}`,
  botSecrets: (row) => `${row.botId}/${row.destinationId}`,
  userApiKeys: (row) => `${row.userId}/${row.provider}`,
  runs: (row) => row.id,
  newsItems: (row) => row.id,
  deliveries: (row) => `${row.runId}/${row.destinationId}`,
  libraryEntries: (row) => row.id,
  libraryUses: (row) => `${row.entryId}/${row.botId}`
}

/** The key of a row of the table; the row must be of it. */
export const keyOfRow = (table: MigrationTable, row: AnyRow): string => (ROW_KEY[table] as (row: AnyRow) => string)(row)

/** What an entry of the library is known by. */
export interface LibraryAddress {
  readonly kind: LibraryKind
  readonly address: string
}

export const keyOfAddress = ({ kind, address }: LibraryAddress): string => `${kind} ${address}`

/** The store the move writes to: it reads which rows exist, and adds the ones that do not; it never changes or deletes a row. */
export interface MigrationStore {
  /** Of the keys, those that a row of the table has. */
  existing(table: MigrationTable, keys: readonly string[]): Promise<ReadonlySet<string>>
  /** The ids of the public entries of the library among these addresses: the library holds one entry an address, whoever added it. */
  publicEntries(addresses: readonly LibraryAddress[]): Promise<ReadonlyMap<string, string>>
  /** Adds rows whose keys the table lacks. */
  insert<Table extends MigrationTable>(table: Table, rows: MigrationRows[Table]): Promise<void>
}
