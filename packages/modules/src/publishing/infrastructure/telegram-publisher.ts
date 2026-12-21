import { telegramTargetOf } from '@quaerentor/contracts'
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
/** Telegram's statuses of a token it does not take (401, or 404 for one of no bot) and of a bot put out of the chat. */
const NO_ACCESS = new Set([401, 403, 404])
/** Telegram's words, with a 400, of a chat the bot cannot reach or may not post in. */
const NO_RIGHTS =
  /chat not found|not enough rights|have no rights|need administrator rights|CHAT_WRITE_FORBIDDEN|CHAT_ADMIN_REQUIRED/i
/** Telegram's answer to a message that is already gone. */
const GONE = /message to delete not found/i

/** What Telegram says of a topic that takes no message, in words of its own for the run's page. */
const TOPIC_REFUSALS: readonly (readonly [RegExp, string])[] = [
  [/message thread not found|TOPIC_DELETED/i, 'the topic of the group is gone, or the address names a wrong one'],
  [/TOPIC_CLOSED/i, 'the topic of the group is closed']
]

const plainly = (description: string): string => {
  const words = TOPIC_REFUSALS.find(([said]) => said.test(description))?.[1]
  return words === undefined ? description : `${description} (${words})`
}

const METHOD: Readonly<Record<DeliveryMessage['kind'], string>> = {
  [MESSAGE_KIND.Photo]: 'sendPhoto',
  [MESSAGE_KIND.Video]: 'sendVideo',
  [MESSAGE_KIND.Text]: 'sendMessage'
}

/** How deep the causes of a failed `fetch` are looked into for the code of its network error. */
const CAUSE_DEPTH = 3
/** A code of a network error, as `ECONNRESET` or `UND_ERR_SOCKET`: nothing else of an error may be told, as its text can hold the address. */
const NETWORK_CODE = /^[A-Z][A-Z0-9_]+$/

/** The code of the network error under a failed `fetch`, if it names one. */
function codeOf(error: unknown): string | undefined {
  let current = error
  for (let depth = 0; depth < CAUSE_DEPTH && typeof current === 'object' && current !== null; depth += 1) {
    const { code, cause } = current as { readonly code?: unknown; readonly cause?: unknown }
    if (typeof code === 'string' && NETWORK_CODE.test(code)) return code
    current = cause
  }
  return undefined
}

/** The body of a message: the media with no caption, or the text in HTML without the links' previews (0.1.0's publisher). */
function bodyOf(address: string, { kind, body }: DeliveryMessage): Record<string, unknown> {
  const { chat, topic } = telegramTargetOf(address)
  const target = { chat_id: chat, ...(topic !== undefined && { message_thread_id: topic }) }
  if (kind === MESSAGE_KIND.Text) {
    return { ...target, text: body, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }
  }
  return { ...target, [kind]: body }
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
      await this.call(token, 'deleteMessage', { chat_id: telegramTargetOf(chat).chat, message_id: messageId })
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
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new MessageNotSent(SEND_FAILURE.Unanswered, `Telegram did not answer ${method} in time`)
      }
      const code = codeOf(error)
      throw new MessageNotSent(
        SEND_FAILURE.Passing,
        `Telegram could not be reached for ${method}${code === undefined ? '' : `: ${code}`}`
      )
    }
    const answer = answerSchema.parse(await response.json())
    if (answer.ok) return answer
    const retryAfterMs = answer.parameters?.retry_after === undefined ? undefined : answer.parameters.retry_after * 1000
    throw new MessageNotSent(
      PASSING.has(response.status) ? SEND_FAILURE.Passing : SEND_FAILURE.Lasting,
      `Telegram refused ${method}: ${String(response.status)} ${plainly(answer.description ?? '')}`.trim(),
      retryAfterMs,
      NO_ACCESS.has(response.status) || NO_RIGHTS.test(answer.description ?? ''),
      response.status === 403,
      response.status === 401 || response.status === 404
    )
  }
}
