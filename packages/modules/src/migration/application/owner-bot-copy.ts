import { telegramTargetOf } from '@quaerentor/contracts'
import { API_KEY_PROVIDER } from '@quaerentor/contracts'
import { hintOf, type Clock, type SecretEncrypter } from '@quaerentor/kernel'
import type { LegacyData } from '../domain/legacy-data.js'
import type { ChatDirectory, TelegramBot, TelegramChat } from './chat-directory.js'
import { COPY_NAMES, CopyRefused, copyOf, sharedWith, topicOf, type CopyValues } from './copy-data.js'
import type { CopyStore } from './copy-store.js'
import { channelsOf } from './legacy-configuration.js'
import { LegacyMigration, type MigrationReport } from './legacy-migration.js'
import type { MigrationStore } from './migration-rows.js'
import { copyBotId } from './plan-migration.js'

export interface CopyOptions {
  /** The user whose bot the copy becomes; without it, the one user who holds the built-in role. */
  readonly owner?: string
  readonly botName: string
  readonly apply: boolean
}

/** A chat of Telegram and the topic of it that an address names: two topics of one group are two places. */
const placeOf = ({ id }: TelegramChat, address: string): string => `${String(id)}/${String(topicOf(address) ?? '')}`

/** What the copy did, or with `apply` off would do. */
export interface CopyReport {
  readonly migration: MigrationReport
  /** The copy's Telegram bot and the channel it posts to. */
  readonly bot: TelegramBot
  readonly channel: TelegramChat
  /** The channels of 0.1.0, which the copy does not touch. */
  readonly kept: readonly TelegramChat[]
  readonly tavily: boolean
  /** The copy is in the service already, and this run leaves it as it is. */
  readonly present: boolean
  readonly warnings: readonly string[]
}

/**
 * The copy of the bot of 0.1.0 into the service, to run beside it with a test channel (task 16.10): the move of 0.1.0 with the copy's own
 * channel, bot and keys and no delivery, refused when anything that would post is 0.1.0's.
 */
export class OwnerBotCopy {
  constructor(
    private readonly store: MigrationStore & CopyStore,
    private readonly chats: ChatDirectory,
    private readonly encrypter: SecretEncrypter | null,
    private readonly clock: Clock
  ) {}

  async run(data: LegacyData, copy: CopyValues, options: CopyOptions): Promise<CopyReport> {
    const shared = sharedWith(data, copy)
    if (shared.length > 0) throw new CopyRefused(shared)
    const { bot, channel, kept } = await this.ask(data, copy)
    const owner = await this.ownerOf(options.owner)
    await this.checkPresentBot(owner, copy)
    const warnings = await this.checkAccountKeys(owner, copy)
    const migration = await new LegacyMigration(this.store, this.encrypter, this.clock).run(copyOf(data, copy), {
      owner,
      botName: options.botName,
      apply: options.apply,
      copy: true
    })
    const present = migration.tables.some((table) => table.table === 'bots' && table.present > 0)
    return { migration, bot, channel, kept, tavily: copy.tavilyKey !== '', present, warnings }
  }

  /** The copy's bot and channel and 0.1.0's channels by Telegram's own ids; refused when they meet, or the bot cannot post and delete. */
  private async ask(
    data: LegacyData,
    copy: CopyValues
  ): Promise<{ bot: TelegramBot; channel: TelegramChat; kept: TelegramChat[] }> {
    const bot = await this.chats.bot(copy.botToken)
    const channel = await this.chats.chat(copy.botToken, telegramTargetOf(copy.channel).chat)
    const publisher = String(data.environment['PUBLISHER_BOT_TOKEN'])
    const kept: TelegramChat[] = []
    const places: string[] = []
    for (const name of channelsOf(data)) {
      const chat = await this.chats.chat(publisher, telegramTargetOf(name).chat)
      kept.push(chat)
      places.push(placeOf(chat, name))
    }
    if (places.includes(placeOf(channel, copy.channel))) {
      throw new CopyRefused([`${COPY_NAMES.channel} is a channel of 0.1.0 under another name: the copy needs its own`])
    }
    if (topicOf(copy.channel) !== undefined && !channel.forum) {
      throw new CopyRefused([`${COPY_NAMES.channel} names a topic, and the chat is not a group with topics`])
    }
    // The admin chat is written by one of its two names; Telegram's answer for the test channel gives both
    const names = [String(channel.id), ...(channel.username === null ? [] : [`@${channel.username.toLowerCase()}`])]
    const adminChat = (data.environment['ADMIN_CHAT_ID'] ?? '').trim().toLowerCase()
    if (topicOf(copy.channel) === undefined && names.includes(adminChat)) {
      throw new CopyRefused([
        `${COPY_NAMES.channel} is the admin chat of 0.1.0 under another name: the copy needs its own`
      ])
    }
    const rights = await this.chats.rights(copy.botToken, channel.id, bot.id)
    // In a group an administrator has no separate right to post: Telegram names none
    if ((!channel.group && !rights.post) || !rights.remove) {
      throw new CopyRefused([
        "the copy's Telegram bot must be an admin of the test channel who may post and delete messages"
      ])
    }
    return { bot, channel, kept }
  }

  private async ownerOf(named: string | undefined): Promise<string> {
    if (named !== undefined) {
      if (await this.store.userExists(named)) return named
      throw new CopyRefused(['--owner is no user of the service: sign in to the website first'])
    }
    const [owner, ...more] = await this.store.superAdmins()
    if (owner === undefined || more.length > 0) {
      throw new CopyRefused(['the service has not exactly one super-admin: name the owner with --owner <user id>'])
    }
    return owner
  }

  /** A copy that is there keeps its channel and token, as no row is changed: a file that names others is refused. */
  private async checkPresentBot(owner: string, copy: CopyValues): Promise<void> {
    const present = await this.store.destinationOf(copyBotId(owner))
    if (present === null) return
    const otherToken = present.tokenHint !== null && present.tokenHint !== hintOf(copy.botToken)
    if (present.channel !== copy.channel || otherToken) {
      throw new CopyRefused([
        `the copy is in the service already with another channel or another bot than the file's, and this script changes nothing of it: change them on the website, or put the old values back`
      ])
    }
  }

  /**
   * The keys are the account's, not the bot's, and the move changes no row: a key of Gemini that the account holds already is the one the
   * copy would use, so another one than the file's is refused. Another key of Tavily is only said.
   */
  private async checkAccountKeys(owner: string, copy: CopyValues): Promise<string[]> {
    const held = await this.store.apiKeyHints(owner)
    const differs = (provider: string, value: string): boolean =>
      held.has(provider) && held.get(provider) !== hintOf(value)
    if (differs(API_KEY_PROVIDER.Gemini, copy.geminiKey)) {
      throw new CopyRefused([
        `the account holds another key of Gemini than ${COPY_NAMES.geminiKey}, and the copy would use it: delete it on the website's settings, then run this again`
      ])
    }
    return copy.tavilyKey !== '' && differs(API_KEY_PROVIDER.Tavily, copy.tavilyKey)
      ? [`the account holds another key of Tavily than ${COPY_NAMES.tavilyKey}, and the copy uses the account's`]
      : []
  }
}
