import { z } from 'zod'

// What an editor of a bot shared with them chooses to be told of it (task 22.5): what goes wrong with the bot, as its owner is told, off at first.

/** A bot that is shared with the signed-in user as an editor, and whether they are told what goes wrong with it. */
export const sharedBotNoticeSchema = z.object({
  botId: z.uuid(),
  botName: z.string(),
  /** On when the editor switched it on for this bot. */
  trouble: z.boolean()
})
export type SharedBotNotice = z.infer<typeof sharedBotNoticeSchema>

export const sharedBotNoticesSchema = z.object({ bots: z.array(sharedBotNoticeSchema) })
export type SharedBotNotices = z.infer<typeof sharedBotNoticesSchema>

export const chooseSharedBotNoticeSchema = z.object({ trouble: z.boolean() })
export type ChooseSharedBotNotice = z.infer<typeof chooseSharedBotNoticeSchema>
