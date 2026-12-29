import { z } from 'zod'
import { SITE_LANGUAGES } from '../site/languages.js'

// The bots of the landing page for each language of the website (I-234): one saved, ordered list for each language, and two numbers that hold for all of
// them. The two views of the admin area, by language and by bot, are two readings of the same lists and hold no data of their own.

/** How many bots a visitor sees on the landing page by default, and the range an admin may set. */
export const LANDING_SHOWN_DEFAULT = 6
export const LANDING_SHOWN_MIN = 1
export const LANDING_SHOWN_MAX = 12

/** How many places a list keeps in reserve for a bot that leaves or stops being public, by default, and the range an admin may set. */
export const LANDING_RESERVE_DEFAULT = 0
export const LANDING_RESERVE_MAX = 12

/** The most bots a list can ever hold: both numbers at their highest. */
export const LANDING_LIST_MAX = LANDING_SHOWN_MAX + LANDING_RESERVE_MAX

/** The two numbers, the same for every language. */
export const landingSettingsSchema = z.strictObject({
  /** How many bots visitors see. */
  shown: z.int().min(LANDING_SHOWN_MIN).max(LANDING_SHOWN_MAX),
  /** How many more a list holds, waiting for a bot before them to leave or to stop being public. */
  reserve: z.int().min(0).max(LANDING_RESERVE_MAX)
})
export type LandingSettings = z.infer<typeof landingSettingsSchema>

export const DEFAULT_LANDING_SETTINGS: LandingSettings = {
  shown: LANDING_SHOWN_DEFAULT,
  reserve: LANDING_RESERVE_DEFAULT
}

/** How many bots a list holds at most before none is added: the two numbers together. */
export const landingCapacityOf = ({ shown, reserve }: LandingSettings): number => shown + reserve

/** What a bot of a list is to the visitors of its language. */
export const LANDING_MARK = {
  /** A visitor sees it. */
  Shown: 'shown',
  /** It waits for a bot before it to leave or to stop being public. */
  Reserve: 'reserve',
  /** It is past both numbers, which were lowered with it in the list: it stays, and none is added until the list is within its size. */
  NotShown: 'not-shown',
  /** Taken out, blocked or waiting for a review: it keeps its place and is skipped. */
  NotPublic: 'not-public'
} as const
export type LandingMark = (typeof LANDING_MARK)[keyof typeof LANDING_MARK]

/**
 * The marks of the bots of a list in its order. Only the first `shown + reserve` places count: a bot past them was left there by a lowered number, and is never
 * shown. Of those places the bots that are public are shown, the first `shown` of them, and the rest wait in reserve; a place that holds a bot that is not
 * public is skipped, so with no reserve visitors see one bot fewer, and with one the next bot shows by itself.
 */
export function landingMarksOf(
  bots: readonly { readonly public: boolean }[],
  settings: LandingSettings
): LandingMark[] {
  let seen = 0
  return bots.map((bot, index) => {
    if (!bot.public) return LANDING_MARK.NotPublic
    if (index >= landingCapacityOf(settings)) return LANDING_MARK.NotShown
    seen += 1
    return seen <= settings.shown ? LANDING_MARK.Shown : LANDING_MARK.Reserve
  })
}

/** A language of the website, for a list. */
export const landingLanguageSchema = z.enum(SITE_LANGUAGES)

/** A bot of a list, as the admin reads it: its name and whether everyone sees it now. */
export const landingListBotSchema = z.object({
  botId: z.uuid(),
  name: z.string(),
  public: z.boolean(),
  /** The language of the bot's posts, which its place is chosen by when it is first chosen. */
  language: landingLanguageSchema.nullable()
})
export type LandingListBot = z.infer<typeof landingListBotSchema>

/** The list of one language, in the order that visitors see. `version` counts its saves: a save says which one it read. */
export const landingListSchema = z.object({
  language: landingLanguageSchema,
  version: z.int().nonnegative(),
  bots: z.array(landingListBotSchema).max(LANDING_LIST_MAX)
})
export type LandingList = z.infer<typeof landingListSchema>

/** Everything the two views read: the two numbers and the list of each language. */
export const landingStateSchema = z.object({
  settings: landingSettingsSchema,
  lists: z.array(landingListSchema).length(SITE_LANGUAGES.length)
})
export type LandingState = z.infer<typeof landingStateSchema>

/** A new content and order of one list, with the version that the admin read. */
export const saveLandingListSchema = z
  .strictObject({
    version: z.int().nonnegative(),
    bots: z.array(z.uuid()).max(LANDING_LIST_MAX)
  })
  .refine(({ bots }) => new Set(bots).size === bots.length, { message: 'a bot stands once in a list', path: ['bots'] })
export type SaveLandingList = z.infer<typeof saveLandingListSchema>

/** The order of one list given to all the others, with the version of the list that was read. */
export const copyLandingOrderSchema = z.strictObject({ version: z.int().nonnegative() })
export type CopyLandingOrder = z.infer<typeof copyLandingOrderSchema>
