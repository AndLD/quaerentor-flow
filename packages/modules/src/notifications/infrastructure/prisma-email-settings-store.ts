import type { Database } from '../../database/index.js'
import {
  DEFAULT_EMAIL_SETTINGS,
  type EmailSettingsStore,
  type StoredEmailSettings
} from '../application/email-switches.js'

const ROW_ID = 1

export class PrismaEmailSettingsStore implements EmailSettingsStore {
  constructor(private readonly database: Database) {}

  async read(): Promise<StoredEmailSettings> {
    const row = await this.database.emailSettings.findUnique({ where: { id: ROW_ID } })
    return row === null ? DEFAULT_EMAIL_SETTINGS : settingsOf(row)
  }

  async update(change: Partial<StoredEmailSettings>, at: Date): Promise<StoredEmailSettings> {
    // A first change makes the row from the defaults, so that what is not named stays as it was
    return settingsOf(
      await this.database.emailSettings.upsert({
        where: { id: ROW_ID },
        create: { id: ROW_ID, ...DEFAULT_EMAIL_SETTINGS, ...change, updatedAt: at },
        update: { ...change, updatedAt: at }
      })
    )
  }
}

const settingsOf = ({
  everyoneOn,
  oneOn,
  pricePer1000E4,
  warnAt,
  codesBySes
}: StoredEmailSettings): StoredEmailSettings => ({ everyoneOn, oneOn, pricePer1000E4, warnAt, codesBySes })
