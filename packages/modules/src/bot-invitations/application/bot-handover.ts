import { type Clock, type Logger, NOTIFICATION_KIND, type Notice, type Notifier } from '@quaerentor/kernel'
import { BOT_ACCESS } from '../../bot-access/index.js'
import type { Bots } from '../../bots/index.js'
import type { UserLimits } from '../../plans/index.js'
import type { GuestRoom } from './guest-room.js'
import { HANDOVER, type HandoverStore } from './handover-store.js'
import type { StoredInvitation } from './invitation-store.js'

export const BOT_HANDOVER = Symbol('BotHandover')

/** Why an offer of a bot is not accepted: it is not, for want of a quiet bot or a plan that fits it. */
export const HANDOVER_REFUSAL = { Busy: 'busy', DoesNotFit: 'does-not-fit' } as const

export type HandoverAnswer =
  | { readonly kind: 'done'; readonly botId: string; readonly formerOwnerId: string }
  | { readonly kind: typeof HANDOVER_REFUSAL.Busy }
  | { readonly kind: typeof HANDOVER_REFUSAL.DoesNotFit; readonly limits: readonly string[] }
  | { readonly kind: 'ended' }

/** What a notification of a handover calls a person: the name, else the address masked (the notifier's caller makes the label). */
interface Labels {
  readonly newOwner: string
}

/**
 * The accepting of the offer of a bot (task 22.6): the new owner's plan says whether the bot fits it, the store changes everything or nothing, and then the
 * schedule is mirrored (the bot is paused), the guests above the new plan's number rest, and the persons concerned are told. The offer is made and answered as
 * an invitation is (task 22.3); this is only what the accepting of one whose access is the bot itself does.
 */
export class BotHandover {
  constructor(
    private readonly store: HandoverStore,
    /** The new owner's plan, to see whether the bot fits it. */
    private readonly limits: Pick<UserLimits, 'limitsOf'>,
    private readonly rooms: Pick<GuestRoom, 'applyTo'>,
    private readonly schedule: Pick<Bots, 'syncSchedule'>,
    private readonly notifier: Notifier,
    private readonly clock: Clock,
    private readonly newId: () => string,
    private readonly log: Logger
  ) {}

  /** Hands the bot of the offer over to the user who accepts it. */
  async accept(offer: StoredInvitation, newOwnerId: string, labels: Labels): Promise<HandoverAnswer> {
    const { bots, topicsPerBot, fixedItemsPerBot } = await this.limits.limitsOf(newOwnerId)
    const outcome = await this.store.handOver({
      invitationId: offer.id,
      newOwnerId,
      at: this.clock.now(),
      recordId: this.newId(),
      limits: { bots, topicsPerBot, fixedItemsPerBot }
    })
    if (outcome.kind === HANDOVER.Busy) return { kind: HANDOVER_REFUSAL.Busy }
    if (outcome.kind === HANDOVER.DoesNotFit) return { kind: HANDOVER_REFUSAL.DoesNotFit, limits: outcome.limits }
    if (outcome.kind === HANDOVER.Ended) return { kind: 'ended' }
    const { botId, botName } = outcome
    // The bot is paused in the store: its schedule goes with it. A failure here is mended by the next start of the API, which mirrors every schedule
    await this.attempt('the schedule of a bot that was handed over was not stopped', () =>
      this.schedule.syncSchedule(newOwnerId, botId)
    )
    // The former owner who stays is the newest guest, and the first to rest where the new plan has not room for everyone
    await this.attempt('the guests of a bot that was handed over were not placed', () =>
      this.rooms.applyTo(newOwnerId).then(() => undefined)
    )
    const at = String(this.clock.now().getTime())
    await this.told(outcome.formerOwnerId, {
      kind: NOTIFICATION_KIND.BotInvitationAnswered,
      params: { botId, botName, answer: 'accepted', who: labels.newOwner, access: BOT_ACCESS.Owner },
      key: `invitation-answer-${offer.id}`
    })
    await this.told(newOwnerId, {
      kind: NOTIFICATION_KIND.BotAccessChanged,
      params: { botId, botName, change: 'owner' },
      key: `access-${botId}-${newOwnerId}-owner-${at}`
    })
    for (const guestId of outcome.guestIds) {
      await this.told(guestId, {
        kind: NOTIFICATION_KIND.BotAccessChanged,
        params: { botId, botName, change: 'new_owner', who: labels.newOwner },
        key: `access-${botId}-${guestId}-new_owner-${at}`
      })
    }
    return { kind: 'done', botId, formerOwnerId: outcome.formerOwnerId }
  }

  // What comes after the change of the store does not undo it
  private async attempt(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work()
    } catch (error) {
      this.log.error({ error }, what)
    }
  }

  private async told(userId: string, notice: Notice): Promise<void> {
    try {
      await this.notifier.tell(userId, notice)
    } catch (error) {
      this.log.error({ error, kind: notice.kind }, 'a notification of a handover was not told')
    }
  }
}
