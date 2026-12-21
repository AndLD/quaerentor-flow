import type { KeyFinding } from '../../accounts/index.js'
import type { SourceSettings } from '../domain/source-settings.js'
import type { ActiveOutlets } from './active-outlets.js'
import type { ItemSearcher } from './item-searcher.js'

/** Makes the search of a source of a bot's configuration, with its user's key of Tavily where the source needs one (record 0008) and the
 * bot's outlets beside the source's own; `keyFound` is told what the requests with the key find of it, and `requests` sends them for a test run. */
export interface SearcherFactory {
  searcherOf(
    settings: SourceSettings,
    tavilyKey: string | null,
    outlets: ActiveOutlets,
    keyFound?: KeyFinding,
    requests?: (url: string, init: RequestInit) => Promise<Response>
  ): ItemSearcher
}
