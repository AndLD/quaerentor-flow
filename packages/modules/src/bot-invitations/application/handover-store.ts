import type { HandoverKeeps } from '@quaerentor/contracts'
import type { Limits } from '../../plans/index.js'

/** What the store needs of the new owner's plan, to see whether a bot fits it: the number of bots, the topics and the fixed items of a bot. */
export type HandoverLimits = Pick<Limits, 'bots' | 'topicsPerBot' | 'fixedItemsPerBot'>

/** What the accepting of an offer of the bot is asked to do. */
export interface HandoverRequest {
  readonly invitationId: string
  readonly newOwnerId: string
  readonly at: Date
  /** The id of the record that is kept with the bot. */
  readonly recordId: string
  readonly limits: HandoverLimits
}

/** How the handing over ended. */
export const HANDOVER = { Done: 'done', Ended: 'ended', Busy: 'busy', DoesNotFit: 'does-not-fit' } as const

export type HandoverOutcome =
  | {
      readonly kind: typeof HANDOVER.Done
      readonly botId: string
      readonly botName: string
      readonly formerOwnerId: string
      readonly keeps: HandoverKeeps
      /** The guests the bot has now, but the former owner who stayed: they are told that the owner changed. */
      readonly guestIds: readonly string[]
    }
  | { readonly kind: typeof HANDOVER.Ended }
  | { readonly kind: typeof HANDOVER.Busy }
  /** The limits of the new owner's plan that the bot passes, by their names. */
  | { readonly kind: typeof HANDOVER.DoesNotFit; readonly limits: readonly string[] }

/** The store of the handing over of a bot: all of it is one change of the store, or none. */
export interface HandoverStore {
  /**
   * Hands the bot of the offer over to `newOwnerId`, under the hold of both users' rows and the bot's, in one transaction: refused while a run, a resend or a
   * clearing of the bot works, and when the bot does not fit the plan; nothing is changed then.
   */
  handOver(request: HandoverRequest): Promise<HandoverOutcome>
}
