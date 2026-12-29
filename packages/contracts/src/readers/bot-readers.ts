import { z } from 'zod'
import { adminReaderSchema, readerLanguageSchema } from '../admin/readers.js'

// What the page of a bot's channels reads of the bot's readers (task 27.4): for the bot's owner who holds `readers.manage` alone.

/** The most readers of one bot that the card lists; a longer list says so and leads to the admin area's page of readers. */
export const BOT_READERS_SHOWN = 50

/** A working link of the bot, whose two addresses the owner copies again by its id. */
export const botReaderLinkSchema = z.object({ id: z.uuid(), language: readerLanguageSchema })

/** The readers of a bot, with what the card needs beside them. */
export const botReadersSchema = z.object({
  /** The language of the owner's own pages, which a link for the bot begins with where the bot has none of its own. */
  language: readerLanguageSchema,
  /** The people who get the bot's posts or did, in any state, the newest first; never an email. */
  readers: z.array(adminReaderSchema),
  /** There are more readers than the card lists. */
  more: z.boolean(),
  /** The links made for this bot that are not cancelled. */
  links: z.array(botReaderLinkSchema)
})

export type BotReaderLink = z.infer<typeof botReaderLinkSchema>
export type BotReaders = z.infer<typeof botReadersSchema>

/**
 * How many readers a test post of a digest reaches (I-238), for whoever may press "Post a test here": a number and never who. It is none where the
 * post would reach no reader: the bot has none, its owner may not have them, the destination is not a digest in test mode, or the only reader is the owner.
 */
export const testPostReadersSchema = z.object({ readers: z.int().min(0) })
export type TestPostReaders = z.infer<typeof testPostReadersSchema>
