import type { UserTelegramBots } from '@quaerentor/contracts'
import { answerOf } from '@/lib/api/answer-of'
import { createServerApi } from '@/lib/api/server-client'

/** The Telegram bots the visitor made or gave, and whether their Telegram account is joined, asked of the API on the server. */
export async function readTelegramBots(): Promise<UserTelegramBots> {
  const api = await createServerApi()
  return answerOf(await api.GET('/account/telegram-bots'), 'the Telegram bots')
}
