import { randomUUID } from 'node:crypto'
import {
  CONNECTION_PROBLEM,
  CONNECTION_STATE,
  DESTINATION_MODE,
  type ConnectionProblem,
  NETWORK,
  newChannelTemplate
} from '@quaerentor/contracts'
import { hintOf, type Logger } from '@quaerentor/kernel'
import {
  BOT_FAILURE,
  CHANNEL_REFUSAL,
  type Bots,
  type ChannelHolders,
  type DestinationTokens
} from '../../bots/index.js'
import { BOT_ACCESS, type BotGifting, GIFT_KIND, MANAGER_ACT, type ManagerNoticing } from '../../bot-access/index.js'
import { addressOf, isChannel, namesOf } from './channel.js'
import type { ConnectionRecord, FoundChannel } from './records.js'
import { type BotReply, botReplyText, chooseChannelKeyboard, REMOVE_KEYBOARD } from '../domain/replies.js'
import type { BotUpdate, ReplyLanguage } from '../domain/updates.js'
import type { ConnectionRepository, UserBotRepository } from './repositories.js'
import type { TelegramBotsApi } from './telegram-api.js'

/** How much earlier than its wait an update may be, for a clock that is ahead of Telegram's. */
const CLOCK_SLACK_MS = 30_000
const ADMINISTRATOR = 'administrator'
const CHANNEL = 'channel'

/** A version saved meanwhile by the user's own page is read again, once. */
const SAVES = 2

/** Why a connecting failed for good, so that it ends; any other problem lets the user put it right and try again. */
const FINAL: readonly ConnectionProblem[] = [CONNECTION_PROBLEM.Limit, CONNECTION_PROBLEM.TokenRefused]

const PROBLEM_OF_REFUSAL: Readonly<Record<string, ConnectionProblem>> = {
  [CHANNEL_REFUSAL.Token]: CONNECTION_PROBLEM.TokenRefused,
  [CHANNEL_REFUSAL.NotFound]: CONNECTION_PROBLEM.NotAdmin,
  [CHANNEL_REFUSAL.NotAdmin]: CONNECTION_PROBLEM.NotAdmin,
  [CHANNEL_REFUSAL.NoPostRight]: CONNECTION_PROBLEM.NoPostRight,
  [CHANNEL_REFUSAL.NoDeleteRight]: CONNECTION_PROBLEM.NoDeleteRight
}

/**
 * The runner's side of a connecting (21.10): what the user's Telegram bot hears, and the channel it finds, added to the bot of the service
 * with a copy of the bot's token.
 */
export class ConnectChannel {
  constructor(
    private readonly connections: Pick<ConnectionRepository, 'update'>,
    private readonly bots: Pick<Bots, 'read'>,
    private readonly tokens: Pick<DestinationTokens, 'save' | 'connect'>,
    private readonly holders: ChannelHolders,
    private readonly api: Pick<TelegramBotsApi, 'send' | 'chat' | 'photo'>,
    private readonly log: Logger,
    /** Finds the Telegram bot of a connecting, to tell whether it is the owner's: only then does the token's copy follow it (task I-233). */
    private readonly userBots: Pick<UserBotRepository, 'find'>,
    private readonly notices: ManagerNoticing,
    private readonly gifts: BotGifting,
    private readonly newDestinationId: () => string = () => `channel-${randomUUID().slice(0, 8)}`
  ) {}

  /** Whether the wait may go on: a manager's ends with their access, which the owner may end at any time (task I-233). */
  async mayConnect({ botId, byUserId }: ConnectionRecord): Promise<boolean> {
    return byUserId === undefined || this.notices.holds(byUserId, botId)
  }

  /** What the update changes of the wait; only the user's own doings count. */
  async handle(connection: ConnectionRecord, said: BotUpdate, token: string): Promise<ConnectionRecord> {
    if (said.fromId !== connection.telegramUserId) return connection
    const since = connection.createdAt.getTime() - CLOCK_SLACK_MS
    if (said.kind === 'message') {
      const { shared, language } = said
      if (shared === undefined) {
        await this.say(token, connection, 'choose', language, chooseChannelKeyboard(language, connection.requestId))
        return connection
      }
      if (shared.requestId !== connection.requestId || shared.at.getTime() < since) return connection
      return this.found(connection, shared.chatId, token, language)
    }
    const { chatType, status, at, canPost, canDelete, chatId } = said
    if (chatType !== CHANNEL || status !== ADMINISTRATOR || at.getTime() < since) return connection
    if (!canPost) return this.problem(connection, CONNECTION_PROBLEM.NoPostRight)
    if (!canDelete) return this.problem(connection, CONNECTION_PROBLEM.NoDeleteRight)
    return this.found(connection, chatId, token, 'en')
  }

  /** Adds the channel found to the bot, or gives its destination the token where it has one already. */
  async finish(connection: ConnectionRecord, token: string, language: ReplyLanguage = 'en'): Promise<ConnectionRecord> {
    const { channel } = connection
    if (channel === undefined) return this.problem(connection, CONNECTION_PROBLEM.Unavailable)
    const problem = await this.add(connection, channel, token)
    if (problem !== null) return this.problem(connection, problem)
    const connected = await this.keep({ ...connection, state: CONNECTION_STATE.Connected, problem: undefined })
    this.log.info(
      { botId: connection.botId, token: hintOf(token) },
      "a channel was connected by the user's Telegram bot"
    )
    await this.say(token, connection, 'connected', language, REMOVE_KEYBOARD)
    return connected
  }

  private async found(
    connection: ConnectionRecord,
    chatId: string,
    token: string,
    language: ReplyLanguage
  ): Promise<ConnectionRecord> {
    let channel: FoundChannel
    try {
      channel = await this.describe(token, chatId)
    } catch (error) {
      this.log.warn({ err: error }, 'a channel found could not be read')
      return this.problem(connection, CONNECTION_PROBLEM.Unavailable)
    }
    const holders = (await this.holders.holding(namesOf(channel))).filter((holder) =>
      isChannel(holder.channel, channel)
    )
    // The channel of another account is refused, and that account is not named
    if (holders.some((holder) => holder.userId !== connection.userId)) {
      await this.say(token, connection, 'problem', language, REMOVE_KEYBOARD)
      return this.problem(connection, CONNECTION_PROBLEM.OtherUser)
    }
    const others = holders.filter((holder) => holder.botId !== connection.botId)
    // What a manager connects is told nothing of the owner's other bots: a channel that another bot of the owner has is refused as one of another account
    if (others.length > 0 && connection.byUserId !== undefined) {
      await this.say(token, connection, 'problem', language, REMOVE_KEYBOARD)
      return this.problem(connection, CONNECTION_PROBLEM.OtherUser)
    }
    const found = { ...connection, channel, sharedWith: [...new Set(others.map((holder) => holder.botName))] }
    if (others.length === 0) return this.finish(found, token, language)
    const shared = await this.keep({ ...found, state: CONNECTION_STATE.Shared, problem: undefined })
    await this.say(token, connection, 'shared', language, REMOVE_KEYBOARD)
    return shared
  }

  private async describe(token: string, chatId: string): Promise<FoundChannel> {
    const { title, username, photoFileId } = await this.api.chat(token, chatId)
    const photo = photoFileId === undefined ? null : await this.api.photo(token, photoFileId)
    return {
      chatId,
      title,
      ...(username !== undefined && { username }),
      ...(photo !== null && { photo })
    }
  }

  private async add(
    { botId, userId, byUserId, userBotId }: ConnectionRecord,
    channel: FoundChannel,
    token: string
  ): Promise<ConnectionProblem | null> {
    // A manager's connecting is a save of the manager's, under the owner's plan (their access says what they may change, and who is named)
    // A manager whose access ended while the wait went on adds nothing (task I-233)
    if (byUserId !== undefined && !(await this.notices.holds(byUserId, botId))) return CONNECTION_PROBLEM.Unavailable
    const owner = { id: userId, ...(byUserId !== undefined && { by: byUserId, botAccess: BOT_ACCESS.Manager }) }
    // The copy of the token follows the Telegram bot of the owner's only: a manager's own bot is theirs, and what they gave stays with this bot alone
    const telegramBotId = (await this.userBots.find(userId, userBotId)) === null ? undefined : userBotId
    for (let attempt = 1; attempt <= SAVES; attempt += 1) {
      const bot = await this.bots.read(owner, botId)
      if (!bot.ok) return CONNECTION_PROBLEM.Unavailable
      const { configuration, version } = bot.value
      const existing = configuration.destinations.find((destination) => isChannel(destination.channel, channel))
      const destinationId = existing?.id ?? this.newDestinationId()
      const result =
        existing === undefined
          ? await this.tokens.connect(
              owner,
              botId,
              {
                version,
                token,
                destination: {
                  id: destinationId,
                  network: NETWORK.Telegram,
                  channel: addressOf(channel),
                  template: newChannelTemplate(configuration.language),
                  mode: DESTINATION_MODE.Live
                }
              },
              telegramBotId
            )
          : await this.tokens.save(owner, botId, existing.id, token, telegramBotId)
      if (result.ok) {
        // A token of the owner's Telegram bot is the owner's: the manager gave the channel and not the token
        const gave = byUserId !== undefined && telegramBotId === undefined
        await this.gifts.given(botId, GIFT_KIND.ChannelToken, destinationId, gave ? byUserId : null)
        if (byUserId !== undefined) {
          await this.notices.told(byUserId, botId, [
            ...(existing === undefined ? [MANAGER_ACT.ChannelAdded] : []),
            ...(gave ? [MANAGER_ACT.TokenGiven] : [])
          ])
        }
        return null
      }
      const { error } = result
      if (typeof error !== 'string') return CONNECTION_PROBLEM.Limit
      if (error !== BOT_FAILURE.StaleVersion) return PROBLEM_OF_REFUSAL[error] ?? CONNECTION_PROBLEM.Unavailable
    }
    return CONNECTION_PROBLEM.Unavailable
  }

  private problem(connection: ConnectionRecord, problem: ConnectionProblem): Promise<ConnectionRecord> {
    const state = FINAL.includes(problem) ? CONNECTION_STATE.Ended : CONNECTION_STATE.Waiting
    return this.keep({ ...connection, state, problem })
  }

  private async keep(connection: ConnectionRecord): Promise<ConnectionRecord> {
    await this.connections.update(connection)
    return connection
  }

  /** A word that cannot be sent changes nothing: a user who added the bot by the link has not started its chat. */
  private async say(
    token: string,
    { telegramUserId }: ConnectionRecord,
    reply: BotReply,
    language: ReplyLanguage,
    keyboard: object
  ): Promise<void> {
    try {
      await this.api.send(token, telegramUserId, botReplyText(reply, language), keyboard)
    } catch (error) {
      this.log.warn({ err: error, reply }, "a user's Telegram bot could not write to its owner")
    }
  }
}
