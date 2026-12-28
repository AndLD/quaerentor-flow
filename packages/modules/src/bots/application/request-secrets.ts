import { MAX_REQUEST_SECRETS, SECRET_NAME, type SecretUse, secretOriginsOf, secretUsesOf } from '@quaerentor/contracts'
import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import { BOT_ACCESS } from '../../bot-access/index.js'
import type { BotDraftRepository } from './bot-draft-repository.js'
import type { BotOwner, Bots } from './bots.js'
import type { RequestSecretRepository, StoredRequestSecret } from './request-secret-repository.js'
import { TOKEN_FAILURE } from './destination-tokens.js'
import { sealedTextOf } from './sealed-secret.js'
import { requestSecretPlace } from './token-place.js'

/** What a page shows of a saved secret. */
export interface RequestSecretStatus {
  readonly name: string
  /** The last characters, which the owner and a manager see: another guest's is empty. */
  readonly hint: string
  readonly updatedAt: Date
  /** The origins the secret was given for. */
  readonly origins: readonly string[]
  /** The origins of the requests that use it, in the saved settings or the draft, that it was not given for: only its owner can give it again (22.2). */
  readonly unbound: readonly string[]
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

  /**
   * Keeps the value of the secret `name` of a bot of the user, in place of its earlier one, sealed with the origins it is given for: the runner sends it to those
   * and no other (22.2). Only the owner gives a secret, and the route that calls it asks for that.
   */
  async save(
    owner: BotOwner,
    botId: string,
    name: string,
    value: string,
    origins: readonly string[]
  ): Promise<Result<RequestSecretStatus, RequestSecretFailure>> {
    if (this.encrypter === null) return failed(TOKEN_FAILURE.NotConfigured)
    if (!SECRET_NAME.test(name) || !(await this.bots.read(owner, botId)).ok) return failed(TOKEN_FAILURE.NotFound)
    const kept = await this.namedOf(botId)
    if (kept.length >= MAX_REQUEST_SECRETS && !kept.some((secret) => secret.name === name)) {
      return failed(REQUEST_SECRET_FAILURE.Limit)
    }
    const given = [...new Set(origins)]
    const record = this.encrypter.encrypt(sealedTextOf(value, given), requestSecretPlace(botId, name))
    const at = this.clock.now()
    const hint = hintOf(value)
    const written = await this.repository.save({
      botId,
      ownerId: owner.id,
      name,
      record,
      hint,
      keyId: this.encrypter.keyIdOf(record),
      origins: given,
      at
    })
    if (!written) return failed(TOKEN_FAILURE.NotFound)
    const asked = await this.originsAsked(botId, owner)
    return succeeded(statusOf({ botId, name, record, hint, keyId: '', origins: given, at }, owner, asked))
  }

  /** The secrets saved for a bot of the one who asks, with what each is given for: a hint for the owner, none for a guest. */
  async list(owner: BotOwner, botId: string): Promise<Result<RequestSecretStatus[], typeof TOKEN_FAILURE.NotFound>> {
    if (!(await this.bots.read(owner, botId)).ok) return failed(TOKEN_FAILURE.NotFound)
    const saved = await this.namedOf(botId)
    const asked = await this.originsAsked(botId, owner)
    return succeeded(saved.map((secret) => statusOf(secret, owner, asked)))
  }

  /** The origins of the requests that use each name, in the bot's newest settings and in its draft. */
  private async originsAsked(botId: string, asker: BotOwner): Promise<Map<string, string[]>> {
    const bot = await this.bots.read(asker, botId)
    // A viewer does not read the draft, which is an editor's
    const draft = asker.botAccess === BOT_ACCESS.Viewer ? null : await this.drafts.find(asker.id, botId)
    const configurations = [
      ...(bot.ok ? [bot.value.configuration] : []),
      ...(draft === null ? [] : [draft.configuration])
    ]
    const asked = new Map<string, string[]>()
    for (const { name, origins } of configurations.flatMap((configuration) => secretOriginsOf(configuration))) {
      asked.set(name, [...new Set([...(asked.get(name) ?? []), ...origins])])
    }
    return asked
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

/** What a page shows of a saved secret: the origins it was given for, and those of the requests that use it, in the saved settings and the draft, that it was not. */
function statusOf(
  secret: StoredRequestSecret,
  asker: BotOwner,
  asked: ReadonlyMap<string, readonly string[]>
): RequestSecretStatus {
  const given = secret.origins ?? []
  return {
    name: secret.name,
    hint: asker.botAccess === undefined || asker.botAccess === BOT_ACCESS.Manager ? secret.hint : '',
    updatedAt: secret.at,
    origins: given,
    unbound: (asked.get(secret.name) ?? []).filter((origin) => !given.includes(origin))
  }
}
