import type { Logger } from '@quaerentor/kernel'
import { DEFAULT_LIMITS, NO_LIMIT, type SourceLimit } from '../domain/outside-limit.js'

/** What an admin has set for the limits of the sources: a row replaces the default of the code, and a row with every part off switches the limit off. */
export interface StoredLimits {
  all(): Promise<ReadonlyMap<string, SourceLimit>>
}

/** The limit of a source, as it stands now. */
export interface OutsideLimits {
  limitOf(source: string): Promise<SourceLimit>
}

/** How long a process goes on with the limits it has read before it reads them again: a change of an admin is seen in this time, with no restart. */
export const LIMITS_KEPT_MS = 5000

/**
 * The limits of the code with the changes of the admins over them. The table is small and is read whole, once in a while and not for each
 * request, so that a source with no limit costs no query. A table that cannot be read leaves the limits as they were, or the code's own.
 */
export class SourceLimits implements OutsideLimits {
  private stored: ReadonlyMap<string, SourceLimit> | undefined
  private readAt = Number.NEGATIVE_INFINITY
  private reading: Promise<void> | undefined

  constructor(
    private readonly store: StoredLimits,
    private readonly log: Logger,
    private readonly now: () => number = Date.now
  ) {}

  async limitOf(source: string): Promise<SourceLimit> {
    if (this.now() - this.readAt >= LIMITS_KEPT_MS) await this.read()
    return this.stored?.get(source) ?? DEFAULT_LIMITS[source] ?? NO_LIMIT
  }

  /** Forgets what was read, so that the next request reads the table: the page of the admins (28.5) calls it after a save in its own process. */
  forget(): void {
    this.readAt = Number.NEGATIVE_INFINITY
  }

  /** One read at a time, whoever asks. */
  private read(): Promise<void> {
    this.reading ??= this.store.all().then(
      (rows) => {
        this.stored = rows
        this.readAt = this.now()
        this.reading = undefined
      },
      (error: unknown) => {
        this.readAt = this.now()
        this.reading = undefined
        this.log.warn({ err: error }, 'The limits of the outside sources could not be read: the last ones stand')
      }
    )
    return this.reading
  }
}
