import {
  type BotConfiguration,
  type BotLanguage,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  SOURCE_KIND,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import { type Clock, isBlockedDomain, type Logger, outletDomainOf } from '@quaerentor/kernel'
import type { SnapshotFollower } from '../../bot-versions/index.js'
import type { Bots } from '../../bots/index.js'
import type { Runs } from '../../runs/index.js'
import { mergeKeptHosts, outletsToAdd } from '../domain/outlet.js'
import type { FindFeeds } from './find-feeds.js'
import type { Library } from './library.js'
import type { OutletRepository } from './outlet-repository.js'

/** The language of the feed that a bot wants of each outlet: none for a bot that looks for no feeds, for one it blocks, or whose feed it has. */
function feedLanguages({ language, sources }: BotConfiguration): (domain: string) => BotLanguage | null {
  const own = new Set(
    sources.sources.flatMap((source) =>
      source.kind === SOURCE_KIND.Rss ? source.feeds.map(({ domain }) => outletDomainOf(domain)) : []
    )
  )
  return (domain) =>
    sources.outlets.findFeeds && !own.has(domain) && !isBlockedDomain(domain, sources.blocked) ? language : null
}

/**
 * Finds the outlets of the items a bot's runs keep (0.1.0's task 8.5), after the writing of each run: from the records of the candidates, with
 * no search of its own. The bot's outlets get how often they were kept; an outlet kept in enough of its runs joins the library as any source
 * of its user does (11.11), becomes the bot's, up to the bot's cap, and its feed is searched. One an admin rejected is never added again.
 */
export class FindOutlets {
  constructor(
    private readonly runs: Pick<Runs, 'find' | 'keptHosts'>,
    private readonly bots: Pick<Bots, 'configurationOf' | 'recordSources'>,
    private readonly library: Pick<Library, 'add'>,
    private readonly outlets: OutletRepository,
    private readonly feeds: Pick<FindFeeds, 'searchDue'>,
    private readonly follower: SnapshotFollower,
    private readonly clock: Clock,
    private readonly log: Logger
  ) {}

  async update(runId: string): Promise<void> {
    const run = await this.runs.find(runId)
    const configuration = run === null ? null : await this.bots.configurationOf(run.botId, run.botVersion)
    if (run === null || configuration === null) return
    const { blocked, outlets: rules } = configuration.sources
    const feedLanguageOf = feedLanguages(configuration)
    const kept = mergeKeptHosts(await this.runs.keptHosts(run.botId))
    const known = new Map((await this.outlets.ofBot(run.botId)).map((outlet) => [outlet.domain, outlet]))
    for (const { domain, runs, topics } of kept) {
      const outlet = known.get(domain)
      if (outlet === undefined) continue
      await this.outlets.updateFound(run.botId, outlet.entryId, { runs, topics, feedLanguage: feedLanguageOf(domain) })
    }

    const added: string[] = []
    const room = rules.maxAdded - [...known.values()].filter(({ found }) => found).length
    for (const { domain, runs, topics } of outletsToAdd(kept, new Set(known.keys()), blocked, rules)) {
      if (added.length >= room) break
      const entry = await this.library.add(run.userId, {
        kind: LIBRARY_KIND.Outlet,
        address: domain,
        name: domain,
        private: false
      })
      if (!entry.ok || entry.value.visibility === LIBRARY_VISIBILITY.Rejected) continue
      await this.outlets.addFound(
        run.botId,
        entry.value.id,
        { runs, topics, feedLanguage: feedLanguageOf(domain) },
        { id: runId, at: this.clock.now() }
      )
      added.push(domain)
    }
    // The sites that one run found are one version of the bot, made by the service by itself (I-202); asked on every update, so that sites written by an
    // update that failed before it are recorded by the next one
    await this.bots.recordSources(run.botId, VERSION_AUTHOR.Service)
    // A public bot whose user lets it follow its sources takes the new ones into its snapshot, when no change by hand waits (I-203); what fails here is
    // told and never fails the finding of the outlets, which the next run or the switch of the checkbox brings again
    await this.follower.follow(run.botId).catch((error: unknown) => {
      this.log.warn(
        { runId, botId: run.botId, error: String(error) },
        'the public snapshot of a bot did not follow its sources'
      )
    })
    if (added.length > 0) {
      this.log.info({ runId, botId: run.botId, outlets: added }, 'outlets were added')
      await this.feeds.searchDue()
    }
  }
}
