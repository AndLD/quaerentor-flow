import { type Logger, type SecretCipher, type SecretPlace, SecretRefused } from '@quaerentor/kernel'

/** Moves up to `batch` records of other key pairs than the current one, each in its own short transaction; the number moved, 0 when none is left. */
export type RotationStep = (currentKeyId: string, batch: number) => Promise<number>

/** One place the records are kept, and the step that moves them. */
export interface RotationStore {
  readonly name: string
  readonly rotate: RotationStep
}

/** How many records of a store name a key pair. */
export interface KeyCount {
  readonly store: string
  readonly keyId: string
  readonly records: number
}

/** Counts the records of every store by the key pair they name: never the records themselves. */
export interface KeyCensus {
  count(): Promise<readonly KeyCount[]>
}

/** What a rotation did, and what stopped it. */
export interface RotationResult {
  readonly keyId: string
  readonly moved: ReadonlyMap<string, number>
  /** The stores that could not be moved, each with a reason that holds no record and no value. */
  readonly failed: ReadonlyMap<string, string>
  /** Whether the job was asked to stop before it was done: it stops between batches. */
  readonly stopped: boolean
}

/** Whether the records are all moved, and which still name a key pair. */
export interface RotationCheck {
  readonly keyId: string
  readonly counts: readonly KeyCount[]
  /** The counts that name a key pair the check is about: every one but the current, or the one asked for. */
  readonly named: readonly KeyCount[]
}

/** The place of the probe record that every run makes first; no row is kept there. */
const PROBE_PLACE: SecretPlace = { table: 'secret_rotation', rowId: 'probe', field: 'probe' }
const PROBE_VALUE = 'probe'

/** Batches in a row that leave as many records of other key pairs as before: something else writes them as fast as the job moves them. */
const STALLED_BATCHES = 3

/** What may be told of a failure: a refused record says why, anything else only its kind, since a database error can quote a record. */
export const reasonOf = (error: unknown): string => {
  if (error instanceof SecretRefused) return error.message
  const name = error instanceof Error ? error.name : 'Error'
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  return code === '' ? `${name}, its text left out` : `${name} ${code}, its text left out`
}

/**
 * The job that moves the stored secrets to the current key pair (record 0008, I-124): the users' keys and tokens and the service's keys, in
 * batches of short transactions, until no record names another key pair. A record is moved only while it still holds the record that was
 * read, so a job stopped at any point and started again moves what is left, and a value saved in the meantime is not undone.
 */
export class SecretRotation {
  constructor(
    private readonly stores: readonly RotationStore[],
    private readonly census: KeyCensus,
    private readonly cipher: SecretCipher,
    private readonly log: Logger,
    private readonly batch: number
  ) {}

  /** The key pair that new records are sealed with, and that the private keys of this process must open. */
  currentKeyId(): string {
    const probe = this.cipher.encrypt(PROBE_VALUE, PROBE_PLACE)
    let opened: string
    try {
      opened = this.cipher.decrypt(probe, PROBE_PLACE)
    } catch (error) {
      throw new Error(`The private keys of this process cannot open what its public key seals: ${reasonOf(error)}`, {
        cause: error
      })
    }
    if (opened !== PROBE_VALUE)
      throw new Error('The private keys of this process open what its public key seals as another value')
    return this.cipher.keyIdOf(probe)
  }

  async run(shouldStop: () => boolean = () => false): Promise<RotationResult> {
    const keyId = this.currentKeyId()
    const moved = new Map<string, number>()
    const failed = new Map<string, string>()
    let others = await this.recordsOfOtherKeys(keyId)
    for (const store of this.stores) {
      moved.set(store.name, 0)
      let stalled = 0
      while (!failed.has(store.name)) {
        if (shouldStop()) return { keyId, moved, failed, stopped: true }
        let count: number
        try {
          count = await store.rotate(keyId, this.batch)
        } catch (error) {
          failed.set(store.name, reasonOf(error))
          this.log.error({ store: store.name, reason: failed.get(store.name) }, 'a store of secrets could not be moved')
          break
        }
        if (count === 0) break
        moved.set(store.name, (moved.get(store.name) ?? 0) + count)
        const left = await this.recordsOfOtherKeys(keyId)
        stalled = left < others ? 0 : stalled + 1
        others = left
        this.log.info({ store: store.name, batch: count, left }, 'a batch of secrets moved to the current key pair')
        if (stalled >= STALLED_BATCHES) {
          failed.set(store.name, 'records of other key pairs are written as fast as they are moved')
          this.log.error({ store: store.name }, 'the rotation does not get ahead: is an old public key still in use?')
        }
      }
    }
    return { keyId, moved, failed, stopped: false }
  }

  /**
   * The records that name a key pair other than the current one, by store. `oldKeyId` only says which pair is to be retired: a mistyped id
   * must not make a check clear while records still name another pair, so the verdict is about every pair but the current.
   */
  async check(oldKeyId?: string): Promise<RotationCheck> {
    const keyId = this.currentKeyId()
    if (oldKeyId === keyId) throw new Error(`"${keyId}" is the current key pair: nothing is to be retired`)
    const counts = await this.census.count()
    return { keyId, counts, named: counts.filter((count) => count.keyId !== keyId) }
  }

  private async recordsOfOtherKeys(keyId: string): Promise<number> {
    return (await this.census.count())
      .filter((count) => count.keyId !== keyId)
      .reduce((sum, { records }) => sum + records, 0)
  }
}
