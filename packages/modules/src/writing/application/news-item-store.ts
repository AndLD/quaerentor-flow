import type { NewsItemRepository } from './news-item-repository.js'

/** The stories of one bot, as a run of it sees them: those of its other runs. */
export interface NewsItemStore {
  forRun(botId: string, runId: string): NewsItemRepository
}
