import type { SecretPlace } from '@quaerentor/kernel'

/** Where a user's Telegram bot's token is kept: a record opens only there (record 0008). */
export const userBotPlace = (id: string): SecretPlace => ({ table: 'user_telegram_bots', rowId: id, field: 'token' })
