import { z } from 'zod'
import type { TokenCheck } from '../application/token-check.js'

/** Telegram's answer to `getMe`: whether the token belongs to a bot. */
const getMeAnswer = z.object({ ok: z.boolean(), result: z.object({ is_bot: z.boolean() }).optional() })

const TIMEOUT_MS = 10_000
const REFUSALS = [401, 404]

/** Asks Telegram's Bot API (`apiUrl`, a stub's in the tests) whether a token works; a refused token is an answer, not an error. */
export class TelegramTokenCheck implements TokenCheck {
  constructor(private readonly apiUrl: string) {}

  async isAccepted(token: string): Promise<boolean> {
    const response = await fetch(`${this.apiUrl}/bot${token}/getMe`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    // Telegram answers a wrong token 401 and a malformed one 404; any other failure is its own, and says nothing of the token
    if (!response.ok && !REFUSALS.includes(response.status))
      throw new Error(`Telegram answered ${String(response.status)}`)
    const answer = getMeAnswer.parse(await response.json())
    return answer.ok && answer.result?.is_bot === true
  }
}
