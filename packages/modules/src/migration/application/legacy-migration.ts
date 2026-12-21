import { hintOf, type Clock, type SecretEncrypter } from '@quaerentor/kernel'
import { apiKeyPlace } from '../../accounts/index.js'
import { tokenPlace } from '../../bots/index.js'
import type { LegacyData } from '../domain/legacy-data.js'
import {
  type AnyRow,
  keyOfRow,
  MIGRATION_TABLES,
  type MigrationRows,
  type MigrationStore,
  type MigrationTable
} from './migration-rows.js'
import { legacyConfiguration } from './legacy-configuration.js'
import { libraryAddressesOf } from './plan-library.js'
import { planMigration, type Sealer } from './plan-migration.js'

/** The most rows of a table written at once. */
const BATCH = 500

/** What a dry run holds where a secret's record would be: nothing, as a dry run holds no key pair and writes no row. */
const NOT_SEALED = ''

/** The move would write a secret, and the process holds no key pair of the secrets to encrypt it with. */
export class SecretsNotConfigured extends Error {
  constructor() {
    super('The move stores a token or a key of 0.1.0, and SECRETS_PUBLIC_KEY is not set: it writes nothing')
    this.name = 'SecretsNotConfigured'
  }
}

/** What the move did, or with `apply` off would do, for one table. */
export interface TableReport {
  readonly table: MigrationTable
  /** The rows the data of 0.1.0 becomes. */
  readonly planned: number
  /** Of those, the rows the store has already. */
  readonly present: number
  /** The rows it lacks: what a run with `apply` writes. */
  readonly missing: number
  /** The rows this run wrote; none in a dry run. */
  readonly written: number
}

export interface MigrationReport {
  readonly applied: boolean
  readonly tables: readonly TableReport[]
  readonly left: readonly string[]
  readonly notes: readonly string[]
}

/** What the move is asked. */
export interface MigrationOptions {
  readonly owner: string
  readonly botName: string
  /** The bot is a test copy beside 0.1.0 (task 16.10): see the plan's request. */
  readonly copy?: boolean
  /** Writes the rows; without it the move only reads, and reports what it would write. */
  readonly apply: boolean
}

/** The records of the secrets: encrypted with the public key, bound to their places (record 0008); empty when there is no key pair. */
function sealerOf(encrypter: SecretEncrypter | null, at: Date): Sealer {
  const sealed = (
    value: string,
    place: Parameters<SecretEncrypter['encrypt']>[1]
  ): { record: string; keyId: string } => {
    if (encrypter === null) return { record: NOT_SEALED, keyId: NOT_SEALED }
    const record = encrypter.encrypt(value, place)
    return { record, keyId: encrypter.keyIdOf(record) }
  }
  return {
    destinationToken: (botId, destinationId, value) => ({
      botId,
      destinationId,
      ...sealed(value, tokenPlace(botId, destinationId)),
      hint: hintOf(value),
      createdAt: at,
      updatedAt: at
    }),
    apiKey: (userId, provider, value) => ({
      userId,
      provider,
      ...sealed(value, apiKeyPlace(userId, provider)),
      hint: hintOf(value),
      createdAt: at,
      updatedAt: at
    })
  }
}

/**
 * The move of the data and the configuration of 0.1.0 into the owner's bot of the service. It adds the rows the store lacks and changes
 * none, so a second run writes nothing, and a run that stopped halfway is finished by the next; a dry run reads only.
 */
export class LegacyMigration {
  constructor(
    private readonly store: MigrationStore,
    private readonly encrypter: SecretEncrypter | null,
    private readonly clock: Clock
  ) {}

  async run(data: LegacyData, options: MigrationOptions): Promise<MigrationReport> {
    const at = this.clock.now()
    const plan = planMigration(
      data,
      { owner: options.owner, botName: options.botName, at, copy: options.copy === true },
      sealerOf(this.encrypter, at),
      await this.store.publicEntries(libraryAddressesOf(data, legacyConfiguration(data)))
    )
    const pending: { readonly table: MigrationTable; readonly planned: number; readonly toWrite: readonly AnyRow[] }[] =
      []
    for (const table of MIGRATION_TABLES) {
      const rows: readonly AnyRow[] = plan.rows[table]
      const present = await this.store.existing(
        table,
        rows.map((row) => keyOfRow(table, row))
      )
      pending.push({ table, planned: rows.length, toWrite: rows.filter((row) => !present.has(keyOfRow(table, row))) })
    }
    const secretsToStore = pending
      .filter(({ table }) => table === 'botSecrets' || table === 'userApiKeys')
      .some(({ toWrite }) => toWrite.length > 0)
    if (options.apply && secretsToStore && this.encrypter === null) throw new SecretsNotConfigured()

    const tables: TableReport[] = []
    for (const { table, planned, toWrite } of pending) {
      if (options.apply) {
        for (let start = 0; start < toWrite.length; start += BATCH) {
          await this.store.insert(table, toWrite.slice(start, start + BATCH) as MigrationRows[typeof table])
        }
      }
      tables.push({
        table,
        planned,
        present: planned - toWrite.length,
        missing: toWrite.length,
        written: options.apply ? toWrite.length : 0
      })
    }
    return { applied: options.apply, tables, left: plan.left, notes: plan.notes }
  }
}
