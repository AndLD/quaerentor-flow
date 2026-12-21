import { z } from 'zod'
import {
  TELEGRAM_FAILURE,
  TelegramCallFailed,
  type TelegramBotProfile,
  type TelegramBotsApi,
  type TelegramChatProfile,
  type TelegramFailure
} from '../application/telegram-api.js'

const answer = z.object({ ok: z.boolean(), result: z.unknown().optional() })
const profile = z.object({
  id: z.number().int(),
  is_bot: z.literal(true),
  username: z.string(),
  first_name: z.string()
})
const chatAnswer = z.object({
  title: z.string(),
  username: z.string().optional(),
  photo: z.object({ small_file_id: z.string() }).optional()
})
const fileAnswer = z.object({ file_path: z.string(), file_size: z.number().optional() })

const TIMEOUT_MS = 10_000
/** The wait over a long poll's own, for the answer to arrive. */
const POLL_MARGIN_MS = 10_000
/** A chat's small picture is 160 by 160 pixels: well under this. */
const MAX_PHOTO_BYTES = 64 * 1024

/** Telegram answers a wrong token 401 and a malformed one 404. */
const failureOf = (status: number): TelegramFailure => {
  if (status === 401 || status === 404) return TELEGRAM_FAILURE.Refused
  return status === 409 ? TELEGRAM_FAILURE.Busy : TELEGRAM_FAILURE.Unavailable
}

/** Telegram's Bot API (`apiUrl`, a stub's in the tests) with whatever bot's token a call names; no error names it. */
export class HttpTelegramBotsApi implements TelegramBotsApi {
  constructor(private readonly apiUrl: string) {}

  async me(token: string): Promise<TelegramBotProfile> {
    const { id, username, first_name: name } = this.parsed(profile, await this.call(token, 'getMe', {}))
    return { id: String(id), username, name }
  }

  async updates(token: string, offset: number, seconds: number, signal: AbortSignal): Promise<readonly unknown[]> {
    const result = await this.call(
      token,
      'getUpdates',
      // No `allowed_updates`: Telegram keeps what is named for the next asker, and a user's own bot may be another program's too. The
      // default holds the messages and the changes of the bot's membership
      { offset, timeout: seconds },
      AbortSignal.any([signal, AbortSignal.timeout(seconds * 1000 + POLL_MARGIN_MS)])
    )
    return this.parsed(z.array(z.unknown()), result)
  }

  async send(token: string, chatId: string, text: string, replyMarkup?: object): Promise<void> {
    await this.call(token, 'sendMessage', {
      chat_id: chatId,
      text,
      ...(replyMarkup && { reply_markup: replyMarkup })
    })
  }

  async chat(token: string, chatId: string): Promise<TelegramChatProfile> {
    const result = await this.call(token, 'getChat', { chat_id: chatId })
    const { title, username, photo } = this.parsed(chatAnswer, result)
    return {
      title,
      ...(username !== undefined && { username }),
      ...(photo !== undefined && { photoFileId: photo.small_file_id })
    }
  }

  async photo(token: string, fileId: string): Promise<string | null> {
    try {
      const file = this.parsed(fileAnswer, await this.call(token, 'getFile', { file_id: fileId }))
      if ((file.file_size ?? 0) > MAX_PHOTO_BYTES) return null
      const response = await fetch(`${this.apiUrl}/file/bot${token}/${file.file_path}`, {
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      if (!response.ok) return null
      const bytes = Buffer.from(await response.arrayBuffer())
      // Telegram keeps a chat's picture as a JPEG
      return bytes.length > MAX_PHOTO_BYTES ? null : `data:image/jpeg;base64,${bytes.toString('base64')}`
    } catch {
      return null
    }
  }

  managedBotToken(managerToken: string, telegramBotId: string): Promise<string> {
    return this.tokenBy(managerToken, 'getManagedBotToken', telegramBotId)
  }

  replaceManagedBotToken(managerToken: string, telegramBotId: string): Promise<string> {
    return this.tokenBy(managerToken, 'replaceManagedBotToken', telegramBotId)
  }

  private async tokenBy(managerToken: string, method: string, telegramBotId: string): Promise<string> {
    const result = await this.call(managerToken, method, { user_id: Number(telegramBotId) })
    return this.parsed(z.string().min(1), result)
  }

  private parsed<Shape extends z.ZodType>(shape: Shape, result: unknown): z.infer<Shape> {
    const parsed = shape.safeParse(result)
    if (!parsed.success) {
      throw new TelegramCallFailed(TELEGRAM_FAILURE.Unavailable, 'Telegram answered in a shape not known')
    }
    return parsed.data
  }

  private async call(token: string, method: string, body: object, signal?: AbortSignal): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(`${this.apiUrl}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: signal ?? AbortSignal.timeout(TIMEOUT_MS)
      })
    } catch {
      // The error of `fetch` can hold the address, and the address the token
      throw new TelegramCallFailed(TELEGRAM_FAILURE.Unavailable, `Telegram could not be reached for ${method}`)
    }
    const parsed = answer.safeParse(await response.json().catch(() => null))
    if (!parsed.success || !parsed.data.ok) {
      throw new TelegramCallFailed(failureOf(response.status), `Telegram refused ${method}: ${String(response.status)}`)
    }
    return parsed.data.result
  }
}
