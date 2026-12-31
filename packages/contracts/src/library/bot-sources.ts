import { z } from 'zod'
import { LIBRARY_KIND, LIBRARY_VISIBILITY, libraryTagsSchema } from './library.js'

// The library as the cabinet reads it and a bot's set as its user changes it (task 12.15). No answer names who added an entry.

const kind = z.enum(Object.values(LIBRARY_KIND))
const visibility = z.enum(Object.values(LIBRARY_VISIBILITY))

/** A source or an outlet of the library, as a user sees it. */
export const librarySourceSchema = z.object({
  id: z.uuid(),
  kind,
  address: z.string(),
  name: z.string(),
  tags: libraryTagsSchema.optional(),
  /** A feed that stopped answering. */
  dead: z.boolean(),
  /** The user's own entries only: theirs alone, waiting for a review, suggested to all or rejected. */
  own: visibility.optional()
})
export type LibrarySource = z.infer<typeof librarySourceSchema>

export const librarySchema = z.object({ sources: z.array(librarySourceSchema) })
export type Library = z.infer<typeof librarySchema>

/** What a bot takes from the library: a feed of its configuration, or a site of its set. */
export const botSourceSchema = z.object({
  kind,
  /** A feed's URL, or a site's domain: what removes it. */
  address: z.string(),
  name: z.string(),
  /** The entry of the library, when it has one that the user may see. */
  sourceId: z.uuid().optional(),
  dead: z.boolean(),
  /** A feed of a source that is switched off in the bot's configuration, which no run reads. */
  off: z.boolean(),
  /** A site that the bot's runs found. */
  found: z.boolean(),
  /** The address belongs to Russia: the option "Leave out media from Russia" spares it when the user added it, and leaves out one that a run found (I-94). */
  ofRussia: z.boolean(),
  /** The bot's user keeps it from the public: it is not on the bot's public page, not copied, and not counted there (I-197). The bot reads it as before. */
  private: z.boolean(),
  /** The entry is in the library for others to use, so that making it private hides only that this bot uses it (I-197). */
  shared: z.boolean(),
  /** The service gave it to the bot at its start, from the starter set of the bot's language (28.9); the user may take it off like any other. Absent for a source the user chose. */
  starter: z.boolean().optional()
})
export type BotSource = z.infer<typeof botSourceSchema>

export const botSourceListSchema = z.object({ sources: z.array(botSourceSchema) })
export type BotSourceList = z.infer<typeof botSourceListSchema>

/** A source of one's own: it joins the library without its author's name, unless it is private. */
export const ownSourceSchema = z.strictObject({
  kind: z.enum([LIBRARY_KIND.Feed, LIBRARY_KIND.Outlet]),
  address: z.string().trim().min(1).max(2000),
  name: z.string().trim().min(1).max(100),
  private: z.boolean()
})
export type OwnSource = z.infer<typeof ownSourceSchema>

/** A source to add to a bot: one of the library, or one of the user's own. */
export const addBotSourceSchema = z.union([z.strictObject({ sourceId: z.uuid() }), ownSourceSchema])
export type AddBotSource = z.infer<typeof addBotSourceSchema>

export const removeBotSourceSchema = z.strictObject({ kind, address: z.string().min(1).max(2000) })
export type RemoveBotSource = z.infer<typeof removeBotSourceSchema>

/** The mark "Private" of a source of a bot, on or off (I-197). */
export const markBotSourceSchema = z.strictObject({ kind, address: z.string().min(1).max(2000), private: z.boolean() })
export type MarkBotSource = z.infer<typeof markBotSourceSchema>
