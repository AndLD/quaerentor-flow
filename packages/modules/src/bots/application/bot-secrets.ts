import { hintOf, type SecretCipher } from '@quaerentor/kernel'
import type { DestinationTokenRepository } from './destination-token-repository.js'
import type { RequestSecretRepository } from './request-secret-repository.js'
import { requestSecretName, requestSecretPlace, tokenPlace } from './token-place.js'

/** The token of `BotSecrets` among the providers. */
export const BOT_SECRETS = Symbol('BotSecrets')

/**
 * The runner's side of the tokens and of the secret headers of the data requests: opened just before the call that needs one, and moved to
 * the current key pair by a rotation.
 */
export class BotSecrets {
  constructor(
    private readonly repository: DestinationTokenRepository,
    private readonly requestSecrets: RequestSecretRepository,
    private readonly cipher: SecretCipher
  ) {}

  /** A secret header of a fixed item's request, or nothing when its user set none. */
  async headerOf(botId: string, itemId: string, requestId: string, header: string): Promise<string | null> {
    const name = requestSecretName(itemId, requestId, header)
    const record = await this.requestSecrets.recordOf(botId, name)
    return record === null ? null : this.cipher.decrypt(record, requestSecretPlace(botId, name))
  }

  /** A destination's token, or nothing when its user set none. */
  async tokenOf(botId: string, destinationId: string): Promise<string | null> {
    const record = await this.repository.recordOf(botId, destinationId)
    return record === null ? null : this.cipher.decrypt(record, tokenPlace(botId, destinationId))
  }

  /** Puts the new token of a user's Telegram bot in every destination that holds a copy of its old one (21.10). */
  async replaceCopies(telegramBotId: string, token: string, at: Date): Promise<void> {
    for (const { botId, destinationId } of await this.repository.copiesOf(telegramBotId)) {
      const record = this.cipher.encrypt(token, tokenPlace(botId, destinationId))
      await this.repository.save({
        botId,
        destinationId,
        record,
        hint: hintOf(token),
        keyId: this.cipher.keyIdOf(record),
        at,
        telegramBotId
      })
    }
  }

  /** Deletes every copy of a Telegram bot's token, when the bot is no longer its user's (21.10). */
  dropCopies(telegramBotId: string): Promise<void> {
    return this.repository.deleteCopies(telegramBotId)
  }

  /** Re-encrypts up to `batch` tokens of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    const tokens = await this.repository.ofOtherKeys(currentKeyId, batch)
    if (tokens.length === 0) return this.rotateRequestSecrets(currentKeyId, batch)
    for (const token of tokens) {
      const place = tokenPlace(token.botId, token.destinationId)
      const record = this.cipher.encrypt(this.cipher.decrypt(token.record, place), place)
      await this.repository.replaceRecord({ ...token, record, keyId: this.cipher.keyIdOf(record) }, token.record)
    }
    return tokens.length
  }

  private async rotateRequestSecrets(currentKeyId: string, batch: number): Promise<number> {
    const secrets = await this.requestSecrets.ofOtherKeys(currentKeyId, batch)
    for (const secret of secrets) {
      const place = requestSecretPlace(secret.botId, secret.name)
      const record = this.cipher.encrypt(this.cipher.decrypt(secret.record, place), place)
      await this.requestSecrets.replaceRecord({ ...secret, record, keyId: this.cipher.keyIdOf(record) }, secret.record)
    }
    return secrets.length
  }
}
