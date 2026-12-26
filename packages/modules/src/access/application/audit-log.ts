import type { AuditAction, AuditTarget } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import type { AuditFilter, AuditRecord, AuditRepository } from './audit-repository.js'

export const AUDIT_LOG = Symbol('AuditLog')

/** How many entries a page of the log holds. */
export const AUDIT_PAGE_SIZE = 50

/** An action to keep: who did it (none is the server's command), what, to which object, and what was set. */
export interface AuditedAction {
  readonly actorId: string | null
  readonly action: AuditAction
  readonly target: { readonly type: AuditTarget; readonly id: string | null }
  readonly change?: Readonly<Record<string, unknown>>
}

/** A page of the log, and the place the next one begins after; none on the last one. */
export interface AuditPage {
  readonly entries: readonly AuditRecord[]
  readonly next: { readonly at: Date; readonly id: string } | null
}

/** The audit log of the admins' actions (task 13.8): entries are added and read, never changed or deleted. */
export class AuditLog {
  constructor(
    private readonly entries: AuditRepository,
    private readonly clock: Clock,
    private readonly newId: () => string
  ) {}

  record({ change = {}, ...action }: AuditedAction): Promise<void> {
    return this.entries.add({ id: this.newId(), at: this.clock.now(), change, ...action })
  }

  /** The entries of these actions made from `from` to `to`, the oldest first: what tells which admin made a change that a record of it names only by its moment. */
  between(
    actions: readonly AuditAction[],
    from: Date,
    to: Date,
    size = AUDIT_PAGE_SIZE
  ): Promise<readonly AuditRecord[]> {
    return this.entries.between(actions, from, to, size)
  }

  async search(filter: AuditFilter): Promise<AuditPage> {
    const found = await this.entries.page(filter, AUDIT_PAGE_SIZE + 1)
    const entries = found.slice(0, AUDIT_PAGE_SIZE)
    const last = entries.at(-1)
    return { entries, next: found.length > AUDIT_PAGE_SIZE && last ? { at: last.at, id: last.id } : null }
  }
}
