import type {
  DeletionRepository,
  ErasureStore,
  StoredDeletion
} from '../../../src/account-data/application/deletion-repository.js'

/** The deletions in memory, with the rules of their port; the erasure's store beside it keeps the users it erased. */
export class MemoryDeletions implements DeletionRepository, ErasureStore {
  readonly rows = new Map<string, StoredDeletion>()
  /** The ids of the users erased, in order. */
  readonly erased: string[] = []
  /** The avatars of the users, by id. */
  readonly avatars = new Map<string, string>()

  request(deletion: StoredDeletion): Promise<{ deletion: StoredDeletion; made: boolean }> {
    const known = this.rows.get(deletion.userId)
    if (known !== undefined) return Promise.resolve({ deletion: known, made: false })
    this.rows.set(deletion.userId, deletion)
    return Promise.resolve({ deletion, made: true })
  }

  find(userId: string): Promise<StoredDeletion | null> {
    return Promise.resolve(this.rows.get(userId) ?? null)
  }

  cancel(userId: string, now: Date): Promise<StoredDeletion | null> {
    const found = this.rows.get(userId)
    if (found === undefined || found.eraseAt <= now) return Promise.resolve(null)
    this.rows.delete(userId)
    return Promise.resolve(found)
  }

  bringForward(userId: string, at: Date): Promise<void> {
    const found = this.rows.get(userId)
    if (found !== undefined && found.eraseAt > at) this.rows.set(userId, { ...found, eraseAt: at })
    return Promise.resolve()
  }

  within(from: Date, to: Date): Promise<{ userId: string; eraseAt: Date }[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter(({ eraseAt }) => eraseAt > from && eraseAt <= to)
        .map(({ userId, eraseAt }) => ({ userId, eraseAt }))
    )
  }

  due(now: Date): Promise<string[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter(({ eraseAt }) => eraseAt <= now)
        .sort((a, b) => +a.eraseAt - +b.eraseAt)
        .map(({ userId }) => userId)
    )
  }

  avatarKeyOf(userId: string): Promise<string | null> {
    return Promise.resolve(this.avatars.get(userId) ?? null)
  }

  /** The keys of the bots' pictures that each user has, which a test sets. */
  readonly botImages = new Map<string, string[]>()

  botImageKeysOf(userId: string): Promise<readonly string[]> {
    return Promise.resolve(this.botImages.get(userId) ?? [])
  }

  /** The keys of the pictures of the reports to the support that each user has, which a test sets. */
  readonly supportPictures = new Map<string, string[]>()

  supportPictureKeysOf(userId: string): Promise<readonly string[]> {
    return Promise.resolve(this.supportPictures.get(userId) ?? [])
  }

  erase(userId: string, due: Date): Promise<boolean> {
    const row = this.rows.get(userId)
    if (row === undefined || row.eraseAt > due) return Promise.resolve(false)
    this.rows.delete(userId)
    this.erased.push(userId)
    return Promise.resolve(true)
  }
}
