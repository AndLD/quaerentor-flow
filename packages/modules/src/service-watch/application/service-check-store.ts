import type { ServiceCheckReason } from '@quaerentor/contracts'

/** The last checks of the service's keys and bot, by the key's id or the bot's name. */
export interface ServiceCheckStore {
  /** Keeps a good answer, or with a reason a bad one, beside the last of the other kind. */
  record(target: string, at: Date, reason: ServiceCheckReason | null): Promise<void>
}
