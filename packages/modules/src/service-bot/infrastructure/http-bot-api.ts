import { z } from 'zod'
import type { BotApi } from '../application/bot-api.js'

const answer = z.object({ ok: z.boolean(), result: z.unknown().optional(), description: z.string().optional() })

const SEND_TIMEOUT_MS = 30_000
/** The wait over the long poll's own, for the answer to arrive. */
const POLL_MARGIN_MS = 10_000

/** Telegram's Bot API with the service's own token, which no error names. */
export class HttpBotApi implements BotApi {
  constructor(
    private readonly apiUrl: string,
    private readonly token: string
  ) {}

  async updates(offset: number, seconds: number, signal: AbortSignal): Promise<readonly unknown[]> {
    const result = await this.call(
      'getUpdates',
      { offset, timeout: seconds, allowed_updates: ['message', 'my_chat_member'] },
      AbortSignal.any([signal, AbortSignal.timeout(seconds * 1000 + POLL_MARGIN_MS)])
    )
    return z.array(z.unknown()).parse(result)
  }

  async send(chatId: string, text: string): Promise<void> {
    await this.call(
      'sendMessage',
      { chat_id: chatId, text, link_preview_options: { is_disabled: true } },
      AbortSignal.timeout(SEND_TIMEOUT_MS)
    )
  }

  private async call(method: string, body: object, signal: AbortSignal): Promise<unknown> {
    let response: Response
    try {
      response = await fetch(`${this.apiUrl}/bot${this.token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal
      })
    } catch {
      // The error of `fetch` can hold the address, and the address the token
      throw new Error(`Telegram could not be reached for ${method}`)
    }
    const parsed = answer.safeParse(await response.json().catch(() => null))
    if (!parsed.success || !parsed.data.ok) {
      const why = parsed.success ? (parsed.data.description ?? '') : ''
      throw new Error(`Telegram refused ${method}: ${String(response.status)} ${why}`.trim())
    }
    return parsed.data.result
  }
}
