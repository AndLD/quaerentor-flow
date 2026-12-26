import { API_ERROR_CODE } from '@quaerentor/contracts'

const CONFLICT = 409

/** What a reader gives for a bot whose stored settings this version cannot read (I-179): its page says so. */
export const UNREADABLE_BOT = 'unreadable'

/** Whether an answer of the API says that the bot's stored settings cannot be read. */
export function isUnreadableBot({ response, error }: { response: { status: number }; error?: unknown }): boolean {
  return (
    response.status === CONFLICT && (error as { code?: unknown } | undefined)?.code === API_ERROR_CODE.BotUnreadable
  )
}
