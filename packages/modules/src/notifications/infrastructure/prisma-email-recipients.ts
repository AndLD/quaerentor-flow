import type { Database } from '../../database/index.js'
import type { EmailRecipient, EmailRecipients } from '../application/email-recipients.js'

export class PrismaEmailRecipients implements EmailRecipients {
  constructor(private readonly database: Database) {}

  async find(userId: string): Promise<EmailRecipient | null> {
    const user = await this.database.user.findUnique({ where: { id: userId }, select: { email: true, language: true } })
    return user?.email ? { email: user.email, language: user.language } : null
  }
}
