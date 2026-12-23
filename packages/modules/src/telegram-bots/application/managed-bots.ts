import { TELEGRAM_BOT_KIND } from '@quaerentor/contracts'
import { type Clock, hintOf, type Logger, type SecretCipher } from '@quaerentor/kernel'
import type { BotSecrets } from '../../bots/index.js'
import type { ChatRepository, ManagedBot, ManagedBotListener, ManagedBotOutcome } from '../../service-bot/index.js'
import type { UserBotRecord } from './records.js'
import { pause } from './pause.js'
import type { UserBotRepository } from './repositories.js'
import type { TelegramBotsApi } from './telegram-api.js'
import { userBotPlace } from './token-place.js'

const TOKEN_TRIES = 3
const RETRY_MS = 2_000

/**
 * The runner's side of the managed bots (21.10): a bot made by the service's link, or a token made anew, is read by the service's bot's
 * token and kept encrypted at once; its new token reaches every destination that holds a copy of the old one.
 */
export class ManagedBots implements ManagedBotListener {
  constructor(
    private readonly repository: UserBotRepository,
    private readonly chats: Pick<ChatRepository, 'chatOfTelegram'>,
    private readonly secrets: Pick<BotSecrets, 'replaceCopies' | 'dropCopies'>,
    private readonly api: Pick<TelegramBotsApi, 'managedBotToken' | 'replaceManagedBotToken'>,
    private readonly cipher: SecretCipher,
    private readonly managerToken: string,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger,
    private readonly wait: (ms: number) => Promise<void> = pause
  ) {}

  async made(telegramUserId: string, bot: ManagedBot): Promise<ManagedBotOutcome> {
    const chat = await this.chats.chatOfTelegram(telegramUserId)
    const known = await this.repository.ofTelegramBot(bot.id)
    const owned = known.find(({ kind, ownerId }) => kind === TELEGRAM_BOT_KIND.Managed && ownerId === telegramUserId)
    // A managed bot whose owner changed is no longer its old user's: its token and its copies go. A token that someone pasted is theirs
    // until BotFather revokes it, and a bot whose owner is the same stays with the account that made it, joined or not
    for (const record of known) {
      if (record.kind === TELEGRAM_BOT_KIND.Managed && record.ownerId !== telegramUserId) {
        await this.secrets.dropCopies(record.id)
        await this.repository.delete(record.id)
      }
    }
    const userId = owned?.userId ?? chat?.userId
    // Anyone may follow the service's link: nothing is read for one who is no user
    if (userId === undefined) return 'ignored'
    const token = await this.tokenOf(bot.id)
    const earlier = owned ?? known.find((record) => record.userId === userId && record.kind === TELEGRAM_BOT_KIND.Own)
    const now = this.clock.now()
    const id = earlier?.id ?? this.newId()
    await this.keep(
      {
        id,
        userId,
        telegramBotId: bot.id,
        ownerId: telegramUserId,
        username: bot.username,
        name: bot.name,
        kind: TELEGRAM_BOT_KIND.Managed,
        createdAt: earlier?.createdAt ?? now,
        updatedAt: now
      },
      token
    )
    this.log.info({ userId }, "a user's managed Telegram bot was kept")
    return earlier === undefined ? 'made' : 'updated'
  }

  /** Makes every managed bot's token anew, for when the service's bot's token leaks: the users' old tokens stop working. */
  async replaceAll(): Promise<{ replaced: number; failed: string[] }> {
    let replaced = 0
    const failed: string[] = []
    for (const record of await this.repository.ofKind(TELEGRAM_BOT_KIND.Managed)) {
      try {
        const token = await this.api.replaceManagedBotToken(this.managerToken, record.telegramBotId)
        await this.keep({ ...record, updatedAt: this.clock.now() }, token)
        replaced += 1
      } catch (error) {
        this.log.error({ err: error, bot: record.username }, "a managed bot's token could not be replaced")
        failed.push(record.username)
      }
    }
    return { replaced, failed }
  }

  /** Re-encrypts up to `batch` tokens of older key pairs with the current one; the number moved, 0 when none is left (record 0008). */
  async rotate(currentKeyId: string, batch: number): Promise<number> {
    return rotateUserBots(this.repository, this.cipher, currentKeyId, batch)
  }

  private async keep(bot: Omit<UserBotRecord, 'record' | 'hint' | 'keyId'>, token: string): Promise<void> {
    const record = this.cipher.encrypt(token, userBotPlace(bot.id))
    await this.repository.save({ ...bot, record, hint: hintOf(token), keyId: this.cipher.keyIdOf(record) })
    await this.secrets.replaceCopies(bot.id, token, this.clock.now())
  }

  /** The service's bot asks a few times: the update is not given again, so a passing failure would lose the bot. */
  private async tokenOf(telegramBotId: string): Promise<string> {
    for (let tried = 1; ; tried += 1) {
      try {
        return await this.api.managedBotToken(this.managerToken, telegramBotId)
      } catch (error) {
        if (tried >= TOKEN_TRIES) throw error
        await this.wait(RETRY_MS)
      }
    }
  }
}

/** The rotation of the bots' tokens, apart from the class: the job that moves them needs no Telegram, no clock and no log (record 0008). */
export async function rotateUserBots(
  repository: Pick<UserBotRepository, 'ofOtherKeys' | 'replaceRecord'>,
  cipher: SecretCipher,
  currentKeyId: string,
  batch: number
): Promise<number> {
  const records = await repository.ofOtherKeys(currentKeyId, batch)
  for (const { id, record } of records) {
    const moved = cipher.encrypt(cipher.decrypt(record, userBotPlace(id)), userBotPlace(id))
    await repository.replaceRecord(id, moved, cipher.keyIdOf(moved), record)
  }
  return records.length
}
