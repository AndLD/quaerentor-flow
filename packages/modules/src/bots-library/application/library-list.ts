import {
  beginningOf,
  type BotLanguage,
  LANDING_BOTS,
  LIBRARY_ORDER,
  LIBRARY_PAGE_SIZE,
  LIBRARY_TAG_CHOICES,
  type LibraryLanding,
  type LibraryPage,
  type LibrarySearch,
  type PublicBotCard,
  readStoredConfiguration
} from '@quaerentor/contracts'
import type { LibraryCounts } from './bots-library-store.js'
import type { LibraryListStore, ListedBot, StoredCard } from './library-list-store.js'
import { publicFilePathOf, publicText } from './public-view.js'

/** The token of `LibraryList` among the providers. */
export const LIBRARY_LIST = Symbol('LibraryList')

export { beginningOf }

const dayOf = (moment: Date): string => moment.toISOString().slice(0, 10)

/** The tags and the languages of the bots, counted. */
function counted<Key extends string>(keys: readonly Key[]): { key: Key; count: number }[] {
  const counts = new Map<Key, number>()
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)
  return [...counts].map(([key, count]) => ({ key, count }))
}

const byCountThenName = (a: { key: string; count: number }, b: { key: string; count: number }): number =>
  b.count - a.count || a.key.localeCompare(b.key)

/**
 * The list of the bots library (task 25.3): the public bots that a search finds, as pages of cards, the promoted ones first and then by likes, by
 * the last run or by the newest, with the tags and the languages that the filters offer. The bots are the store's public ones (the one rule of
 * when a bot is public), the counts are the library's, and the text of a card is cleaned as the public view cleans it.
 */
export class LibraryList {
  constructor(
    private readonly store: LibraryListStore,
    private readonly counts: LibraryCounts
  ) {}

  async search(search: LibrarySearch): Promise<LibraryPage> {
    const found = await this.store.matching(search.text)
    const tags = search.tags.map((tag) => tag.toLocaleLowerCase())
    const hasTags = (bot: ListedBot): boolean => tags.every((tag) => bot.tagKeys.includes(tag))
    const inLanguage = (bot: ListedBot): boolean => search.language === undefined || bot.language === search.language
    const kept = found.filter((bot) => hasTags(bot) && inLanguage(bot))

    const ordered = await this.ordered(kept, search)
    const pages = Math.max(1, Math.ceil(ordered.length / LIBRARY_PAGE_SIZE))
    const page = Math.min(search.page, pages)
    const onPage = ordered.slice((page - 1) * LIBRARY_PAGE_SIZE, page * LIBRARY_PAGE_SIZE)

    return {
      cards: await this.cardsOf(onPage.map(({ id }) => id)),
      total: ordered.length,
      page,
      pageSize: LIBRARY_PAGE_SIZE,
      // Each filter offers what the bots that pass the other filter have, so that a choice never leads to an empty page by itself
      tags: this.tagChoices(found.filter(inLanguage)),
      languages: counted(found.filter(hasTags).flatMap(({ language }) => (language === null ? [] : [language])))
        .sort(byCountThenName)
        .map(({ key, count }) => ({ language: key, count }))
    }
  }

  /**
   * The bots that an admin marked for the landing page (task 25.8), as cards, by the places given: the store's public ones, so a bot that stops
   * being public leaves by itself, and at most `LANDING_BOTS`. A bot whose settings cannot be read is left out, as in the list.
   */
  async landing(): Promise<LibraryLanding> {
    return { cards: await this.cardsOf(await this.store.marked(LANDING_BOTS)) }
  }

  /** The bots in the order asked: the promoted first, by their own order, then by the order chosen, the newest first among equals. */
  private async ordered(bots: readonly ListedBot[], { order }: LibrarySearch): Promise<ListedBot[]> {
    const ids = bots.map(({ id }) => id)
    const metric = new Map<string, number>()
    if (order === LIBRARY_ORDER.Likes) {
      for (const [id, { likes }] of await this.counts.of(ids)) metric.set(id, likes)
    } else if (order === LIBRARY_ORDER.LastRun) {
      for (const [id, at] of await this.store.lastRuns(ids)) metric.set(id, at.getTime())
    }
    const valueOf = ({ id }: ListedBot): number => metric.get(id) ?? 0
    return [...bots].sort((a, b) => {
      if (a.promotedOrder !== b.promotedOrder) {
        if (a.promotedOrder === null) return 1
        if (b.promotedOrder === null) return -1
        return a.promotedOrder - b.promotedOrder
      }
      return valueOf(b) - valueOf(a) || b.publishedAt.getTime() - a.publishedAt.getTime() || a.id.localeCompare(b.id)
    })
  }

  /** The most common tags of the bots. A tag that the public text would change is left out: it could not be chosen again by what is shown. */
  private tagChoices(bots: readonly ListedBot[]): LibraryPage['tags'] {
    return counted(bots.flatMap(({ tagKeys }) => tagKeys))
      .filter(({ key }) => publicText(key) === key)
      .sort(byCountThenName)
      .slice(0, LIBRARY_TAG_CHOICES)
      .map(({ key, count }) => ({ tag: key, count }))
  }

  /** The cards of the bots, in their order; a bot that went private since, or whose settings cannot be read, has none. */
  private async cardsOf(ids: readonly string[]): Promise<PublicBotCard[]> {
    if (ids.length === 0) return []
    const [stored, counts, runs] = await Promise.all([
      this.store.cards(ids),
      this.counts.of(ids),
      this.store.lastRuns(ids)
    ])
    const byId = new Map(stored.map((card) => [card.id, card]))
    return ids.flatMap((id) => {
      const card = byId.get(id)
      const reading = card === undefined ? undefined : readStoredConfiguration(card.configuration)
      if (card === undefined || reading === undefined || !reading.readable) return []
      const lastRun = runs.get(id)
      return [
        cardOf(card, reading.configuration.tags, reading.configuration.language, {
          likes: counts.get(id)?.likes ?? 0,
          lastRun
        })
      ]
    })
  }
}

function cardOf(
  card: StoredCard,
  tags: readonly string[],
  language: BotLanguage,
  { likes, lastRun }: { likes: number; lastRun: Date | undefined }
): PublicBotCard {
  return {
    id: card.id,
    name: publicText(card.name),
    tags: tags.map(publicText),
    description: beginningOf(publicText(card.description)),
    language,
    image: card.imageKey === null ? null : publicFilePathOf(card.imageKey),
    coverImage: card.coverImageKey === null ? null : publicFilePathOf(card.coverImageKey),
    coverColor: card.coverColor,
    lastRunDay: lastRun === undefined ? null : dayOf(lastRun),
    likes,
    promoted: card.promoted
  }
}
