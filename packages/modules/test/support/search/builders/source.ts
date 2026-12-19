import type { NewsSearcher } from '../../../../src/search/application/item-searcher.js'
import { RunSources, type Source } from '../../../../src/search/application/run-sources.js'
import {
  type RssSourceSettings,
  SourceKind,
  type TavilySourceSettings
} from '../../../../src/search/domain/source-settings.js'

/** The settings of an enabled Tavily source `id`, as the owner's sources of 0.1.0 have them, with `changes` laid over them. */
export function aTavilySource(id = 'tavily', changes: Partial<TavilySourceSettings> = {}): TavilySourceSettings {
  return { id, kind: SourceKind.Tavily, enabled: true, maxCandidates: 240, searchesPerRun: 12, domains: [], ...changes }
}

/** A source `id` that searches with `searcher`. */
export function aSource(searcher: NewsSearcher, id = 'tavily', changes: Partial<TavilySourceSettings> = {}): Source {
  return { settings: aTavilySource(id, changes), searcher }
}

/** A source `id` of the outlets' feeds (task 8.3), which has no budget of searches, read with `searcher`. */
export function aFeedsSource(searcher: NewsSearcher, id = 'rss', changes: Partial<RssSourceSettings> = {}): Source {
  return { settings: { id, kind: SourceKind.Rss, enabled: true, maxCandidates: 240, feeds: [], ...changes }, searcher }
}

/** The sources of a run of `queries` searches, with no blocked domain; logs nothing. */
export function runSourcesOf(sources: readonly Source[], queries = 1, blocked: readonly string[] = []): RunSources {
  return new RunSources(sources, queries, blocked, { info: () => undefined, warn: () => undefined })
}
