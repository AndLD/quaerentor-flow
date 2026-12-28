import {
  type AddDestination,
  botConfigurationSchema,
  NETWORK,
  newChannelTemplate,
  type Destination,
  withNewDestination
} from '@quaerentor/contracts'
import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import { isDeepStrictEqual } from 'node:util'
import type { BotOwner, Bots } from './bots.js'
import { type ChannelCheck, type ChannelRefusal } from './channel-check.js'
import type { DestinationTokenRepository } from './destination-token-repository.js'
import { BOT_FAILURE, type BotFailure, type LimitBreach, type StoredBot, type TokenStatus } from './stored-bot.js'
import { tokenPlace } from './token-place.js'

/** Why a token was not saved, beside what the network's check of it and of its channel says. */
export const TOKEN_FAILURE = {
  /** No such bot of the user, or no such destination in its configuration. */
  NotFound: 'not-found',
  /** The API has no key pair of the secrets configured. */
  NotConfigured: 'not-configured',
  /** A new destination that the configuration does not take: a channel or an id it has already. */
  InvalidDestination: 'invalid-destination'
} as const
export type TokenFailure = typeof TOKEN_FAILURE.NotFound | typeof TOKEN_FAILURE.NotConfigured | ChannelRefusal

/** Why a channel was not added to a bot. */
export type ConnectFailure = TokenFailure | typeof TOKEN_FAILURE.InvalidDestination | BotFailure | LimitBreach

/** The token of `DestinationTokens` among the providers. */
export const DESTINATION_TOKENS = Symbol('DestinationTokens')

/** The API's side of a destination's token: checked against its channel, encrypted with the public key, and never answered back (record 0008). */
export class DestinationTokens {
  constructor(
    private readonly bots: Bots,
    private readonly repository: DestinationTokenRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly check: ChannelCheck,
    private readonly clock: Clock
  ) {}

  async save(
    owner: Pick<BotOwner, 'id'>,
    botId: string,
    destinationId: string,
    token: string,
    telegramBotId?: string
  ): Promise<Result<TokenStatus, TokenFailure>> {
    if (this.encrypter === null) return failed(TOKEN_FAILURE.NotConfigured)
    const destination = await this.destinationOf(owner, botId, destinationId)
    // The digest is sent by the service's bot, and takes no token
    if (destination === undefined || destination.network === NETWORK.Digest) return failed(TOKEN_FAILURE.NotFound)
    const refusal = await this.check.refusalOf(token, destination.channel)
    if (refusal !== null) return failed(refusal)
    const kept = await this.keep(this.encrypter, owner.id, botId, destinationId, token, telegramBotId)
    return kept === null ? failed(TOKEN_FAILURE.NotFound) : succeeded(kept)
  }

  /** Adds a destination to the bot as a new version of its configuration, with its token, once the token serves its channel. */
  async connect(
    owner: Pick<BotOwner, 'id'>,
    botId: string,
    { version, token, destination }: AddDestination,
    telegramBotId?: string
  ): Promise<Result<StoredBot, ConnectFailure>> {
    if (this.encrypter === null) return failed(TOKEN_FAILURE.NotConfigured)
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return bot
    if (!(await this.bots.holds(bot.value, version))) return failed(BOT_FAILURE.StaleVersion)
    const { configuration } = bot.value
    // A copy of a public bot keeps the author's templates until a channel is connected: the first channel of a network takes the first of them (I-193)
    const changed = botConfigurationSchema.safeParse(
      withNewDestination(configuration, destination, (template) =>
        isDeepStrictEqual(template, newChannelTemplate(configuration.language))
      )
    )
    if (!changed.success) return failed(TOKEN_FAILURE.InvalidDestination)
    const refusal = await this.check.refusalOf(token, destination.channel)
    if (refusal !== null) return failed(refusal)
    const saved = await this.bots.update(owner, botId, { version, configuration: changed.data })
    if (!saved.ok) return saved
    const status = await this.keep(this.encrypter, owner.id, botId, destination.id, token, telegramBotId)
    if (status === null) return failed(TOKEN_FAILURE.NotFound)
    return succeeded({ ...saved.value, tokens: [...saved.value.tokens, status] })
  }

  async delete(
    owner: Pick<BotOwner, 'id'>,
    botId: string,
    destinationId: string
  ): Promise<Result<true, typeof TOKEN_FAILURE.NotFound>> {
    const deleted =
      (await this.destinationOf(owner, botId, destinationId)) !== undefined &&
      (await this.repository.delete(botId, destinationId))
    return deleted ? succeeded(true) : failed(TOKEN_FAILURE.NotFound)
  }

  // The status of the token that was kept; none when the bot is not the owner's any more
  private async keep(
    encrypter: SecretEncrypter,
    ownerId: string,
    botId: string,
    destinationId: string,
    token: string,
    telegramBotId: string | undefined
  ): Promise<TokenStatus | null> {
    const record = encrypter.encrypt(token, tokenPlace(botId, destinationId))
    const status = { destinationId, hint: hintOf(token), updatedAt: this.clock.now() }
    const written = await this.repository.save({
      botId,
      ownerId,
      destinationId,
      record,
      hint: status.hint,
      keyId: encrypter.keyIdOf(record),
      at: status.updatedAt,
      ...(telegramBotId !== undefined && { telegramBotId })
    })
    return written ? status : null
  }

  private async destinationOf(
    owner: Pick<BotOwner, 'id'>,
    botId: string,
    destinationId: string
  ): Promise<Destination | undefined> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return undefined
    return bot.value.configuration.destinations.find((destination) => destination.id === destinationId)
  }
}
