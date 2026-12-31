/** The two areas that have a search in their header: each has its own list, and neither names a page of the other (I-246). */
export const FINDER_AREA = { Cabinet: 'cabinet', Admin: 'admin' } as const
export type FinderArea = (typeof FINDER_AREA)[keyof typeof FINDER_AREA]

/** Where a bot's id stands in the link of an entry that belongs to a bot: the browser puts the bot's id in its place. */
export const BOT_SLOT = '{bot}'

/**
 * What the browser is sent of an entry that its user may open: the texts in the language of the page, the path to it, and where it leads. The
 * server cuts the list, so that the browser never gets the name of a page that its user may not open; this file holds types only.
 */
export interface FinderItem {
  /** The name of the entry. */
  readonly name: string
  /** The path to it, from the widest part to the entry itself: the group of the menu, the page, the card. */
  readonly trail: readonly string[]
  /** The words of its description. */
  readonly text: string
  /** A few other words that people use for it. */
  readonly words: string
  /** The path of the page with its anchor, without the language; the slot of a bot's id stands in it for an entry that belongs to a bot. */
  readonly href: string
  /** For an entry that belongs to a bot: the places in the answer's list of bots where the user may open it. */
  readonly bots?: readonly number[]
}

/** A bot of the user, by its name: the one data that the cabinet's search finds, since the settings of a bot are reached through it. */
export interface FinderBot {
  readonly id: string
  readonly name: string
}

export interface FinderAnswer {
  readonly items: readonly FinderItem[]
  /** Empty in the admin area. */
  readonly bots: readonly FinderBot[]
}
