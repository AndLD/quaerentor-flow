import { MAX_REQUEST_SECRETS, SECRET_NAME, type SecretUse, secretUsesOf } from '@quaerentor/contracts'
import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import type { BotDraftRepository } from './bot-draft-repository.js'
import type { BotOwner, Bots } from './bots.js'
import type { RequestSecretRepository } from './request-secret-repository.js'
import { TOKEN_FAILURE } from './destination-tokens.js'
import { requestSecretPlace } from './token-place.js'

/** What a page shows of a saved secret. */
export interface RequestSecretStatus {
  readonly name: string
  readonly hint: string
  readonly updatedAt: Date
}

/** Why a secret was not saved or taken away. */
export const REQUEST_SECRET_FAILURE = {
  /** The bot keeps as many secrets as it may. */
  Limit: 'limit',
  /** A request of the bot's settings still uses the name. */
  InUse: 'in-use'
} as const

export type RequestSecretFailure =
  typeof TOKEN_FAILURE.NotFound | typeof TOKEN_FAILURE.NotConfigured | typeof REQUEST_SECRET_FAILURE.Limit

/** A name that cannot be taken away, and the requests that use it. */
export interface RequestSecretInUse {
  readonly failure: typeof REQUEST_SECRET_FAILURE.InUse
  readonly uses: readonly SecretUse[]
}

/** The token of `RequestSecrets` among the providers. */
export const REQUEST_SECRETS = Symbol('RequestSecrets')

/**
 * The API's side of the secrets of a bot's data requests (I-196, product: data requests): each kept by its name apart from the settings,
 * encrypted with the public key as a destination's token is, and never answered back (record 0008). A request uses one as `{secret:NAME}`.
 * The editor of the requests (12.14) calls it.
 */
export class RequestSecrets {
  constructor(
    private readonly bots: Bots,
    private readonly repository: RequestSecretRepository,
    private readonly encrypter: SecretEncrypter | null,
    private readonly clock: Clock,
    private readonly drafts: Pick<BotDraftRepository, 'find'>
  ) {}

  /** Keeps the value of the secret `name` of a bot of the user, in place of its earlier one. */
  async save(
    owner: BotOwner,
    botId: string,
    name: string,
    value: string
  ): Promise<Result<RequestSecretStatus, RequestSecretFailure>> {
    if (this.encrypter === null) return failed(TOKEN_FAILURE.NotConfigured)
    if (!SECRET_NAME.test(name) || !(await this.bots.read(owner, botId)).ok) return failed(TOKEN_FAILURE.NotFound)
    const kept = await this.namedOf(botId)
    if (kept.length >= MAX_REQUEST_SECRETS && !kept.some((secret) => secret.name === name)) {
      return failed(REQUEST_SECRET_FAILURE.Limit)
    }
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

  /** The secrets saved for a bot of the user, their hints only. */
  async list(owner: BotOwner, botId: string): Promise<Result<RequestSecretStatus[], typeof TOKEN_FAILURE.NotFound>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(TOKEN_FAILURE.NotFound)
    const saved = await this.namedOf(botId)
    return succeeded(saved.map(({ name, hint, at }) => ({ name, hint, updatedAt: at })))
  }

  /**
   * Takes away the value of a secret, unless a request of the bot's settings, saved or in its draft, still uses the name: then nothing is
   * taken, and the requests that use it are told.
   */
  async remove(
    owner: BotOwner,
    botId: string,
    name: string
  ): Promise<Result<void, typeof TOKEN_FAILURE.NotFound | RequestSecretInUse>> {
    const bot = await this.bots.read(owner, botId)
    if (!bot.ok) return failed(TOKEN_FAILURE.NotFound)
    const draft = await this.drafts.find(owner.id, botId)
    const uses = [bot.value.configuration, ...(draft === null ? [] : [draft.configuration])]
      .flatMap((configuration) => secretUsesOf(configuration))
      .filter((use) => use.name === name)
    if (uses.length > 0) return failed({ failure: REQUEST_SECRET_FAILURE.InUse, uses })
    await this.repository.delete(botId, name)
    return succeeded(undefined)
  }

  /** The bot's saved secrets that carry a name of this kind: the rows of the older form (`<item>/<request>/<header>`) are not among them. */
  private async namedOf(botId: string): ReturnType<RequestSecretRepository['ofBot']> {
    return (await this.repository.ofBot(botId)).filter((secret) => SECRET_NAME.test(secret.name))
  }
}
