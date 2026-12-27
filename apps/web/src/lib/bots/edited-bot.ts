import type { Bot, BotDraft, BotStanding } from '@quaerentor/contracts'
import { readBotSetup } from './read-bots'
import { readBotDraft } from './read-draft'
import { mayEdit, readStanding } from './read-standing'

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

/** A bot for one of its editors, as the visitor sees it, with what the visitor is to it. */
export interface EditedBotOfVisitor extends EditedBot {
  readonly standing: BotStanding
}

/**
 * A bot of the visitor, or one shared with them, for one of its editors, as the editor shows it; nothing when the visitor has no such bot. The draft is read
 * only for those who may edit: a viewer is shown the live settings (task 22.4).
 */
export async function readEditedBot(botId: string, live: boolean): Promise<EditedBotOfVisitor | null> {
  const [bot, standing] = await Promise.all([readBotSetup(botId), readStanding(botId)])
  if (bot === null || standing === null) return null
  const draft = mayEdit(standing) ? await readBotDraft(botId) : null
  return { ...editedBotOf(bot, draft, live), standing }
}
