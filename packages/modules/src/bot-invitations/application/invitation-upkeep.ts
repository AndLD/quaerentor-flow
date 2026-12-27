import type { Clock } from '@quaerentor/kernel'
import { INVITATION_HELD_DAYS } from './bot-invitations.js'
import type { InvitationStore } from './invitation-store.js'

export const INVITATION_UPKEEP = Symbol('InvitationUpkeep')

const DAY_MS = 86_400_000

/** How long the count of an invitation sent is kept: a day is counted, and a day more is slack. */
const SENDS_KEPT_MS = 2 * DAY_MS

/** What the pass of the maintenance does for the invitations. */
export interface InvitationLeavings {
  run(): Promise<void>
}

/**
 * The hourly upkeep of the invitations (task 22.3): the clock of an invitation whose person waits on the waiting list is held, and runs again when they are let
 * in; an invitation that ran out, one held for ninety days, and one of a bot that was deleted end, and the address is erased with each.
 */
export class InvitationUpkeep implements InvitationLeavings {
  constructor(
    private readonly store: InvitationStore,
    private readonly clock: Clock
  ) {}

  async run(): Promise<void> {
    const now = this.clock.now()
    await this.store.holdWaiting(now)
    await this.store.releaseAdmitted(now)
    await this.store.endOld(now, new Date(now.getTime() - INVITATION_HELD_DAYS * DAY_MS))
    await this.store.pruneSends(new Date(now.getTime() - SENDS_KEPT_MS))
  }
}
