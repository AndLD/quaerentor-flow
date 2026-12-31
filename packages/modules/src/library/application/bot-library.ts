import { actorOf } from '../../bot-access/index.js'
import {
  type AddBotSource,
  type AutomaticSources,
  type BotConfiguration,
  botConfigurationSchema,
  type BotSource,
  botSourcesSchema,
  FEED_STATE,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  type MarkBotSource,
  type OwnSource,
  type RemoveBotSource,
  type Source,
  SOURCE_KIND,
  TRY_SETTINGS,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import { failed, isOfRussia, outletDomainOf, type Result, succeeded } from '@quaerentor/kernel'
import type { UsesChange } from '../../bot-versions/index.js'
import { FEED_SOURCE_CANDIDATES, freeFeedSourceId } from '../../search/index.js'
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
import { isHidden, keptOf, shownNameOf } from './public-sources.js'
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
    private readonly bots: Pick<Bots, 'read' | 'update' | 'changeSources' | 'automaticSources'>,
    private readonly drafts: Pick<BotDrafts, 'settingsOfRun' | 'saveCurrent'>,
    private readonly library: Pick<Library, 'add' | 'visibleTo'>,
    private readonly repository: LibraryRepository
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

  /** The sites that the service added or took away by itself, by the runs of the bot, version by version (I-202). */
  async automaticSourcesOf(owner: BotOwner, botId: string): Promise<AutomaticSources | null> {
    return this.bots.automaticSources(owner, botId)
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
    // One row of its own, never the whole set over: two additions at once both stay
    const uses: FullUses = { ...NO_USES, add: [{ entryId: entry.value.id }] }
    let together = false
    if (entry.value.kind === LIBRARY_KIND.Feed) {
      const saved = await this.addFeed(owner, bot.value, entry.value.address, inDraft, uses)
      if (!saved.ok) return saved
      together = saved.value
    }
    // A site added by hand is a change of the user, one version of the bot with its use (I-202, I-207); a feed's use is saved with its settings
    if (!together) await this.bots.changeSources(botId, VERSION_AUTHOR.User, uses, actorOf(owner))
    return this.sourcesOf(owner, botId, inDraft)
  }

  /**
   * Switches the mark "private" of a source of the bot (I-197): the bot reads the source as before, and the public does not see that it uses it.
   * A source that the user added is one with its entry: private, the entry is private; shared, it joins the library anonymously and waits for the review, as a
   * new one. One taken from the library, or one that others use already, stays there, and only the bot's use of it is hidden.
   */
  async mark(
    owner: BotOwner,
    botId: string,
    { kind, address, private: isPrivate }: MarkBotSource,
    inDraft = false
  ): Promise<Result<BotSource[], BotLibraryFailure>> {
    const bot = await this.readBot(owner, botId, inDraft)
    if (!bot.ok) return bot
    const found = await this.useOf(owner.id, bot.value, kind, address, isPrivate)
    if (!found.ok) return found
    // A feed of the configuration that no entry holds is not private, and made so below
    if (found.value === undefined) return this.sourcesOf(owner, botId, inDraft)
    const { use, adds } = found.value
    const marked = isPrivate ? this.keep(owner.id, use.entry, adds) : await this.release(owner.id, use.entry)
    // The mark of a source set or taken away is a change of the user, one version of the bot with the mark (I-202, I-207)
    await this.bots.changeSources(
      botId,
      VERSION_AUTHOR.User,
      { ...marked, add: [...(adds ? [{ entryId: use.entry.id }] : []), ...marked.add] },
      actorOf(owner)
    )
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
    // A feed taken out of a draft is still the bot's while its saved settings hold it, and so is its use, with its mark private (I-193)
    const live = inDraft && kind === LIBRARY_KIND.Feed ? await this.readBot(owner, botId, false) : null
    const stillHeld = live?.ok === true && holderOf(live.value, feedAddressOf(address)) !== undefined
    const taken = stillHeld
      ? []
      : (await this.repository.usesOf(botId))
          .filter(({ entry }) => entry.kind === kind && entry.address === address)
          .map(({ entry }) => entry.id)
    // A site that the user takes off is never added again by the runs (28.8); a feed is no site
    const dismiss = kind === LIBRARY_KIND.Feed || taken.length === 0 ? [] : [outletDomainOf(address)]
    const uses: FullUses = { ...NO_USES, remove: taken, dismiss }
    let together = false
    if (kind === LIBRARY_KIND.Feed) {
      const saved = await this.removeFeed(owner, bot.value, feedAddressOf(address), inDraft, uses)
      if (!saved.ok) return saved
      together = saved.value
    }
    // A site taken away by hand is a change of the user, one version of the bot with its use (I-202, I-207); a feed's use goes with its settings
    if (!together && taken.length > 0) await this.bots.changeSources(botId, VERSION_AUTHOR.User, uses, actorOf(owner))
    return this.sourcesOf(owner, botId, inDraft)
  }

  /** The bot's feeds, each with its entry: the one of its set, else one that the user sees. */
  private async feedsOf(userId: string, bot: StoredBot, uses: readonly BotEntry[]): Promise<BotSource[]> {
    const feeds = rssSourcesOf(bot).flatMap((source) => source.feeds.map((feed) => ({ ...feed, off: !source.enabled })))
    if (feeds.length === 0) return []
    const entries = [...uses.map(({ entry }) => entry), ...(await this.library.visibleTo(userId))]
    return feeds.map(({ domain, url, off }) => {
      const address = feedAddressOf(url)
      // The bot's own use of the feed comes first, so that an entry of the same address that the user keeps private elsewhere is never taken for it
      const entry = entries.find(
        (candidate) =>
          candidate.kind === LIBRARY_KIND.Feed && candidate.address === address && isUsableBy(candidate, userId)
      )
      return {
        kind: LIBRARY_KIND.Feed,
        address,
        name: entry === undefined ? domain : shownNameOf(entry, userId),
        ...(entry && { sourceId: entry.id }),
        dead: entry?.feedState === FEED_STATE.Dead,
        off,
        found: false,
        ofRussia: isOfRussia(domain),
        ...markOf(entry, uses, address)
      }
    })
  }

  /**
   * The bot's use of a source, found by its kind and address as the list shows them, and whether it is still to be added. A feed of the configuration that
   * has no use yet (one the library never knew, or one it holds without the bot's use) gets it when it is being made private, in the change that makes it so,
   * and has nothing to change otherwise; a site has none to get.
   */
  private async useOf(
    userId: string,
    bot: StoredBot,
    kind: LibraryEntry['kind'],
    address: string,
    isPrivate: boolean
  ): Promise<Result<{ readonly use: BotEntry; readonly adds: boolean } | undefined, BotLibraryFailure>> {
    const isFeed = kind === LIBRARY_KIND.Feed
    const wanted = isFeed ? feedAddressOf(address) : address
    const held = (await this.repository.usesOf(bot.id)).find(
      ({ entry }) => entry.kind === kind && entry.address === wanted
    )
    if (held !== undefined) return succeeded({ use: held, adds: false })
    if (!isFeed || holderOf(bot, wanted) === undefined) return failed(BOT_LIBRARY_FAILURE.NoSource)
    if (!isPrivate) return succeeded(undefined)
    const known = (await this.library.visibleTo(userId)).find(
      (entry) => entry.kind === kind && entry.address === wanted && isUsableBy(entry, userId)
    )
    const chosen =
      known === undefined
        ? await this.library.add(userId, { kind, address: wanted, name: siteOf(wanted), private: true })
        : succeeded(known)
    if (!chosen.ok) return chosen
    return succeeded({ use: { entry: chosen.value, found: false, private: false }, adds: true })
  }

  /** Marks the use private; the entry that only this bot uses, and that its user added and nobody reviewed, is private itself. */
  private keep(userId: string, entry: LibraryEntry, adds: boolean): FullUses {
    if (entry.visibility === LIBRARY_VISIBILITY.Private) return NO_USES
    // The bot's use is counted among those that use the entry, unless it is only being added now: another bot that uses it is never made private with it
    const aloneWithUser =
      entry.addedBy === userId && entry.visibility === LIBRARY_VISIBILITY.Pending && entry.botsUsing <= (adds ? 0 : 1)
    return {
      ...NO_USES,
      setPrivate: [{ entryId: entry.id, private: true }],
      makePrivate: aloneWithUser ? [entry.id] : []
    }
  }

  /** Takes the mark off the use; a private entry of the user's own is replaced by the shared one of its address, which a new entry waits for review. */
  private async release(userId: string, entry: LibraryEntry): Promise<FullUses> {
    const unmarked: FullUses = { ...NO_USES, setPrivate: [{ entryId: entry.id, private: false }] }
    if (entry.visibility !== LIBRARY_VISIBILITY.Private || entry.addedBy !== userId) return unmarked
    const shared = await this.library.add(userId, {
      kind: entry.kind,
      address: entry.address,
      name: entry.name,
      private: false
    })
    if (!shared.ok) return unmarked
    return { ...unmarked, add: [{ entryId: shared.value.id }], remove: [entry.id] }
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
    inDraft: boolean,
    uses: UsesChange
  ): Promise<Result<boolean, BotLibraryFailure>> {
    const { sources } = bot.configuration.sources
    const holder = holderOf(bot, address)
    if (holder?.enabled === true) return succeeded(false)
    if (isSiteTaken(bot, address)) return failed(BOT_LIBRARY_FAILURE.SiteTaken)
    const target: RssSource = holder ??
      rssSourcesOf(bot).find((source) => source.enabled) ?? {
        id: freeId(bot),
        kind: SOURCE_KIND.Rss,
        enabled: true,
        maxCandidates: FEED_SOURCE_CANDIDATES,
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
      inDraft,
      uses
    )
  }

  private async removeFeed(
    owner: BotOwner,
    bot: StoredBot,
    address: string,
    inDraft: boolean,
    uses: UsesChange
  ): Promise<Result<boolean, BotLibraryFailure>> {
    if (!rssSourcesOf(bot).some((source) => source.feeds.some((feed) => feedAddressOf(feed.url) === address))) {
      return succeeded(false)
    }
    return this.save(
      owner,
      bot,
      bot.configuration.sources.sources.map((source) =>
        isRss(source)
          ? { ...source, feeds: source.feeds.filter((feed) => feedAddressOf(feed.url) !== address) }
          : source
      ),
      inDraft,
      uses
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
   * Saves the sources: as a new version over the one read, with the change of the bot's uses that goes with it, in one transaction (I-207), or in the bot's
   * draft, which a first change makes and which has no version. Whether the uses were written is what it gives. An address that a configuration cannot name
   * is refused.
   */
  private async save(
    owner: BotOwner,
    bot: StoredBot,
    sources: Source[],
    inDraft: boolean,
    uses: UsesChange
  ): Promise<Result<boolean, BotLibraryFailure>> {
    const configuration: BotConfiguration = {
      ...bot.configuration,
      sources: { ...bot.configuration.sources, sources }
    }
    if (!botConfigurationSchema.safeParse(configuration).success) return failed(BOT_LIBRARY_FAILURE.BadAddress)
    if (inDraft) {
      const saved = await this.drafts.saveCurrent(owner, bot.id, configuration)
      return saved.ok ? succeeded(false) : saved
    }
    const saved = await this.bots.update(owner, bot.id, { version: bot.version, configuration }, { uses })
    return saved.ok ? succeeded(true) : saved
  }
}

/** A change of the bot's uses that changes nothing. */
type FullUses = Required<UsesChange>
const NO_USES: FullUses = { add: [], setPrivate: [], makePrivate: [], remove: [], dismiss: [] }

/** The bot's source of feeds that has a feed. */
const holderOf = (bot: StoredBot, address: string): RssSource | undefined =>
  rssSourcesOf(bot).find((source) => source.feeds.some((feed) => feedAddressOf(feed.url) === address))

/** Whether the bot reads another feed of the site: one feed a site, as a source of feeds names each site once. */
const isSiteTaken = (bot: StoredBot, address: string): boolean =>
  holderOf(bot, address) === undefined &&
  rssSourcesOf(bot).some((source) => source.feeds.some((feed) => feed.domain === siteOf(address)))

/** An id for a new source of feeds that no source of the bot has. */
function freeId(bot: StoredBot): string {
  return freeFeedSourceId(bot.configuration.sources.sources.map((source) => source.id))
}

/**
 * Whether the bot's user keeps the source from the public, and whether the library shows its entry to others all the same (I-197). It is private by this bot's own
 * uses and by nothing else (I-201), read as the publishing reads them (`isHidden`): the use is marked, or the entry it holds is private, or another use of the
 * same address is. An entry of the same address that the user keeps elsewhere, or a source of the configuration that this bot has no use of, makes it no private one.
 */
function markOf(
  entry: LibraryEntry | undefined,
  uses: readonly BotEntry[],
  feedAddress?: string
): Pick<BotSource, 'private' | 'shared' | 'starter'> {
  if (entry === undefined) return { private: false, shared: false }
  const kept = keptOf(uses)
  const use = uses.find((each) => each.entry.id === entry.id)
  const hidden = use !== undefined ? isHidden(use, kept) : feedAddress !== undefined && kept.feeds.has(feedAddress)
  return {
    private: hidden,
    shared: entry.visibility !== LIBRARY_VISIBILITY.Private,
    // Given at the start by the starter set of the bot's language (28.9)
    ...(use?.starter === true && { starter: true })
  }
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
            name: shownNameOf(entry, userId),
            ...(isVisibleTo(entry, userId) && { sourceId: entry.id }),
            dead: false,
            off: false,
            found,
            ofRussia: isOfRussia(entry.address),
            ...markOf(entry, uses)
          }
        ]
  )
}
