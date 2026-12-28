import type { BotDescriber } from './bot-api.js'

/** The text of the description in a language, and the languages: the one for every other language is English. */
export type DescriptionOf = (language: string) => string

/**
 * What Telegram shows in the empty chat of the service's bot before Start (task 27.1): a few words on what it sends, and the privacy policy. It is
 * one text for everyone, in the language of their Telegram, and holds for a user who joins their own chat as for a reader who sees no page.
 */
export class DescribeBot {
  constructor(
    private readonly api: BotDescriber,
    private readonly languages: readonly string[],
    private readonly textOf: DescriptionOf
  ) {}

  /** Sets the description for each language, then for every other (English). One that fails stops the rest: the bot is asked again at its next start. */
  async run(): Promise<void> {
    for (const language of this.languages) await this.api.describe(this.textOf(language), language)
    await this.api.describe(this.textOf('en'))
  }
}
