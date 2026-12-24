import { mergeFoundItems, type SourceAnswer } from '../domain/merge-found-items.js'
import type { ItemCandidate } from '@quaerentor/kernel'
import {
  candidatesPerQuery,
  searchBudgetOf,
  type SourceFailure,
  type SourceSettings
} from '../domain/source-settings.js'
import type { TimeWindow } from '@quaerentor/kernel'
import { RussiaRule } from '../domain/russia-rule.js'
import type { ItemSearcher } from './item-searcher.js'
import { SearchFailed } from './search-failed.js'

// 0.1.0's sources of a run (task 8.1), as a bot's: the bot's configuration says which are enabled, so the admin bot's switches are gone.

/** A source of a bot's configuration with the search of its kind. */
export interface Source {
  readonly settings: SourceSettings
  readonly searcher: ItemSearcher
}

/** The part of the logger the sources write to. */
export interface SearchSourcesLog {
  info(fields: object, message: string): void
  warn(fields: object, message: string): void
}

/** How often a test run may search: it looks further back when it finds too little, within a bound of the service's own. */
export interface Passes {
  /** The windows it may search, each with all its queries. */
  readonly passes: number
  /** The most searches of one source over all its windows; the first window is searched as a run's is, however many queries it has. */
  readonly most: number
}

/**
 * The enabled sources of one run. Every source still answering is asked each query; a source that fails is logged and asked no more in the
 * run, and the run goes on with the others. A query fails only when every enabled source has failed, or when no source is enabled.
 */
export class RunSources {
  private readonly answering: Source[] = []
  private readonly failed: SourceFailure[] = []
  private readonly noneEnabled: boolean
  /** The searches each source has made, counted where the run may search more than once. */
  private readonly made = new Map<Source, number>()

  constructor(
    enabled: readonly Source[],
    private readonly queries: number,
    private readonly blocked: readonly string[],
    private readonly log: SearchSourcesLog,
    private readonly again?: Passes,
    private readonly russia: RussiaRule = RussiaRule.off()
  ) {
    for (const source of enabled) {
      const budget = searchBudgetOf(source.settings)
      if (budget !== undefined && queries > budget) {
        this.fail(
          source,
          `the run needs ${String(queries)} searches (the queries of the criteria and the fixed items' own), more than the ${String(budget)} it may make a run`
        )
      } else {
        this.answering.push(source)
      }
    }
    this.noneEnabled = enabled.length === 0
  }

  private readonly heard = new Set<string>()

  /** Whether a source that answers may make this many searches more: a test run looks further back only then. */
  affords(searches: number): boolean {
    return this.answering.some((source) => (this.made.get(source) ?? 0) + searches <= this.allowanceOf(source))
  }

  /** The sources that answered a query of the run and have not failed one since. */
  answered(): string[] {
    return this.answering.map(({ settings }) => settings.id).filter((id) => this.heard.has(id))
  }

  /** How many links the option to leave out the media of Russia kept out of the run so far (I-94). */
  leftOutOfRussia(): number {
    return this.russia.leftOut
  }

  /** The sources that failed so far, in the order they failed. */
  failures(): readonly SourceFailure[] {
    return [...this.failed]
  }

  /**
   * The candidates of `query` from every source still answering, merged: one for each link, with the sources that found it. `terms` are the
   * words a source that cannot search matches instead (task 8.3); `sourceIds`, when not empty, limit the sources asked to those (a fixed
   * item's search, task 8.7). Throws `SearchFailed` when no source is enabled or every one has failed, or when none of `sourceIds` answers.
   */
  async search(
    query: string,
    window: TimeWindow,
    terms: readonly string[] = [],
    sourceIds: readonly string[] = []
  ): Promise<ItemCandidate[]> {
    this.expectAnswering()
    const asked = this.answering.filter(
      (source) =>
        (sourceIds.length === 0 || sourceIds.includes(source.settings.id)) &&
        (this.made.get(source) ?? 0) < this.allowanceOf(source)
    )
    if (asked.length === 0) {
      throw new SearchFailed(`none of the sources ${sourceIds.join(', ')} is enabled and answering`)
    }
    if (this.again !== undefined) for (const source of asked) this.made.set(source, (this.made.get(source) ?? 0) + 1)
    const answers = await Promise.allSettled(asked.map(({ searcher }) => searcher.search(query, window, terms)))
    const answered: SourceAnswer[] = []
    answers.forEach((answer, index) => {
      const source = asked[index] as Source
      if (answer.status === 'fulfilled') {
        const share = candidatesPerQuery(source.settings.maxCandidates, this.queries)
        const cut = answer.value.length - share
        if (cut > 0) {
          this.log.info({ source: source.settings.id, query, cut, share }, 'a source found more than its share')
        }
        this.heard.add(source.settings.id)
        answered.push({ sourceId: source.settings.id, found: answer.value.slice(0, share) })
      } else {
        this.answering.splice(this.answering.indexOf(source), 1)
        this.fail(source, reasonOf(answer.reason), answer.reason)
      }
    })
    this.expectAnswering()
    return mergeFoundItems(answered, this.blocked, this.russia)
  }

  /**
   * The searches a source may make in a test run: those of its first window, and further windows within its budget for each and the service's
   * bound, so that looking further back never spends much more of the service's key than one run does.
   */
  private allowanceOf({ settings }: Source): number {
    const budget = searchBudgetOf(settings)
    if (this.again === undefined || budget === undefined) return Number.POSITIVE_INFINITY
    return Math.max(this.queries, Math.min(budget * this.again.passes, this.again.most))
  }

  private expectAnswering(): void {
    if (this.noneEnabled) {
      throw new SearchFailed('no source of the search is enabled')
    }
    if (this.answering.length === 0) {
      throw new SearchFailed(
        `every enabled source failed: ${this.failed.map(({ sourceId, reason }) => `${sourceId}: ${reason}`).join('; ')}`
      )
    }
  }

  private fail(source: Source, reason: string, error?: unknown): void {
    this.failed.push({ sourceId: source.settings.id, reason })
    this.log.warn({ source: source.settings.id, err: error, reason }, 'a source of the search failed')
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof SearchFailed) {
    return error.reason
  }
  return error instanceof Error ? error.message : String(error)
}
