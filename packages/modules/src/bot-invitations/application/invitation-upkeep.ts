import { INVITATION_DAYS } from '@quaerentor/contracts'
import { type Clock, type Logger, NOTIFICATION_KIND, type Notifier } from '@quaerentor/kernel'
import { INVITATION_HELD_DAYS } from './bot-invitations.js'
import type { GuestRoom } from './guest-room.js'
import type { InvitationStore } from './invitation-store.js'
import { maskEmail } from './mask-email.js'

export const INVITATION_UPKEEP = Symbol('InvitationUpkeep')

const DAY_MS = 86_400_000

/** How long the count of an invitation sent is kept: a day is counted, and a day more is slack. */
const SENDS_KEPT_MS = 2 * DAY_MS

/** What the pass of the maintenance does for the invitations. */
export interface InvitationLeavings {
  run(): Promise<void>
}

/**
 * The hourly upkeep of the invitations (task 22.3, 22.5): the owner is told of an invitation whose days ran out, and of nothing else of the invitations' clocks; the clock of an invitation whose person waits on the waiting list is held, and runs again when they are let
 * in; an invitation that ran out, one made more than the days it waits and ninety more ago (the wait on the waiting list is not counted, up to that), and one of a bot that was deleted end, and the address is erased with each.
 */
export class InvitationUpkeep implements InvitationLeavings {
  constructor(
    private readonly store: InvitationStore,
    private readonly clock: Clock,
    private readonly notifier: Notifier,
    private readonly room: Pick<GuestRoom, 'applyToAll'>,
    private readonly log: Logger
  ) {}

  async run(): Promise<void> {
    const now = this.clock.now()
    // Told before the invitations end, so that none ends untold; the day is the same for every address, so the owner learns nothing of the person's wait
    await this.tellExpired(now)
    await this.store.holdWaiting(now)
    await this.store.releaseAdmitted(now)
    await this.store.endOld(now, new Date(now.getTime() - (INVITATION_DAYS + INVITATION_HELD_DAYS) * DAY_MS))
    await this.store.pruneSends(new Date(now.getTime() - SENDS_KEPT_MS))
    // The guests of an owner whose plan or limit changed are brought within it, and back out of it
    await this.room.applyToAll()
  }

  private async tellExpired(now: Date): Promise<void> {
    for (const invitation of await this.store.claimExpired(now, INVITATION_DAYS)) {
      try {
        await this.notifier.tell(invitation.invitedBy, {
          kind: NOTIFICATION_KIND.BotInvitationAnswered,
          params: {
            botId: invitation.botId,
            botName: invitation.botName,
            answer: 'expired',
            who: maskEmail(invitation.email),
            access: invitation.access
          },
          key: `invitation-expired-${invitation.id}`
        })
      } catch (error) {
        this.log.error({ error }, 'the end of an invitation was not told to its owner')
      }
    }
  }
}
