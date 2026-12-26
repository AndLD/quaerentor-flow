import { AUDIT_TARGET } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import { Prisma } from '../../generated/prisma/client.js'
import type { AuditFilter, AuditRecord, AuditRepository, NewAuditEntry } from '../application/audit-repository.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type AuditRow = Prisma.AuditEntryGetPayload<object>

/** The audit log in the store (task 13.8). */
export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly database: Database) {}

  async add({ target, change, ...entry }: NewAuditEntry): Promise<void> {
    await this.database.auditEntry.create({
      data: { ...entry, targetType: target.type, targetId: target.id, change: change as Prisma.InputJsonObject }
    })
  }

  async page({ action, admin, target, after }: AuditFilter, size: number): Promise<readonly AuditRecord[]> {
    const actors = admin === undefined || admin === '' ? undefined : await this.actorsMatching(admin)
    const rows = await this.database.auditEntry.findMany({
      where: {
        ...(action !== undefined && { action }),
        ...(actors !== undefined && { actorId: { in: actors } }),
        ...(target !== undefined && target !== '' && { targetId: target }),
        ...(after !== undefined && {
          OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }]
        })
      },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: size
    })
    return this.recordsOf(rows)
  }

  async between(actions: readonly string[], from: Date, to: Date, size: number): Promise<readonly AuditRecord[]> {
    const rows = await this.database.auditEntry.findMany({
      where: { action: { in: [...actions] }, at: { gte: from, lte: to } },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
      take: size
    })
    return this.recordsOf(rows)
  }

  private async recordsOf(rows: readonly AuditRow[]): Promise<AuditRecord[]> {
    const emails = await this.emailsOf(
      rows.flatMap((row) => [
        ...(row.actorId === null ? [] : [row.actorId]),
        ...(row.targetType === AUDIT_TARGET.User && row.targetId !== null ? [row.targetId] : [])
      ])
    )
    return rows.map((row) => ({
      id: row.id,
      at: row.at,
      actor: row.actorId === null ? null : { id: row.actorId, email: emails.get(row.actorId) ?? null },
      action: row.action,
      target: {
        type: row.targetType,
        id: row.targetId,
        email: row.targetType === AUDIT_TARGET.User ? (emails.get(row.targetId ?? '') ?? null) : null
      },
      change: row.change as Readonly<Record<string, unknown>>
    }))
  }

  /** The admins of the log whose email holds the text, or the one whose whole id it is. */
  private async actorsMatching(text: string): Promise<string[]> {
    const escaped = text.replaceAll(/[\\%_]/g, '\\$&')
    // Only those who acted are looked among: they are few, however many the users are
    const acted = await this.database.auditEntry.groupBy({ by: ['actorId'], where: { actorId: { not: null } } })
    const users = await this.database.user.findMany({
      where: {
        id: { in: acted.flatMap((entry) => entry.actorId ?? []) },
        email: { contains: escaped, mode: 'insensitive' }
      },
      select: { id: true }
    })
    // An erased admin's entries stay findable by their id
    return [...users.map((user) => user.id), ...(UUID.test(text) ? [text] : [])]
  }

  private async emailsOf(ids: readonly string[]): Promise<Map<string, string | null>> {
    const users = await this.database.user.findMany({
      where: { id: { in: [...new Set(ids.filter((id) => UUID.test(id)))] } },
      select: { id: true, email: true }
    })
    return new Map(users.map((user) => [user.id, user.email]))
  }
}
