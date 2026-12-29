import { SERVICE_CHECK_REASON, type ServiceCheckReason } from '@quaerentor/contracts'
import { z } from 'zod'
import { networkFailureOf } from '../../http/index.js'
import type { BotApi, BotDescriber } from '../application/bot-api.js'

const answer = z.object({ ok: z.boolean(), result: z.unknown().optional(), description: z.string().optional() })

const SEND_TIMEOUT_MS = 30_000
/** The wait over the long poll's own, for the answer to arrive. */
const POLL_MARGIN_MS = 10_000

/**
 * The calls that may be made again when the first got no answer at all: they change nothing at Telegram. `sendMessage` is not among them, as
 * a message whose answer was lost may have been delivered.
 */
const ASKED_AGAIN = new Set(['getMe', 'getUpdates', 'setMyDescription'])

/** Telegram's Bot API with the service's own token, which no error names. */
export class HttpBotApi implements BotApi, BotDescriber {
  constructor(
    private readonly apiUrl: string,
    private readonly token: string
  ) {}

  async updates(offset: number, seconds: number, signal: AbortSignal): Promise<readonly unknown[]> {
    const result = await this.call(
      'getUpdates',
      { offset, timeout: seconds, allowed_updates: ['message', 'my_chat_member', 'managed_bot'] },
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

  async describe(description: string, languageCode?: string): Promise<void> {
    await this.call(
      'setMyDescription',
      { description, ...(languageCode !== undefined && { language_code: languageCode }) },
      AbortSignal.timeout(SEND_TIMEOUT_MS)
    )
  }

  /** Whether Telegram answers the bot's token, and why not: a request that costs nothing (task 21.7). */
  async check(): Promise<ServiceCheckReason | null> {
    try {
      await this.call('getMe', {}, AbortSignal.timeout(SEND_TIMEOUT_MS))
      return null
    } catch (error) {
      // A token that Telegram does not know is answered 401 or 404
      return error instanceof Error && /refused getMe: 40[14]/.test(error.message)
        ? SERVICE_CHECK_REASON.Refused
        : SERVICE_CHECK_REASON.Unavailable
    }
  }

  private async call(method: string, body: object, signal: AbortSignal): Promise<unknown> {
    const response = await this.fetched(method, body, signal)
    const parsed = answer.safeParse(await response.json().catch(() => null))
    if (!parsed.success || !parsed.data.ok) {
      const why = parsed.success ? (parsed.data.description ?? '') : ''
      throw new Error(`Telegram refused ${method}: ${String(response.status)} ${why}`.trim())
    }
    return parsed.data.result
  }

  /**
   * The request, made again at once when it failed before any answer came, and no wait ran out: a connection that Telegram closed while it
   * idled in the pool fails the first request over it, and the next one opens a new connection (I-150).
   */
  private async fetched(method: string, body: object, signal: AbortSignal): Promise<Response> {
    let failure = ''
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        return await fetch(`${this.apiUrl}/bot${this.token}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal
        })
      } catch (error) {
        failure = networkFailureOf(error)
        if (!ASKED_AGAIN.has(method) || signal.aborted) break
      }
    }
    // The error of `fetch` can hold the address, and the address the token: only its name and code are told, and it is no cause
    throw new Error(`Telegram could not be reached for ${method}: ${failure}`)
  }
}
