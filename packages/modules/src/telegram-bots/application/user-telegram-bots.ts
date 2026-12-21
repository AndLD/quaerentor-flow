import { TELEGRAM_BOT_KIND, type UserTelegramBot, type UserTelegramBots } from '@quaerentor/contracts'
import { type Clock, failed, hintOf, type Result, type SecretEncrypter, succeeded } from '@quaerentor/kernel'
import type { ChatRepository } from '../../service-bot/index.js'
import type { UserBotRecord } from './records.js'
import type { UserBotRepository } from './repositories.js'
import { TELEGRAM_FAILURE, TelegramCallFailed, type TelegramBotsApi } from './telegram-api.js'
import { userBotPlace } from './token-place.js'

/** The token of `UserTelegramBotsOfUser` among the providers. */
export const USER_TELEGRAM_BOTS = Symbol('UserTelegramBots')

/** Telegram lets one person own about 20 bots, 40 with Premium; the service keeps no more. */
export const MAX_BOTS_OF_A_USER = 40

export const USER_BOT_FAILURE = {
  NotConfigured: 'not-configured',
  Refused: 'refused',
  Unavailable: 'unavailable',
  Limit: 'limit'
} as const
export type UserBotFailure = (typeof USER_BOT_FAILURE)[keyof typeof USER_BOT_FAILURE]

export const userBotOf = ({ id, username, name, kind, hint }: UserBotRecord): UserTelegramBot => ({
  id,
  username,
  name,
  kind,
  hint
})

/** The API's side of a user's own Telegram bots (21.10): the list, and a token the user pastes, checked and encrypted. */
export class UserTelegramBotsOfUser {
  constructor(
    private readonly repository: UserBotRepository,
    private readonly chats: Pick<ChatRepository, 'chatOfUser'>,
    private readonly api: Pick<TelegramBotsApi, 'me'>,
    private readonly encrypter: SecretEncrypter | null,
    /** The service's own Telegram bot, without the `@`; empty where the service has none */
    private readonly managerName: string,
    /** Whether Telegram refuses the service's bot now (task 21.13): no bot is made by its link then */
    private readonly managerDown: () => Promise<boolean>,
    private readonly clock: Clock,
    private readonly newId: () => string,
    /** The destinations that hold a copy of a bot's token; absent where secrets cannot be kept */
    private readonly copies: { replaceCopies: (userBotId: string, token: string, at: Date) => Promise<void> } | null
  ) {}

  async list(userId: string): Promise<UserTelegramBots> {
    const [chat, bots, down] = await Promise.all([
      this.chats.chatOfUser(userId),
      this.repository.list(userId),
      this.managerName === '' ? false : this.managerDown()
    ])
    return {
      ...(this.managerName !== '' && !down && { manager: this.managerName }),
      ...(down && { managerDown: true as const }),
      joined: chat !== null,
      bots: bots.map(userBotOf)
    }
  }

  async add(userId: string, token: string): Promise<Result<UserTelegramBot, UserBotFailure>> {
    // Without the service's bot no channel can be connected, and nothing tells its own token from a user's
    if (this.encrypter === null || this.managerName === '') return failed(USER_BOT_FAILURE.NotConfigured)
    let profile
    try {
      profile = await this.api.me(token)
    } catch (error) {
      if (!(error instanceof TelegramCallFailed)) throw error
      return failed(
        error.failure === TELEGRAM_FAILURE.Refused ? USER_BOT_FAILURE.Refused : USER_BOT_FAILURE.Unavailable
      )
    }
    // The service's own bot is no user's bot: its updates are the service's alone
    if (profile.username.toLowerCase() === this.managerName.toLowerCase()) return failed(USER_BOT_FAILURE.Refused)
    const bots = await this.repository.list(userId)
    const earlier = bots.find((bot) => bot.telegramBotId === profile.id)
    if (earlier === undefined && bots.length >= MAX_BOTS_OF_A_USER) return failed(USER_BOT_FAILURE.Limit)
    const id = earlier?.id ?? this.newId()
    const record = this.encrypter.encrypt(token, userBotPlace(id))
    const now = this.clock.now()
    const saved: UserBotRecord = {
      id,
      userId,
      telegramBotId: profile.id,
      username: profile.username,
      name: profile.name,
      kind: earlier?.kind ?? TELEGRAM_BOT_KIND.Own,
      ...(earlier?.ownerId !== undefined && { ownerId: earlier.ownerId }),
      record,
      hint: hintOf(token),
      keyId: this.encrypter.keyIdOf(record),
      createdAt: earlier?.createdAt ?? now,
      updatedAt: now
    }
    await this.repository.save(saved)
    // A token made anew in BotFather and pasted here reaches the channels that the old one served
    await this.copies?.replaceCopies(id, token, now)
    return succeeded(userBotOf(saved))
  }
}
