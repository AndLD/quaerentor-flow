import type { SourceSettings } from '../domain/news-source.js'
import type { NewsSearcher } from './news-searcher.js'

/** Makes the search of a source of a bot's configuration, with its user's key of Tavily where the source needs one (record 0008). */
export interface SearcherFactory {
  searcherOf(settings: SourceSettings, tavilyKey: string | null): NewsSearcher
}
