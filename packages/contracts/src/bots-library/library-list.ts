import { COVER_COLOR, MAX_TAG_LENGTH } from '@quaerentor/kernel/terms'
import { z } from 'zod'
import { BOT_LANGUAGE } from '../bots/configuration-terms.js'
import type { PublicBot } from './bots-library.js'

// The list of the bots library (task 25.3): what a visitor asks of it, and the cards it answers with. A card holds the beginning of what the
// public view (`publicBotSchema`) shows, and nothing the public view does not: the same cleaning is done to its text.

/** How the library orders the bots that are not promoted; the promoted ones are always first. */
export const LIBRARY_ORDER = { Likes: 'likes', LastRun: 'last-run', Newest: 'newest' } as const
export type LibraryOrder = (typeof LIBRARY_ORDER)[keyof typeof LIBRARY_ORDER]

/** How many cards a page of the library holds. */
export const LIBRARY_PAGE_SIZE = 24
/** The most tags a visitor may choose at once, and the longest search. */
export const MAX_LIBRARY_TAGS = 5
export const MAX_LIBRARY_SEARCH_LENGTH = 100
/** The most tags the filter offers: the ones most bots have. */
export const LIBRARY_TAG_CHOICES = 40
/** How many real bots the landing page shows at most (task 25.8): the first ones by the places an admin gave them. */
export const LANDING_BOTS = 6
/** The longest beginning of a description that a card shows, in characters. */
export const CARD_DESCRIPTION_LENGTH = 160

const language = z.enum(Object.values(BOT_LANGUAGE))
const coverColor = z.enum(Object.values(COVER_COLOR))

/** What a visitor asks: the words of a search, the tags and the language to keep, the order and the page (from 1). */
export const librarySearchSchema = z.strictObject({
  text: z.string().trim().max(MAX_LIBRARY_SEARCH_LENGTH).default(''),
  /** Tags in lower case; a bot must have every one. */
  tags: z.array(z.string().trim().min(1).max(MAX_TAG_LENGTH)).max(MAX_LIBRARY_TAGS).default([]),
  language: language.optional(),
  order: z.enum(Object.values(LIBRARY_ORDER)).default(LIBRARY_ORDER.Likes),
  page: z.number().int().min(1).max(10_000).default(1)
})
export type LibrarySearchInput = z.input<typeof librarySearchSchema>
export type LibrarySearch = z.output<typeof librarySearchSchema>

/** A bot as a card of the library: no author, no settings, only what a visitor picks a bot by. */
export const publicBotCardSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  tags: z.array(z.string()),
  /** The beginning of the description of the public profile, cut at a word; empty when there is none. */
  description: z.string(),
  language,
  image: z.string().nullable(),
  coverImage: z.string().nullable(),
  coverColor: coverColor.nullable(),
  /** The day of the newest finished real run of the bot (by its schedule or started by hand, never a preview or a test); none while it has none. */
  lastRunDay: z.iso.date().nullable(),
  likes: z.number().int().nonnegative(),
  promoted: z.boolean()
})
export type PublicBotCard = z.infer<typeof publicBotCardSchema>

/** One page of the library, with what the filters offer. */
export const libraryPageSchema = z.object({
  cards: z.array(publicBotCardSchema),
  /** How many bots the search finds in all; the page is the one asked for, or the last one when that is past it. */
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pageSize: z.number().int().positive(),
  /** The tags that the bots of the search have, the most common first, each with how many. */
  tags: z.array(z.object({ tag: z.string(), count: z.number().int().positive() })),
  /** The languages the bots of the search have. */
  languages: z.array(z.object({ language, count: z.number().int().positive() }))
})
export type LibraryPage = z.infer<typeof libraryPageSchema>

/** The bots that an admin marked for the landing page and that are public now, as cards, in the order of their places (task 25.8). */
export const libraryLandingSchema = z.object({ cards: z.array(publicBotCardSchema).max(LANDING_BOTS) })
export type LibraryLanding = z.infer<typeof libraryLandingSchema>

/** The beginning of a text, cut at a word and marked when it was cut. */
export function beginningOf(text: string, length: number = CARD_DESCRIPTION_LENGTH): string {
  const plain = text.replace(/\s+/g, ' ').trim()
  if (plain.length <= length) return plain
  const cut = plain.slice(0, length)
  const atWord = cut.lastIndexOf(' ')
  return `${(atWord > length / 2 ? cut.slice(0, atWord) : cut).replace(/[\s,.;:!?-]+$/, '')}…`
}

/**
 * The card of a bot made of its public view, as the library's list makes it (task 25.5): the preview in the cabinet shows the card a bot would
 * have, from the same view that its page is made of. The day of the last run is the day of the view's moment, in UTC.
 */
export function publicBotCardOf(bot: PublicBot): PublicBotCard {
  return {
    id: bot.id,
    name: bot.name,
    tags: bot.tags,
    description: beginningOf(bot.description),
    language: bot.language,
    image: bot.image,
    coverImage: bot.coverImage,
    coverColor: bot.coverColor,
    lastRunDay: bot.lastRunAt === null ? null : bot.lastRunAt.slice(0, 10),
    likes: bot.likes,
    promoted: bot.promoted
  }
}
