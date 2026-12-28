import { botConfigurationSchema, SECRET_NAME, secretOriginsOf } from '@quaerentor/contracts'
import { SecretRefused, type SecretCipher } from '@quaerentor/kernel'
import type { DestinationTokenRepository } from './destination-token-repository.js'
import { replaceCopies } from './replace-copies.js'
import type { RequestSecretRepository, StoredRequestSecret } from './request-secret-repository.js'
import { readSealedText, type SealedSecret, sealedTextOf } from './sealed-secret.js'
import { requestSecretPlace, tokenPlace } from './token-place.js'

/** What a move of the stored secrets did: those it moved, and those whose record did not open. */
export interface Moved {
  readonly moved: number
  readonly failed: number
}

/** The token of `BotSecrets` among the providers. */
export const BOT_SECRETS = Symbol('BotSecrets')

/**
 * The runner's side of the tokens and of the secrets of the data requests: opened just before the call that needs one, and moved to
 * the current key pair by a rotation.
 */
export class BotSecrets {
  constructor(
    private readonly repository: DestinationTokenRepository,
    private readonly requestSecrets: RequestSecretRepository,
    private readonly cipher: SecretCipher
  ) {}

  /**
   * A secret of a bot's data requests with the origins it may be sent to, or nothing when its user gave the name no value (I-196). Its origins are none for a
   * secret that is not yet bound (22.2), which no origin matches.
   */
  async secretOf(botId: string, name: string): Promise<SealedSecret | null> {
    const record = await this.requestSecrets.recordOf(botId, name)
    return record === null ? null : this.openSecret(record, botId, name)
  }

  /**
   * Binds the secrets that were kept before 22.2 to the origins of the requests that use them in the newest settings of their bot (22.2), up to `batch` of them.
   * Only a runner opens a record, so it is the runner that does it, when it starts. It may be run again: a secret that has origins is not touched, one saved
   * meanwhile keeps its own, and a secret that no request uses is bound to nothing. A record that does not open is counted and left: nothing about it is told.
   */
  bindStored(batch: number): Promise<Moved> {
    return this.moveEach(this.requestSecrets.ofUnbound(batch), async (secret) => {
      // A row of the older form of the name (`<item>/<request>/<header>`) is never read: it only leaves the list of what is not bound
      if (!SECRET_NAME.test(secret.name)) return this.requestSecrets.bind({ ...secret, origins: [] }, secret.record)
      const origins = await this.originsOfNewestSettings(secret)
      const opened = this.openSecret(secret.record, secret.botId, secret.name)
      const record = this.cipher.encrypt(
        sealedTextOf(opened.value, origins),
        requestSecretPlace(secret.botId, secret.name)
      )
      return this.requestSecrets.bind({ ...secret, record, keyId: this.cipher.keyIdOf(record), origins }, secret.record)
    })
  }

  /**
   * Gives the secrets that 22.2 bound back the form that 0.2.10 reads, a value alone, and takes their origins away (the way back from 0.2.11): the record that a
   * secret of 0.2.11 holds is not one that a version before reads as a key.
   */
  unbindStored(batch: number): Promise<Moved> {
    return this.moveEach(this.requestSecrets.ofBound(batch), async (secret) => {
      if (!SECRET_NAME.test(secret.name)) return this.requestSecrets.unbind({ ...secret, origins: null }, secret.record)
      const opened = this.openSecret(secret.record, secret.botId, secret.name)
      const record = this.cipher.encrypt(opened.value, requestSecretPlace(secret.botId, secret.name))
      return this.requestSecrets.unbind(
        { ...secret, record, keyId: this.cipher.keyIdOf(record), origins: null },
        secret.record
      )
    })
  }

  private async moveEach(
    secrets: Promise<StoredRequestSecret[]>,
    move: (secret: StoredRequestSecret) => Promise<boolean>
  ): Promise<Moved> {
    let moved = 0
    let failed = 0
    for (const secret of await secrets) {
      try {
        if (await move(secret)) moved += 1
      } catch (error) {
        if (!(error instanceof SecretRefused)) throw error
        failed += 1
      }
    }
    return { moved, failed }
  }

  private openSecret(record: string, botId: string, name: string): SealedSecret {
    const opened = readSealedText(this.cipher.decrypt(record, requestSecretPlace(botId, name)))
    if (opened === null) throw new SecretRefused('the record holds neither a value nor its origins')
    return opened
  }

  /** The origins of the requests that use the secret in the newest settings of its bot; none when the settings cannot be read, so that nothing is sent. */
  private async originsOfNewestSettings(secret: StoredRequestSecret): Promise<string[]> {
    const settings = botConfigurationSchema.safeParse(await this.requestSecrets.newestSettingsOf(secret.botId))
    if (!settings.success) return []
    return [...(secretOriginsOf(settings.data).find(({ name }) => name === secret.name)?.origins ?? [])]
  }

  /** A destination's token, or nothing when its user set none. */
  async tokenOf(botId: string, destinationId: string): Promise<string | null> {
    const record = await this.repository.recordOf(botId, destinationId)
    return record === null ? null : this.cipher.decrypt(record, tokenPlace(botId, destinationId))
  }

  /** Puts the new token of a user's Telegram bot in every destination that holds a copy of its old one (21.10). */
  replaceCopies(telegramBotId: string, token: string, at: Date): Promise<void> {
    return replaceCopies(this.repository, this.cipher, telegramBotId, token, at)
  }

  /** Deletes every copy of a Telegram bot's token, when the bot is no longer its user's (21.10). */
  dropCopies(telegramBotId: string): Promise<void> {
    return this.repository.deleteCopies(telegramBotId)
  }

  /** Re-encrypts up to `batch` tokens of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    const moved = await this.rotateTokens(currentKeyId, batch)
    return moved > 0 ? moved : this.rotateRequestSecrets(currentKeyId, batch)
  }

  /** The same for the destinations' tokens alone. */
  async rotateTokens(currentKeyId: string, batch: number): Promise<number> {
    const tokens = await this.repository.ofOtherKeys(currentKeyId, batch)
    for (const token of tokens) {
      const place = tokenPlace(token.botId, token.destinationId)
      const record = this.cipher.encrypt(this.cipher.decrypt(token.record, place), place)
      await this.repository.replaceRecord({ ...token, record, keyId: this.cipher.keyIdOf(record) }, token.record)
    }
    return tokens.length
  }

  /** The same for the secrets of the data requests alone. */
  async rotateRequestSecrets(currentKeyId: string, batch: number): Promise<number> {
    const secrets = await this.requestSecrets.ofOtherKeys(currentKeyId, batch)
    for (const secret of secrets) {
      const place = requestSecretPlace(secret.botId, secret.name)
      const record = this.cipher.encrypt(this.cipher.decrypt(secret.record, place), place)
      await this.requestSecrets.replaceRecord({ ...secret, record, keyId: this.cipher.keyIdOf(record) }, secret.record)
    }
    return secrets.length
  }
}
