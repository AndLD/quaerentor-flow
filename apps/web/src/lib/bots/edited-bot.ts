import type { Bot, BotDraft } from '@quaerentor/contracts'
import { readBotSetup } from './read-bots'
import { readBotDraft } from './read-draft'

/** Which of a bot's settings an editor shows: the live ones, or the draft's where the bot has one and the visitor did not ask for the live ones. */
export interface DraftScope {
  readonly view: 'live' | 'draft'
  /** The bot has a draft, whichever settings are shown. */
  readonly exists: boolean
  /** The revision of the draft, which a save of it names. */
  readonly revision?: number
}

/** The bot as an editor shows it, with the scope of the settings it shows (task 21.15). */
export interface EditedBot {
  readonly bot: Bot
  readonly scope: DraftScope
}

/** Puts the settings of a bot's draft in place of its live ones, where the editor is to show them. */
export function editedBotOf(bot: Bot, found: BotDraft | null, live: boolean): EditedBot {
  const draft = found?.draft ?? null
  if (draft === null) return { bot, scope: { view: 'live', exists: false } }
  if (live) return { bot, scope: { view: 'live', exists: true, revision: draft.revision } }
  return {
    bot: { ...bot, configuration: draft.configuration },
    scope: { view: 'draft', exists: true, revision: draft.revision }
  }
}

/** A bot of the visitor for one of its editors, as the editor shows it; nothing when the visitor has no such bot. */
export async function readEditedBot(botId: string, live: boolean): Promise<EditedBot | null> {
  const [bot, draft] = await Promise.all([readBotSetup(botId), readBotDraft(botId)])
  return bot === null ? null : editedBotOf(bot, draft, live)
}
