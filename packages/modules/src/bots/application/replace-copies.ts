import { hintOf, type SecretEncrypter } from '@quaerentor/kernel'
import type { DestinationTokenRepository } from './destination-token-repository.js'
import { tokenPlace } from './token-place.js'

/** Puts the new token of a user's Telegram bot in every destination that holds a copy of its old one (21.10). */
export async function replaceCopies(
  repository: Pick<DestinationTokenRepository, 'copiesOf' | 'save'>,
  encrypter: SecretEncrypter,
  telegramBotId: string,
  token: string,
  at: Date
): Promise<void> {
  for (const { botId, destinationId } of await repository.copiesOf(telegramBotId)) {
    const record = encrypter.encrypt(token, tokenPlace(botId, destinationId))
    await repository.save({
      botId,
      destinationId,
      record,
      hint: hintOf(token),
      keyId: encrypter.keyIdOf(record),
      at,
      telegramBotId
    })
  }
}
