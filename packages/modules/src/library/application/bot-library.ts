import {
  type AddBotSource,
  type BotConfiguration,
  botConfigurationSchema,
  type BotSource,
  botSourcesSchema,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type OwnSource,
  type RemoveBotSource,
  type Source,
  SOURCE_KIND,
  TRY_SETTINGS
} from '@quaerentor/contracts'
import { type Clock, failed, isOfRussia, outletDomainOf, type Result, succeeded } from '@quaerentor/kernel'
import {
  BOT_FAILURE,
  type BotDrafts,
  type BotFailure,
  type BotOwner,
  type Bots,
  type LimitBreach,
  type StoredBot
} from '../../bots/index.js'
import { isUsableBy, isVisibleTo, type LibraryEntry, normalizedAddress } from '../domain/library-entry.js'
import type { Library, LibraryFailure } from './library.js'
import type { BotEntry, LibraryRepository } from './library-repository.js'

/** The token of `BotLibrary` among the providers. */
export const BOT_LIBRARY = Symbol('BotLibrary')

/** Why a source was not added. */
export const BOT_LIBRARY_FAILURE = {
  ...BOT_FAILURE,
  /** No such entry that the user's bots may use. */
  NoSource: 'no-source',
  /** The address cannot be read, or a feed's is not an HTTPS URL of a site with a name. */
  BadAddress: 'bad-address',
  /** The bot reads another feed of that site already. */
  SiteTaken: 'site-taken'
} as const
export type BotLibraryFailure = BotFailure | LibraryFailure | 'no-source' | 'bad-address' | 'site-taken' | LimitBreach

/** What a budget of a new source of feeds is: the first run of the bot's Google News source. */
const FEED_CANDIDATES = 30

type RssSource = Extract<Source, { kind: typeof SOURCE_KIND.Rss }>

const isRss = (source: Source): source is RssSource => source.kind === SOURCE_KIND.Rss

const feedAddressOf = (url: string): string => normalizedAddress(LIBRARY_KIND.Feed, url) ?? url

/** The host of a feed's URL without `www.`, by which the bot's feeds are told apart. */
const siteOf = (url: string): string => new URL(url).hostname.toLowerCase().replace(/^www\./, '')

/** Whether a configuration can name a site so: a domain name, never an address in numbers. */
const isSiteName = (host: string): boolean => botSourcesSchema.safeParse({ sources: [], blocked: [host] }).success

const rssSourcesOf = (bot: StoredBot): RssSource[] => bot.configuration.sources.sources.filter(isRss)

/**
 * What a bot takes from the shared library, as its user chooses it in the cabinet (task 12.15; product: the library of sources): a feed is
 * saved in the bot's configuration, which the runs read, and a site in the bot's set of the library, which the runs read too. The library's
 * own rules decide who sees an entry and who may use it.
 */
export class BotLibrary {
  constructor(
    private readonly bots: Pick<Bots, 'read' | 'update'>,
    private readonly drafts: Pick<BotDrafts, 'settingsOfRun' | 'saveCurrent'>,
    private readonly library: Pick<Library, 'add' | 'visibleTo'>,
    private readonly repository: LibraryRepository,
    private readonly clock: Clock
  ) {}

  /** The entries a user sees. */
  catalog(userId: string): Promise<LibraryEntry[]> {
    return this.library.visibleTo(userId)
  }

  /** The feeds of the bot's configuration and the sites of its set. */
  async sourcesOf(owner: BotOwner, botId: string, inDraft = false): Promise<Result<BotSource[], BotLibraryFailure>> {
    const bot = await this.readBot(owner, botId, inDraft)
    if (!bot.ok) return bot
    const uses = await this.repository.usesOf(botId)
    return succeeded([...(await this.feedsOf(owner.id, bot.value, uses)), ...sitesOf(owner.id, uses)])
  }

  /** Adds a source of the library, or one of the user's own, to a bot. */
  async add(
    owner: BotOwner,
    botId: string,
    added: AddBotSource,
    inDraft = false
  ): Promise<Result<BotSource[], BotLibraryFailure>> {
    const bot = await this.readBot(owner, botId, inDraft)
    if (!bot.ok) return bot
    const entry =
      'sourceId' in added ? await this.usable(owner.id, added.sourceId) : await this.own(owner.id, bot.value, added)
    if (!entry.ok) return entry
    if (entry.value.kind === LIBRARY_KIND.Feed) {
      const saved = await this.addFeed(owner, bot.value, entry.value.address, inDraft)
      if (!saved.ok) return saved
    }
    // One row of its own, never the whole set over: two additions at once both stay
    await this.repository.addUse(botId, entry.value.id, this.clock.now())
    return this.sourcesOf(owner, botId, inDraft)
  }

  /** Takes a source from a bot; the library keeps it. */
  async remove(
    owner: BotOwner,
    botId: string,
    { kind, address }: RemoveBotSource,
    inDraft = false
  ): Promise<Result<BotSource[], BotLibraryFailure>> {
    const bot = await this.readBot(owner, botId, inDraft)
    if (!bot.ok) return bot
    if (kind === LIBRARY_KIND.Feed) {
      const saved = await this.removeFeed(owner, bot.value, feedAddressOf(address), inDraft)
      if (!saved.ok) return saved
    }
    const taken = (await this.repository.usesOf(botId))
      .filter(({ entry }) => entry.kind === kind && entry.address === address)
      .map(({ entry }) => entry.id)
    await this.repository.stopUsing(botId, taken)
    return this.sourcesOf(owner, botId, inDraft)
  }

  /** The bot's feeds, each with its entry: the one of its set, else one that the user sees. */
  private async feedsOf(userId: string, bot: StoredBot, uses: readonly BotEntry[]): Promise<BotSource[]> {
    const feeds = rssSourcesOf(bot).flatMap((source) => source.feeds.map((feed) => ({ ...feed, off: !source.enabled })))
    if (feeds.length === 0) return []
    const entries = [...uses.map(({ entry }) => entry), ...(await this.library.visibleTo(userId))]
    return feeds.map(({ domain, url, off }) => {
      const address = feedAddressOf(url)
      const entry = entries.find(
        (candidate) =>
          candidate.kind === LIBRARY_KIND.Feed && candidate.address === address && isUsableBy(candidate, userId)
      )
      return {
        kind: LIBRARY_KIND.Feed,
        address,
        name: entry?.name ?? domain,
        ...(entry && { sourceId: entry.id }),
        dead: entry?.feedState === FEED_STATE.Dead,
        off,
        found: false,
        ofRussia: isOfRussia(domain)
      }
    })
  }

  private async usable(userId: string, id: string): Promise<Result<LibraryEntry, BotLibraryFailure>> {
    const entry = await this.repository.get(id)
    return entry !== null && isUsableBy(entry, userId) ? succeeded(entry) : failed(BOT_LIBRARY_FAILURE.NoSource)
  }

  /** The user's own entry of an address: the one they added already, private or shared alike, else a new one. */
  private async own(
    userId: string,
    bot: StoredBot,
    added: OwnSource
  ): Promise<Result<LibraryEntry, BotLibraryFailure>> {
    const read = normalizedAddress(added.kind, added.address)
    if (read === undefined) return failed(BOT_LIBRARY_FAILURE.BadAddress)
    // A site is known by its registrable domain (product: the glossary's outlet)
    const address = added.kind === LIBRARY_KIND.Outlet ? outletDomainOf(read) : read
    if (!isSiteName(added.kind === LIBRARY_KIND.Feed ? siteOf(address) : address)) {
      return failed(BOT_LIBRARY_FAILURE.BadAddress)
    }
    // A feed that the bot cannot take is refused before it joins the library
    if (added.kind === LIBRARY_KIND.Feed && isSiteTaken(bot, address)) return failed(BOT_LIBRARY_FAILURE.SiteTaken)
    const mine = (await this.repository.addedBy(userId)).find(
      (entry) =>
        entry.kind === added.kind &&
        entry.address === address &&
        (entry.visibility === LIBRARY_VISIBILITY.Private) === added.private
    )
    return mine === undefined ? this.library.add(userId, { ...added, address }) : succeeded(mine)
  }

  /**
   * Saves a feed in a source of feeds that is switched on, a new one when the bot has none: one that is switched off stays so, with its
   * feeds. A feed that the bot has already is only switched on.
   */
  private async addFeed(
    owner: BotOwner,
    bot: StoredBot,
    address: string,
    inDraft: boolean
  ): Promise<Result<true, BotLibraryFailure>> {
    const { sources } = bot.configuration.sources
    const holder = holderOf(bot, address)
    if (holder?.enabled === true) return succeeded(true)
    if (isSiteTaken(bot, address)) return failed(BOT_LIBRARY_FAILURE.SiteTaken)
    const target: RssSource = holder ??
      rssSourcesOf(bot).find((source) => source.enabled) ?? {
        id: freeId(bot),
        kind: SOURCE_KIND.Rss,
        enabled: true,
        maxCandidates: FEED_CANDIDATES,
        feeds: []
      }
    const changed: RssSource = {
      ...target,
      enabled: true,
      feeds: holder === undefined ? [...target.feeds, { domain: siteOf(address), url: address }] : target.feeds
    }
    return this.save(
      owner,
      bot,
      sources.includes(target)
        ? sources.map((source) => (source === target ? changed : source))
        : [...sources, changed],
      inDraft
    )
  }

  private async removeFeed(
    owner: BotOwner,
    bot: StoredBot,
    address: string,
    inDraft: boolean
  ): Promise<Result<true, BotLibraryFailure>> {
    if (!rssSourcesOf(bot).some((source) => source.feeds.some((feed) => feedAddressOf(feed.url) === address))) {
      return succeeded(true)
    }
    return this.save(
      owner,
      bot,
      bot.configuration.sources.sources.map((source) =>
        isRss(source)
          ? { ...source, feeds: source.feeds.filter((feed) => feedAddressOf(feed.url) !== address) }
          : source
      ),
      inDraft
    )
  }

  /** The bot a change is made to: as it is live, or with the settings of its draft where it has one (task 21.15). */
  private async readBot(
    owner: BotOwner,
    botId: string,
    inDraft: boolean
  ): Promise<Result<StoredBot, typeof BOT_FAILURE.NotFound>> {
    if (!inDraft) return this.bots.read(owner, botId)
    const settings = await this.drafts.settingsOfRun(owner, botId, TRY_SETTINGS.Draft)
    return settings.ok ? succeeded(settings.value.bot) : settings
  }

  /**
   * Saves the sources: as a new version over the one read, or in the bot's draft, which a first change makes. An address that a
   * configuration cannot name is refused.
   */
  private async save(
    owner: BotOwner,
    bot: StoredBot,
    sources: Source[],
    inDraft: boolean
  ): Promise<Result<true, BotLibraryFailure>> {
    const configuration: BotConfiguration = {
      ...bot.configuration,
      sources: { ...bot.configuration.sources, sources }
    }
    if (!botConfigurationSchema.safeParse(configuration).success) return failed(BOT_LIBRARY_FAILURE.BadAddress)
    const saved = inDraft
      ? await this.drafts.saveCurrent(owner, bot.id, configuration)
      : await this.bots.update(owner, bot.id, { version: bot.version, configuration })
    return saved.ok ? succeeded(true) : saved
  }
}

/** The bot's source of feeds that has a feed. */
const holderOf = (bot: StoredBot, address: string): RssSource | undefined =>
  rssSourcesOf(bot).find((source) => source.feeds.some((feed) => feedAddressOf(feed.url) === address))

/** Whether the bot reads another feed of the site: one feed a site, as a source of feeds names each site once. */
const isSiteTaken = (bot: StoredBot, address: string): boolean =>
  holderOf(bot, address) === undefined &&
  rssSourcesOf(bot).some((source) => source.feeds.some((feed) => feed.domain === siteOf(address)))

/** An id for a new source of feeds that no source of the bot has. */
function freeId(bot: StoredBot): string {
  const taken = new Set(bot.configuration.sources.sources.map((source) => source.id))
  let id = 'rss'
  for (let n = 2; taken.has(id); n += 1) id = `rss-${String(n)}`
  return id
}

/** The sites of a bot's set, those its runs found marked. */
function sitesOf(userId: string, uses: readonly BotEntry[]): BotSource[] {
  return uses.flatMap(({ entry, found }) =>
    entry.kind === LIBRARY_KIND.Feed
      ? []
      : [
          {
            kind: entry.kind,
            address: entry.address,
            name: entry.name,
            ...(isVisibleTo(entry, userId) && { sourceId: entry.id }),
            dead: false,
            off: false,
            found,
            ofRussia: isOfRussia(entry.address)
          }
        ]
  )
}
