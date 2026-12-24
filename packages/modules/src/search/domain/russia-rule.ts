import { isOfRussia, normalizeLink, outletDomainOf } from '@quaerentor/kernel'

/** What a run asks of an item to know whether it belongs to Russia: the host it comes from, its link, and the feed that found it, if any. */
export interface ItemOfRussia {
  readonly source: string
  readonly link: string
  readonly finder?: string | undefined
}

/**
 * The option "Leave out media from Russia" for one run (I-94): every item whose address belongs to Russia is dropped, except what the user
 * added by hand, whose word goes before the option: the sites and feeds they chose themselves. A run's rule counts the links it left out, so
 * that the page of the run can say it. Off, it leaves nothing out.
 */
export class RussiaRule {
  private readonly links = new Set<string>()
  private readonly sites: ReadonlySet<string>
  private readonly feeds: ReadonlySet<string>

  /** `bySite` are the domains and `byFeed` the ids of the feeds (`rss:<domain>`) that the user chose by hand. */
  constructor(
    private readonly on: boolean,
    bySite: readonly string[] = [],
    byFeed: readonly string[] = []
  ) {
    this.sites = new Set(bySite.map(outletDomainOf))
    this.feeds = new Set(byFeed)
  }

  /** A rule that leaves nothing out. */
  static off(): RussiaRule {
    return new RussiaRule(false)
  }

  /** Whether an address is left out by the option, which counts nothing: the outlets of a bot's set are told so. */
  appliesTo(host: string): boolean {
    return this.on && isOfRussia(host) && !this.sites.has(outletDomainOf(host))
  }

  /** Whether an item is left out; the link of one that is, is counted once however often a run sees it. */
  leavesOut({ source, link, finder }: ItemOfRussia): boolean {
    if (finder !== undefined && this.feeds.has(finder)) return false
    if (!this.appliesTo(source)) return false
    this.links.add(normalizedOrSame(link))
    return true
  }

  /** How many links the run left out. */
  get leftOut(): number {
    return this.links.size
  }
}

/** The link as the same-link check knows it, so that one story under two addresses counts once; a text that is no link counts as it is. */
function normalizedOrSame(link: string): string {
  try {
    return normalizeLink(link)
  } catch {
    // normalizeLink throws only a DomainRuleViolation, for a text that is not a link to a web page
    return link
  }
}
