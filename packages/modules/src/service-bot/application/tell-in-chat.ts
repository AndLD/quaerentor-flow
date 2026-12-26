import { type ChatNoticeJob, chatNoticeQueue } from '@quaerentor/contracts'
import { describeError, type JobQueue, type Logger, NOTIFICATION_KIND } from '@quaerentor/kernel'
import type { ReplyLanguage } from '../domain/incoming.js'
import type { BotApi } from './bot-api.js'
import type { ChatRepository } from './chat-repository.js'

/** The token of `TellInChat` among the providers. */
export const TELL_IN_CHAT = Symbol('TellInChat')

/** What the notice needs to know of its user: the language and the time zone of their account. */
export interface ChatUser {
  readonly language: ReplyLanguage
  readonly timeZone: string
}

const DATE_LOCALE: Readonly<Record<ReplyLanguage, string>> = {
  uk: 'uk-UA',
  en: 'en-GB',
  ru: 'ru-RU',
  fr: 'fr-FR',
  de: 'de-DE',
  pl: 'pl-PL'
}

/** Telegram answers a chat that blocked the bot with this status. */
const BLOCKED = /: 403\b/

const WRITTEN = {
  en: {
    awaits: (bot: string, until: string, link: string): string =>
      `A post of “${bot}” waits for your review until ${until}. Open it to read it, change it, publish it or discard it: ${link}`,
    awaitsNoEnd: (bot: string, link: string): string =>
      `A post of “${bot}” waits for your review, as long as it takes. Open it to read it, change it, publish it or discard it: ${link}`,
    stillWaits: (bot: string, link: string): string =>
      `A post of “${bot}” still waits for your review. Open it to publish it or discard it: ${link}`
  },
  ru: {
    awaits: (bot: string, until: string, link: string): string =>
      `Пост бота «${bot}» ждёт вашей проверки до ${until}. Откройте его, чтобы прочитать, изменить, опубликовать или отклонить: ${link}`,
    awaitsNoEnd: (bot: string, link: string): string =>
      `Пост бота «${bot}» ждёт вашей проверки, пока вы её не сделаете. Откройте его, чтобы прочитать, изменить, опубликовать или отклонить: ${link}`,
    stillWaits: (bot: string, link: string): string =>
      `Пост бота «${bot}» всё ещё ждёт вашей проверки. Откройте его, чтобы опубликовать или отклонить: ${link}`
  },
  uk: {
    awaits: (bot: string, until: string, link: string): string =>
      `Допис бота «${bot}» чекає на вашу перевірку до ${until}. Відкрийте його, щоб прочитати, змінити, опублікувати чи відхилити: ${link}`,
    awaitsNoEnd: (bot: string, link: string): string =>
      `Допис бота «${bot}» чекає на вашу перевірку, доки ви її не зробите. Відкрийте його, щоб прочитати, змінити, опублікувати чи відхилити: ${link}`,
    stillWaits: (bot: string, link: string): string =>
      `Допис бота «${bot}» усе ще чекає на вашу перевірку. Відкрийте його, щоб опублікувати чи відхилити: ${link}`
  }
} as const

/** The notice in German (task 26.3). */
const GERMAN_WORDS: (typeof WRITTEN)['en'] = {
  awaits: (bot: string, until: string, link: string): string =>
    `Ein Beitrag von „${bot}“ wartet bis ${until} auf Ihre Prüfung. Öffnen Sie ihn, um ihn zu lesen, zu ändern, zu veröffentlichen oder zu verwerfen: ${link}`,
  awaitsNoEnd: (bot: string, link: string): string =>
    `Ein Beitrag von „${bot}“ wartet auf Ihre Prüfung, so lange es dauert. Öffnen Sie ihn, um ihn zu lesen, zu ändern, zu veröffentlichen oder zu verwerfen: ${link}`,
  stillWaits: (bot: string, link: string): string =>
    `Ein Beitrag von „${bot}“ wartet noch auf Ihre Prüfung. Öffnen Sie ihn, um ihn zu veröffentlichen oder zu verwerfen: ${link}`
}

/** What the service's Telegram bot tells of a post that waits for review, in French (task 26.2). */
const FRENCH: (typeof WRITTEN)['en'] = {
  awaits: (bot: string, until: string, link: string): string =>
    `Une publication de « ${bot} » attend votre relecture jusqu’au ${until}. Ouvrez-la pour la lire, la modifier, la publier ou l’écarter\u202f: ${link}`,
  awaitsNoEnd: (bot: string, link: string): string =>
    `Une publication de « ${bot} » attend votre relecture, aussi longtemps qu’il le faut. Ouvrez-la pour la lire, la modifier, la publier ou l’écarter\u202f: ${link}`,
  stillWaits: (bot: string, link: string): string =>
    `Une publication de « ${bot} » attend toujours votre relecture. Ouvrez-la pour la publier ou l’écarter\u202f: ${link}`
}

/** The notices of the chat in Polish (task 26.4). */
const POLISH: (typeof WRITTEN)['en'] = {
  awaits: (bot: string, until: string, link: string): string =>
    `Post bota „${bot}” czeka na Twoje sprawdzenie do ${until}. Otwórz go, aby go przeczytać, zmienić, opublikować albo odrzucić: ${link}`,
  awaitsNoEnd: (bot: string, link: string): string =>
    `Post bota „${bot}” czeka na Twoje sprawdzenie, tak długo, jak trzeba. Otwórz go, aby go przeczytać, zmienić, opublikować albo odrzucić: ${link}`,
  stillWaits: (bot: string, link: string): string =>
    `Post bota „${bot}” nadal czeka na Twoje sprawdzenie. Otwórz go, aby go opublikować albo odrzucić: ${link}`
}

// Tasks 26.2 (fr), 26.3 (de) and 26.4 (pl) each write their own line below and put it in its own const; until then a language says it in English
const WORDS: Readonly<Record<ReplyLanguage, (typeof WRITTEN)['en']>> = {
  ...WRITTEN,
  fr: FRENCH,
  // de
  de: GERMAN_WORDS,
  pl: POLISH
}

/**
 * The moment as a person reads it in their own time zone, which is named after it (the rule of the website's times, I-132); the time zone of
 * an account is a name that the platform knows.
 */
const timeOf = (iso: string, language: ReplyLanguage, timeZone: string): string =>
  new Intl.DateTimeFormat(DATE_LOCALE[language], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'shortOffset',
    timeZone
  }).format(new Date(iso))

/**
 * Tells a user, in their private chat with the service's bot, of an event that the notifications carry to Telegram (task 24.3): that a post
 * waits for their review (and, for a post with no expiry, still waits), with the way to it. It holds no text of the post. Nothing is sent to a user who switched it off, who has not joined
 * the chat or who left it; a failure of Telegram that passes is the queue's to try again.
 */
export class TellInChat {
  constructor(
    private readonly chats: Pick<ChatRepository, 'chatOfUser' | 'leaveOfTelegram'>,
    private readonly api: BotApi,
    /** Which of the users chose to be told of the kind in the chat. */
    private readonly wanting: (userIds: readonly string[], kind: ChatNoticeJob['kind']) => Promise<readonly string[]>,
    private readonly userOf: (userId: string) => Promise<ChatUser | null>,
    private readonly siteUrl: string,
    private readonly log: Logger
  ) {}

  /** The job of the chat-notice queue, consumed by every runner that holds the service bot's token. */
  async handle({ userId, kind, params }: ChatNoticeJob): Promise<void> {
    if (kind !== NOTIFICATION_KIND.PostAwaitsReview) return
    const { botId, runId, botName, until, reminder } = params
    if (typeof botId !== 'string' || typeof runId !== 'string') return
    if ((await this.wanting([userId], kind)).length === 0) return
    const chat = await this.chats.chatOfUser(userId)
    const user = await this.userOf(userId)
    if (chat === null || user === null) return
    const link = `${this.siteUrl}/${user.language}/app/bots/${botId}/runs/${runId}`
    const words = WORDS[user.language]
    const bot = typeof botName === 'string' ? botName : ''
    // A reminder says the post still waits; a post with no expiry has no moment to name, any other waits until its time is up
    const text =
      reminder === 'true'
        ? words.stillWaits(bot, link)
        : typeof until === 'string'
          ? words.awaits(bot, timeOf(until, user.language, user.timeZone), link)
          : words.awaitsNoEnd(bot, link)
    try {
      await this.api.send(chat.chatId, text)
    } catch (error) {
      const reason = describeError(error)
      // A person who blocked the bot has left, and is not written to again; any other failure may pass, and the queue tries again
      if (BLOCKED.test(reason)) {
        await this.chats.leaveOfTelegram(chat.chatId)
        this.log.warn({ kind }, 'a notice was not sent: the chat blocked the bot')
        return
      }
      throw error
    }
  }

  /** Takes the jobs of the queue. */
  consume(queue: JobQueue): Promise<void> {
    return queue.consume(chatNoticeQueue, ({ payload }) => this.handle(payload))
  }
}
