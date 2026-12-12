import { z } from 'zod'
import { MessageNotSent, type NetworkPublisher, SEND_FAILURE } from '../application/network-publisher.js'
import { MESSAGE_KIND, type DeliveryMessage } from '../domain/delivery.js'

/** Telegram's answer: a message with its id, or a refusal with its code and, for a limit of requests, the wait it names. */
const answerSchema = z.object({
  ok: z.boolean(),
  result: z.union([z.object({ message_id: z.number() }), z.boolean()]).optional(),
  error_code: z.number().optional(),
  description: z.string().optional(),
  parameters: z.object({ retry_after: z.number().optional() }).optional()
})

const TIMEOUT_MS = 30_000
/** Telegram's statuses of a failure that passes: a limit of requests and the errors of its servers. */
const PASSING = new Set([429, 500, 502, 503, 504])
/** Telegram's answer to a message that is already gone. */
const GONE = /message to delete not found/i

const METHOD: Readonly<Record<DeliveryMessage['kind'], string>> = {
  [MESSAGE_KIND.Photo]: 'sendPhoto',
  [MESSAGE_KIND.Video]: 'sendVideo',
  [MESSAGE_KIND.Text]: 'sendMessage'
}

/** The body of a message: the media with no caption, or the text in HTML without the links' previews (0.1.0's publisher). */
function bodyOf(chat: string, { kind, body }: DeliveryMessage): Record<string, unknown> {
  if (kind === MESSAGE_KIND.Text) {
    return { chat_id: chat, text: body, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }
  }
  return { chat_id: chat, [kind]: body }
}

/** Telegram's Bot API over HTTP (`apiUrl`, a stub's in the tests), with each bot's own token; an error never names the token. */
export class TelegramPublisher implements NetworkPublisher {
  constructor(
    private readonly apiUrl: string,
    private readonly timeoutMs = TIMEOUT_MS
  ) {}

  async send(token: string, chat: string, message: DeliveryMessage): Promise<number> {
    const answer = await this.call(token, METHOD[message.kind], bodyOf(chat, message))
    if (typeof answer.result !== 'object') throw new MessageNotSent(SEND_FAILURE.Lasting, 'Telegram gave no message')
    return answer.result.message_id
  }

  async delete(token: string, chat: string, messageId: number): Promise<void> {
    try {
      await this.call(token, 'deleteMessage', { chat_id: chat, message_id: messageId })
    } catch (error) {
      if (!(error instanceof MessageNotSent && GONE.test(error.message))) throw error
    }
  }

  private async call(
    token: string,
    method: string,
    body: Record<string, unknown>
  ): Promise<z.infer<typeof answerSchema>> {
    let response: Response
    try {
      response = await fetch(`${this.apiUrl}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs)
      })
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError'
      throw new MessageNotSent(
        timedOut ? SEND_FAILURE.Unanswered : SEND_FAILURE.Passing,
        timedOut ? `Telegram did not answer ${method} in time` : `Telegram could not be reached for ${method}`
      )
    }
    const answer = answerSchema.parse(await response.json())
    if (answer.ok) return answer
    const retryAfterMs = answer.parameters?.retry_after === undefined ? undefined : answer.parameters.retry_after * 1000
    throw new MessageNotSent(
      PASSING.has(response.status) ? SEND_FAILURE.Passing : SEND_FAILURE.Lasting,
      `Telegram refused ${method}: ${String(response.status)} ${answer.description ?? ''}`.trim(),
      retryAfterMs
    )
  }
}
