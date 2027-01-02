import { EMAIL_STATUS, type EmailStatus } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'
import type { EmailLogCursor, EmailLogRepository, SettledEmail, StoredEmail } from '../application/email-log.js'

export class PrismaEmailLogRepository implements EmailLogRepository {
  constructor(private readonly database: Database) {}

  async add(email: StoredEmail): Promise<void> {
    await this.database.emailLog.create({ data: email })
  }

  async settle(messageId: string, status: EmailStatus, detail: string | null): Promise<SettledEmail> {
    const found = await this.database.emailLog.findUnique({
      where: { messageId },
      select: { template: true, at: true }
    })
    if (found === null) return { known: false }
    // A delivery never takes back a bounce or a complaint that came before it, and the same word twice (or at once) changes one row once
    const settled =
      status === EMAIL_STATUS.Delivered
        ? { messageId, status: EMAIL_STATUS.Sent }
        : { messageId, status: { notIn: [status, EMAIL_STATUS.Complained] } }
    const { count } = await this.database.emailLog.updateMany({ where: settled, data: { status, detail } })
    return { known: true, template: found.template, at: found.at, changed: count > 0 }
  }

  async page(status: EmailStatus | undefined, size: number, after?: EmailLogCursor): Promise<readonly StoredEmail[]> {
    const rows = await this.database.emailLog.findMany({
      where: {
        ...(status !== undefined && { status }),
        ...(after && { OR: [{ at: { lt: after.at } }, { at: after.at, id: { lt: after.id } }] })
      },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: size
    })
    // The store holds what this module wrote
    return rows as StoredEmail[]
  }
}
