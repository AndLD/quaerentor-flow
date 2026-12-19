import { FIXED_ITEM_KIND } from '@quaerentor/contracts'
import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import type { BotOwner, Bots } from './bots.js'
import type { RequestSecretRepository } from './request-secret-repository.js'
import { TOKEN_FAILURE } from './destination-tokens.js'
import { requestSecretName, requestSecretPlace } from './token-place.js'

/** Where a secret header goes: a fixed item of the bot, one of its requests, and a header that request names as secret. */
export interface RequestSecretTarget {
  readonly itemId: string
  readonly requestId: string
  readonly header: string
}

/** What a page shows of a saved secret header. */
export interface RequestSecretStatus {
  readonly name: string
  readonly hint: string
  readonly updatedAt: Date
}

/** Why a secret header was not saved. */
export type RequestSecretFailure = typeof TOKEN_FAILURE.NotFound | typeof TOKEN_FAILURE.NotConfigured

/** The token of `RequestSecrets` among the providers. */
export const REQUEST_SECRETS = Symbol('RequestSecrets')

/**
 * The API's side of the headers of the data requests that hold a user's key (product: data requests): encrypted with the public key as a
 * destination's token is, and never answered back (record 0008). The editor of the requests (12.14) calls it.
 */
export class RequestSecrets {
  constructor(
    private readonly bots: Bots,
    private readonly repository: RequestSecretRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly clock: Clock
  ) {}

  async save(
    owner: BotOwner,
    botId: string,
    target: RequestSecretTarget,
    value: string
  ): Promise<Result<RequestSecretStatus, RequestSecretFailure>> {
    if (this.encrypter === null) return failed(TOKEN_FAILURE.NotConfigured)
    if (!(await this.namesSecret(owner, botId, target))) return failed(TOKEN_FAILURE.NotFound)
    const name = requestSecretName(target.itemId, target.requestId, target.header)
    const record = this.encrypter.encrypt(value, requestSecretPlace(botId, name))
    const status = { name, hint: hintOf(value), updatedAt: this.clock.now() }
    await this.repository.save({
      botId,
      name,
      record,
      hint: status.hint,
      keyId: this.encrypter.keyIdOf(record),
      at: status.updatedAt
    })
    return succeeded(status)
  }

  /** The saved secret headers of a bot of the user, their hints only. */
  async list(owner: BotOwner, botId: string): Promise<Result<RequestSecretStatus[], typeof TOKEN_FAILURE.NotFound>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(TOKEN_FAILURE.NotFound)
    const saved = await this.repository.ofBot(botId)
    return succeeded(saved.map(({ name, hint, at }) => ({ name, hint, updatedAt: at })))
  }

  /** Whether the bot of the user has the item, its request, and the header among the request's secret ones. */
  private async namesSecret(
    owner: BotOwner,
    botId: string,
    { itemId, requestId, header }: RequestSecretTarget
  ): Promise<boolean> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return false
    const item = bot.value.configuration.topics
      .flatMap((topic) => topic.fixedItems)
      .find((fixed) => fixed.id === itemId)
    if (item?.kind !== FIXED_ITEM_KIND.Api) return false
    const request = item.requests.find((one) => one.id === requestId)
    return request?.secretHeaders.some((name) => name.toLowerCase() === header.toLowerCase()) ?? false
  }
}
