import { randomInt } from 'node:crypto'
import { type ChannelConnectionAnswer, CONNECTION_STATE, type UserTelegramBot } from '@quaerentor/contracts'
import { type Clock, failed, type Result, succeeded } from '@quaerentor/kernel'
import { actorOf } from '../../bot-access/index.js'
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

/** Whether the person who asks began the wait: the owner began one with no `byUserId`, a manager one that names them. */
const beganBy = (connection: ConnectionRecord, owner: Pick<BotOwner, 'by'>): boolean => connection.byUserId === owner.by

/** The API's side of the connecting of a channel (21.10): it starts and ends a wait, which the runner serves. */
export class ChannelConnections {
  constructor(
    private readonly bots: Pick<Bots, 'read'>,
    private readonly userBots: Pick<UserBotRepository, 'find'>,
    private readonly connections: ConnectionRepository,
    private readonly chats: Pick<ChatRepository, 'chatOfUser'>,
    private readonly clock: Clock,
    /** The ids of the user's Telegram bots whose token the bot has a copy of: what a manager of the bot may connect a channel with besides their own (task I-233). */
    private readonly usedBy: (botId: string) => Promise<readonly string[]> = () => Promise.resolve([]),
    /** Tells the button of one wait from another's: Telegram answers it with this number */
    private readonly newRequestId: () => number = () => randomInt(1, 2 ** 31)
  ) {}

  async of(owner: BotOwner, botId: string): Promise<Result<ChannelConnectionAnswer, ConnectFailure>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(CONNECT_FAILURE.NotFound)
    return succeeded(await this.current(owner, botId))
  }

  async start(
    owner: BotOwner,
    botId: string,
    userBotId: string
  ): Promise<Result<ChannelConnectionAnswer, ConnectFailure>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(CONNECT_FAILURE.NotFound)
    // The person who connects is who asks: their Telegram bot, and their joined Telegram account, which is the one listened to. A manager may also use a Telegram
    // bot of the owner's that this bot already uses, and no other (task I-233)
    const by = actorOf(owner)
    const bot = await this.botOf(owner, by, botId, userBotId)
    if (bot === null) return failed(CONNECT_FAILURE.NotFound)
    const chat = await this.chats.chatOfUser(by)
    if (chat === null) return failed(CONNECT_FAILURE.NotJoined)
    const now = this.clock.now()
    const connection: ConnectionRecord = {
      botId,
      userId: owner.id,
      ...(by !== owner.id && { byUserId: by }),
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
    // A wait belongs to whoever began it: a manager does not confirm the owner's (task I-233)
    if (
      connection === null ||
      !beganBy(connection, owner) ||
      connection.state !== CONNECTION_STATE.Shared ||
      !isLive(connection, now)
    ) {
      return failed(CONNECT_FAILURE.NotFound)
    }
    const confirmed = {
      ...connection,
      state: CONNECTION_STATE.Confirmed,
      expiresAt: new Date(now.getTime() + CONNECTION_LIFETIME_MS)
    }
    if (!(await this.connections.update(confirmed))) return failed(CONNECT_FAILURE.NotFound)
    return succeeded(await this.current(owner, botId))
  }

  /** The owner's Telegram bots that the bot uses, for a manager to choose among beside their own: no hint of a token. */
  async usedOf(owner: BotOwner, botId: string): Promise<Result<UserTelegramBot[], typeof CONNECT_FAILURE.NotFound>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(CONNECT_FAILURE.NotFound)
    const records = await Promise.all((await this.usedBy(botId)).map((id) => this.userBots.find(owner.id, id)))
    return succeeded(
      records.flatMap((record) =>
        record === null
          ? []
          : [{ id: record.id, username: record.username, name: record.name, kind: record.kind, hint: '' }]
      )
    )
  }

  async cancel(owner: BotOwner, botId: string): Promise<boolean> {
    if (!(await this.bots.read(owner, botId)).ok) return false
    const connection = await this.connections.ofBot(botId)
    return connection !== null && beganBy(connection, owner) && (await this.connections.delete(botId))
  }

  /** The Telegram bot of the person, else, for a manager, one of the owner's that the bot uses. */
  private async botOf(owner: BotOwner, by: string, botId: string, userBotId: string): Promise<UserBotRecord | null> {
    const own = await this.userBots.find(by, userBotId)
    if (own !== null || by === owner.id) return own
    return (await this.usedBy(botId)).includes(userBotId) ? this.userBots.find(owner.id, userBotId) : null
  }

  private async current(owner: BotOwner, botId: string): Promise<ChannelConnectionAnswer> {
    const connection = await this.connections.ofBot(botId)
    const bot =
      connection === null
        ? null
        : ((await this.userBots.find(connection.byUserId ?? owner.id, connection.userBotId)) ??
          (await this.userBots.find(owner.id, connection.userBotId)))
    if (connection === null || bot === null || !beganBy(connection, owner)) return {}
    // The names of the owner's other bots that publish to the same channel are the owner's to read
    const shown = owner.by === undefined ? connection : { ...connection, sharedWith: [] }
    return answerOf(shown, bot, this.clock.now())
  }
}
