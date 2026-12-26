import type { AuditAction, AuditTarget } from '@quaerentor/contracts'

/** An entry as it is added. */
export interface NewAuditEntry {
  readonly id: string
  readonly at: Date
  readonly actorId: string | null
  readonly action: AuditAction
  readonly target: { readonly type: AuditTarget; readonly id: string | null }
  readonly change: Readonly<Record<string, unknown>>
}

/** An entry as it is read, with the emails of its admin and of a user who is its target, while their accounts exist. */
export interface AuditRecord {
  readonly id: string
  readonly at: Date
  readonly actor: { readonly id: string; readonly email: string | null } | null
  readonly action: string
  readonly target: { readonly type: string; readonly id: string | null; readonly email: string | null }
  readonly change: Readonly<Record<string, unknown>>
}

/** What a reader of the log asks for; `admin` is part of an email or a whole id, `target` a whole id. */
export interface AuditFilter {
  readonly action?: string | undefined
  readonly admin?: string | undefined
  readonly target?: string | undefined
  readonly after?: { readonly at: Date; readonly id: string } | undefined
}

/** The store of the log: it adds and reads, and has no way to change or remove an entry. */
export interface AuditRepository {
  add(entry: NewAuditEntry): Promise<void>
  /** The newest entries first that pass the filter, after the cursor when one is given, at most `size`. */
  page(filter: AuditFilter, size: number): Promise<readonly AuditRecord[]>
  /** The entries of these actions made from `from` to `to` (both included), the oldest first, at most `size`. */
  between(actions: readonly string[], from: Date, to: Date, size: number): Promise<readonly AuditRecord[]>
}
