import { CONNECTION_PROBLEM, CONNECTION_STATE, offeredLanguages } from '@quaerentor/contracts'
import type { Clock, Logger, SecretCipher } from '@quaerentor/kernel'
import type { ChatRepository } from '../../service-bot/index.js'
import { isLive } from './channel.js'
import type { ConnectionRecord } from './records.js'
import { botUpdateOf } from '../domain/updates.js'
import type { ConnectChannel } from './connect-channel.js'
import { pause } from './pause.js'
import type { ConnectionRepository, UserBotRepository } from './repositories.js'
import { TELEGRAM_FAILURE, TelegramCallFailed, type TelegramBotsApi } from './telegram-api.js'
import { userBotPlace } from './token-place.js'

/** How often the runner looks for new waits. */
const LOOK_MS = 2_000
/** How long one request waits for an update: a wait that was ended or replaced is seen after it at the latest. */
const WAIT_SECONDS = 5
const RETRY_MS = 5_000

/**
 * Serves the waits of the connecting of channels (21.10): for each, the updates of the user's Telegram bot are asked for while the wait
 * goes on, and only then; one asker for a bot, as Telegram takes no second.
 */
export class WatchConnections {
  private readonly serving = new Map<string, Promise<void>>()

  constructor(
    private readonly connections: Pick<ConnectionRepository, 'pending' | 'ofBot' | 'update'>,
    private readonly userBots: Pick<UserBotRepository, 'find'>,
    private readonly chats: Pick<ChatRepository, 'chatOfUser'>,
    private readonly connect: Pick<ConnectChannel, 'handle' | 'finish' | 'mayConnect'>,
    private readonly api: Pick<TelegramBotsApi, 'updates'>,
    private readonly cipher: Pick<SecretCipher, 'decrypt'>,
    private readonly clock: Clock,
    private readonly log: Logger,
    private readonly wait: (ms: number, signal: AbortSignal) => Promise<void> = pause
  ) {}

  async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      try {
        await this.look(signal)
      } catch (error) {
        this.log.warn({ err: error }, 'the waits for channels could not be read')
      }
      await this.wait(LOOK_MS, signal)
    }
    await Promise.all(this.serving.values())
  }

  /** Starts serving each wait that no one serves. */
  async look(signal: AbortSignal): Promise<void> {
    for (const { botId, userBotId } of await this.connections.pending(this.clock.now())) {
      if (this.serving.has(userBotId)) continue
      const served = this.serve(botId, userBotId, signal)
        .catch((error: unknown) => {
          this.log.warn({ err: error, botId }, 'a wait for a channel failed')
        })
        .finally(() => {
          this.serving.delete(userBotId)
        })
      this.serving.set(userBotId, served)
    }
  }

  /** The waits served now, to wait for them in a test. */
  async served(): Promise<void> {
    await Promise.all(this.serving.values())
  }

  private async serve(botId: string, userBotId: string, signal: AbortSignal): Promise<void> {
    let offset = 0
    let token = ''
    while (!signal.aborted) {
      const connection = await this.connections.ofBot(botId)
      if (connection === null || connection.userBotId !== userBotId || !isLive(connection, this.clock.now())) break
      if (connection.state === CONNECTION_STATE.Shared) break
      if (!(await this.connect.mayConnect(connection))) {
        await this.connections.update({ ...connection, state: CONNECTION_STATE.Ended })
        break
      }
      // Only the account that is joined now is listened to: one that left, or joined another account, ends the wait
      // (the account of a manager who connects a channel to the bot of another is the manager's own)
      if (
        (await this.chats.chatOfUser(connection.byUserId ?? connection.userId))?.chatId !== connection.telegramUserId
      ) {
        await this.connections.update({ ...connection, state: CONNECTION_STATE.Ended })
        break
      }
      const bot =
        (await this.userBots.find(connection.byUserId ?? connection.userId, userBotId)) ??
        (await this.userBots.find(connection.userId, userBotId))
      if (bot === null) break
      token = this.cipher.decrypt(bot.record, userBotPlace(bot.id))
      if (connection.state === CONNECTION_STATE.Confirmed) {
        await this.connect.finish(connection, token)
        continue
      }
      const updates = await this.updatesOf(connection, token, offset, signal)
      if (updates === null) break
      offset = await this.answer(connection, updates, token, offset)
    }
    // What was answered is confirmed, so that a later wait of the same bot does not hear it again
    if (offset > 0 && !signal.aborted) await this.api.updates(token, offset, 0, signal).catch(() => undefined)
  }

  /** The updates that wait; nothing when the wait ended for good. */
  private async updatesOf(
    connection: ConnectionRecord,
    token: string,
    offset: number,
    signal: AbortSignal
  ): Promise<readonly unknown[] | null> {
    try {
      return await this.api.updates(token, offset, WAIT_SECONDS, signal)
    } catch (error) {
      if (!(error instanceof TelegramCallFailed)) throw error
      if (error.failure === TELEGRAM_FAILURE.Unavailable) {
        await this.wait(RETRY_MS, signal)
        return []
      }
      const problem =
        error.failure === TELEGRAM_FAILURE.Busy ? CONNECTION_PROBLEM.BotBusy : CONNECTION_PROBLEM.TokenRefused
      await this.connections.update({ ...connection, state: CONNECTION_STATE.Ended, problem })
      return null
    }
  }

  private async answer(
    connection: ConnectionRecord,
    updates: readonly unknown[],
    token: string,
    offset: number
  ): Promise<number> {
    let next = offset
    let current = connection
    for (const payload of updates) {
      const { id, said } = botUpdateOf(payload, offeredLanguages())
      if (id !== undefined) next = id + 1
      // A wait that is over, or one that asks the user, hears no more
      if (said === undefined || current.state !== CONNECTION_STATE.Waiting) continue
      try {
        current = await this.connect.handle(current, said, token)
      } catch (error) {
        this.log.error({ err: error }, "an update of a user's Telegram bot could not be answered")
      }
    }
    return next
  }
}
