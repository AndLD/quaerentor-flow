import { type Logger, PassingFailure } from '@quaerentor/kernel'
import { networkFailureOf } from '../../http/index.js'
import type { AlarmChannel } from '../application/alarm-channel.js'

export interface AlarmChatSettings {
  /** The bot's token and the chat's id; either empty turns the chat off. */
  readonly token: string
  readonly chatId: string
  /** The address of Telegram's Bot API. */
  readonly apiUrl: string
  /** The website's address, whose admin area a message links to; empty for no link. */
  readonly siteUrl: string
}

const TIMEOUT_MS = 10_000

/** The alarm chat in Telegram. The token is in the address of the call and in no error. */
export function createAlarmChannel(settings: AlarmChatSettings, log: Logger): AlarmChannel {
  const { token, chatId, apiUrl, siteUrl } = settings
  if (token === '' || chatId === '') {
    return {
      send: () => {
        log.warn({}, 'an alarm was not sent: the alarm chat is not set')
        return Promise.resolve()
      }
    }
  }
  return {
    async send(text, path = '/admin') {
      const link = siteUrl === '' ? '' : `\n${siteUrl.replace(/\/$/, '')}/en${path}`
      const answer = await fetch(`${apiUrl}/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: `${text}${link}`, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      }).catch((error: unknown) => {
        // Not asked again here: the message may have been delivered, and the queue tries the job again
        throw new PassingFailure(`Telegram could not be reached: ${networkFailureOf(error)}`)
      })
      // Nothing of the answer is read, and its connection is freed
      await answer.body?.cancel()
      if (answer.ok) return
      const reason = `Telegram refused the alarm with ${String(answer.status)}`
      if (answer.status === 429 || answer.status >= 500) throw new PassingFailure(reason)
      throw new Error(reason)
    }
  }
}
