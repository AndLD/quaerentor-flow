import type { ItemRepository } from './item-repository.js'

/** The stories of one bot, as a run of it sees them: those of its other runs. */
export interface ItemStore {
  forRun(botId: string, runId: string): ItemRepository
}
