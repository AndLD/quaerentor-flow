import { SERVICE_BOT_CHECK } from '@quaerentor/contracts'
import type { Database } from '../../database/index.js'

/** Whether the last look at the service's Telegram bot found it refused or silent; a bot never looked at, or last seen well, is taken as answering. */
export async function serviceBotIsDown(database: Database): Promise<boolean> {
  const check = await database.serviceCheck.findUnique({ where: { target: SERVICE_BOT_CHECK } })
  return check !== null && check.badAt !== null && (check.okAt === null || check.badAt > check.okAt)
}
