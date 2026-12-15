import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import type { BotOwner, Bots } from './bots.js'
import type { DestinationTokenRepository } from './destination-token-repository.js'
import type { TokenStatus } from './stored-bot.js'
import type { TokenCheck } from './token-check.js'
import { tokenPlace } from './token-place.js'

/** Why a token was not saved. */
export const TOKEN_FAILURE = {
  /** No such bot of the user, or no such destination in its configuration. */
  NotFound: 'not-found',
  /** The network refused the token. */
  Refused: 'refused',
  /** The API has no key pair of the secrets configured. */
  NotConfigured: 'not-configured'
} as const
export type TokenFailure = (typeof TOKEN_FAILURE)[keyof typeof TOKEN_FAILURE]

/** The token of `DestinationTokens` among the providers. */
export const DESTINATION_TOKENS = Symbol('DestinationTokens')

/** The API's side of a destination's token: checked, encrypted with the public key, and never answered back (record 0008). */
export class DestinationTokens {
  constructor(
    private readonly bots: Bots,
    private readonly repository: DestinationTokenRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly check: TokenCheck,
    private readonly clock: Clock
  ) {}

  async save(
    owner: BotOwner,
    botId: string,
    destinationId: string,
    token: string
  ): Promise<Result<TokenStatus, TokenFailure>> {
    if (this.encrypter === null) return failed(TOKEN_FAILURE.NotConfigured)
    if (!(await this.hasDestination(owner, botId, destinationId))) return failed(TOKEN_FAILURE.NotFound)
    if (!(await this.check.isAccepted(token))) return failed(TOKEN_FAILURE.Refused)
    const record = this.encrypter.encrypt(token, tokenPlace(botId, destinationId))
    const status = { destinationId, hint: hintOf(token), updatedAt: this.clock.now() }
    await this.repository.save({
      botId,
      destinationId,
      record,
      hint: status.hint,
      keyId: this.encrypter.keyIdOf(record),
      at: status.updatedAt
    })
    return succeeded(status)
  }

  async delete(
    owner: BotOwner,
    botId: string,
    destinationId: string
  ): Promise<Result<true, typeof TOKEN_FAILURE.NotFound>> {
    const deleted =
      (await this.hasDestination(owner, botId, destinationId)) && (await this.repository.delete(botId, destinationId))
    return deleted ? succeeded(true) : failed(TOKEN_FAILURE.NotFound)
  }

  private async hasDestination(owner: BotOwner, botId: string, destinationId: string): Promise<boolean> {
    const bot = await this.bots.read(owner, botId)
    return bot.ok && bot.value.configuration.destinations.some((destination) => destination.id === destinationId)
  }
}
