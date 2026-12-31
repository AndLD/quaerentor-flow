import {
  type BotConfiguration,
  type BotLanguage,
  LIBRARY_KIND,
  LIBRARY_VISIBILITY,
  SOURCE_KIND,
  VERSION_AUTHOR
} from '@quaerentor/contracts'
import { isBlockedDomain, type Logger, outletDomainOf } from '@quaerentor/kernel'
import type { SnapshotFollower, UseToAdd } from '../../bot-versions/index.js'
import type { Bots } from '../../bots/index.js'
import type { Runs } from '../../runs/index.js'
import { mergeKeptHosts, outletsToAdd } from '../domain/outlet.js'
import type { FindFeeds } from './find-feeds.js'
import type { Library } from './library.js'
import type { OutletRepository } from './outlet-repository.js'
import type { OutletSettingsStore } from './outlet-settings.js'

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
 * of its user does (11.11), becomes the bot's, up to the bot's cap, and its feed is searched. One an admin rejected is never added again, nor one that the
 * bot's user took off the bot (28.8).
 *
 * The bot's own checkbox and the service's switch (28.8) stop the adding and the search of feeds, and nothing else: the sites that the bot has stay, and the
 * counts of how often each was kept go on. Either of the two off, no site is added and no feed is searched for the sites that the bot has (their feeds that
 * are known are read as ever); the service's switch wins, and the bot's choice is kept for when it is on.
 */
export class FindOutlets {
  constructor(
    private readonly runs: Pick<Runs, 'find' | 'keptHosts'>,
    private readonly bots: Pick<Bots, 'configurationOf' | 'changeSources'>,
    private readonly library: Pick<Library, 'add'>,
    private readonly outlets: OutletRepository,
    private readonly feeds: Pick<FindFeeds, 'searchDue'>,
    private readonly follower: SnapshotFollower,
    private readonly log: Logger,
    private readonly settings: Pick<OutletSettingsStore, 'botsTakeSources'>
  ) {}

  async update(runId: string): Promise<void> {
    const run = await this.runs.find(runId)
    const configuration = run === null ? null : await this.bots.configurationOf(run.botId, run.botVersion)
    if (run === null || configuration === null) return
    const { blocked, outlets: rules } = configuration.sources
    const takes = rules.addByItself && (await this.settings.botsTakeSources())
    const feedLanguageOf = takes ? feedLanguages(configuration) : (): null => null
    const kept = mergeKeptHosts(await this.runs.keptHosts(run.botId))
    const known = new Map((await this.outlets.ofBot(run.botId)).map((outlet) => [outlet.domain, outlet]))
    for (const { domain, runs, topics } of kept) {
      const outlet = known.get(domain)
      if (outlet === undefined) continue
      await this.outlets.updateFound(run.botId, outlet.entryId, { runs, topics, feedLanguage: feedLanguageOf(domain) })
    }

    const added: string[] = []
    const found: UseToAdd[] = []
    const room = rules.maxAdded - [...known.values()].filter(({ found }) => found).length
    const refused = new Set([...known.keys(), ...(await this.outlets.dismissedBy(run.botId))])
    for (const { domain, runs, topics } of takes ? outletsToAdd(kept, refused, blocked, rules) : []) {
      if (added.length >= room) break
      const entry = await this.library.add(run.userId, {
        kind: LIBRARY_KIND.Outlet,
        address: domain,
        name: domain,
        private: false
      })
      if (!entry.ok || entry.value.visibility === LIBRARY_VISIBILITY.Rejected) continue
      found.push({
        entryId: entry.value.id,
        found: { runId, keptRuns: runs, topics, feedLanguage: feedLanguageOf(domain) }
      })
      added.push(domain)
    }
    // All the sites that this run found are one change: they are written with their version, made by the service by itself and naming this run, in one
    // transaction (I-202, I-207); a run that finds nothing new makes none
    if (found.length > 0) await this.bots.changeSources(run.botId, VERSION_AUTHOR.Service, { add: found })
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
