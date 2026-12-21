import { randomInt } from 'node:crypto'
import { type ChannelConnectionAnswer, CONNECTION_STATE } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import type { BotOwner, Bots } from '../../bots/index.js'
import type { ChatRepository } from '../../service-bot/index.js'
import { addressOf, CONNECTION_LIFETIME_MS, isLive } from './channel.js'
import type { ConnectionRecord, UserBotRecord } from './records.js'
import type { ConnectionRepository, UserBotRepository } from './repositories.js'

/** The token of `ChannelConnections` among the providers. */
export const CHANNEL_CONNECTIONS = Symbol('ChannelConnections')

export const CONNECT_FAILURE = {
  /** No such bot of the user, no such Telegram bot, or nothing to confirm. */
  NotFound: 'not-found',
  /** The user's Telegram account is not joined (21.3), so the service cannot tell what they do. */
  NotJoined: 'not-joined'
} as const
export type ConnectFailure = (typeof CONNECT_FAILURE)[keyof typeof CONNECT_FAILURE]

const answerOf = (connection: ConnectionRecord, bot: UserBotRecord, now: Date): ChannelConnectionAnswer => {
  const { state, problem, channel, sharedWith, expiresAt } = connection
  const over = state !== CONNECTION_STATE.Connected && !isLive(connection, now)
  return {
    connection: {
      state: over ? CONNECTION_STATE.Ended : state,
      bot: { id: bot.id, username: bot.username, name: bot.name },
      expiresAt: expiresAt.toISOString(),
      ...(problem !== undefined && { problem }),
      ...(channel && {
        channel: {
          address: addressOf(channel),
          title: channel.title,
          ...(channel.photo !== undefined && { photo: channel.photo })
        }
      }),
      ...(sharedWith.length > 0 && { sharedWith: [...sharedWith] })
    }
  }
}

/** The API's side of the connecting of a channel (21.10): it starts and ends a wait, which the runner serves. */
export class ChannelConnections {
  constructor(
    private readonly bots: Pick<Bots, 'read'>,
    private readonly userBots: Pick<UserBotRepository, 'find'>,
    private readonly connections: ConnectionRepository,
    private readonly chats: Pick<ChatRepository, 'chatOfUser'>,
    private readonly clock: Clock,
    /** Tells the button of one wait from another's: Telegram answers it with this number */
    private readonly newRequestId: () => number = () => randomInt(1, 2 ** 31)
  ) {}

  async of(owner: BotOwner, botId: string): Promise<Result<ChannelConnectionAnswer, ConnectFailure>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(CONNECT_FAILURE.NotFound)
    return succeeded(await this.current(owner.id, botId))
  }

  async start(
    owner: BotOwner,
    botId: string,
    userBotId: string
  ): Promise<Result<ChannelConnectionAnswer, ConnectFailure>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(CONNECT_FAILURE.NotFound)
    const bot = await this.userBots.find(owner.id, userBotId)
    if (bot === null) return failed(CONNECT_FAILURE.NotFound)
    const chat = await this.chats.chatOfUser(owner.id)
    if (chat === null) return failed(CONNECT_FAILURE.NotJoined)
    const now = this.clock.now()
    const connection: ConnectionRecord = {
      botId,
      userId: owner.id,
      userBotId,
      telegramUserId: chat.chatId,
      state: CONNECTION_STATE.Waiting,
      requestId: this.newRequestId(),
      sharedWith: [],
      createdAt: now,
      expiresAt: new Date(now.getTime() + CONNECTION_LIFETIME_MS)
    }
    await this.connections.start(connection)
    return succeeded(answerOf(connection, bot, now))
  }

  /** The user's word that the channel is the one, though another of their bots publishes to it. */
  async confirm(owner: BotOwner, botId: string): Promise<Result<ChannelConnectionAnswer, ConnectFailure>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(CONNECT_FAILURE.NotFound)
    const connection = await this.connections.ofBot(botId)
    const now = this.clock.now()
    if (connection === null || connection.state !== CONNECTION_STATE.Shared || !isLive(connection, now)) {
      return failed(CONNECT_FAILURE.NotFound)
    }
    const confirmed = {
      ...connection,
      state: CONNECTION_STATE.Confirmed,
      expiresAt: new Date(now.getTime() + CONNECTION_LIFETIME_MS)
    }
    if (!(await this.connections.update(confirmed))) return failed(CONNECT_FAILURE.NotFound)
    return succeeded(await this.current(owner.id, botId))
  }

  async cancel(owner: BotOwner, botId: string): Promise<boolean> {
    return (await this.bots.read(owner, botId)).ok && (await this.connections.delete(botId))
  }

  private async current(userId: string, botId: string): Promise<ChannelConnectionAnswer> {
    const connection = await this.connections.ofBot(botId)
    const bot = connection === null ? null : await this.userBots.find(userId, connection.userBotId)
    return connection === null || bot === null ? {} : answerOf(connection, bot, this.clock.now())
  }
}
