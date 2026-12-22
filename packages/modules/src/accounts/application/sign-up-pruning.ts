import type { Clock } from '@quaerentor/kernel'
import { type LegalAcceptanceRepository, unclaimedBefore } from './legal-pages.js'
import { REQUEST_COUNTS_KEPT_MS, type RequestCounts } from './sign-up-limits.js'

/** The token of `SignUpPruning` among the providers of the runner. */
export const SIGN_UP_PRUNING = Symbol('SignUpPruning')

/** The pass that deletes what the sign-up leaves behind. */
export interface SignUpLeavings {
  run(): Promise<void>
}

/**
 * What the sign-up leaves behind and nobody takes (I-153): the acceptances of an email that no user took in 30 days, and the counts of the
 * windows of its limit that began a day ago. The maintenance schedule runs it, so that they go without a new sign-up to prune them.
 */
export class SignUpPruning implements SignUpLeavings {
  constructor(
    private readonly acceptances: Pick<LegalAcceptanceRepository, 'prune'>,
    private readonly counts: Pick<RequestCounts, 'deleteBefore'>,
    private readonly clock: Clock
  ) {}

  async run(): Promise<void> {
    const now = this.clock.now()
    await this.acceptances.prune(unclaimedBefore(now))
    await this.counts.deleteBefore(new Date(now.getTime() - REQUEST_COUNTS_KEPT_MS))
  }
}
