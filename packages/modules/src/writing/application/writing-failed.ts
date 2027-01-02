import type { OwnFault } from '@quaerentor/kernel'

/** A lasting failure of the writing stage: the run fails at once with the reason, without trying again. */
export class WritingFailed extends Error {
  constructor(
    readonly reason: string,
    /** What of the user's own setup failed it, which is no incident (task 18.3). */
    readonly fault?: OwnFault
  ) {
    super(`the writing failed: ${reason}`)
    this.name = 'WritingFailed'
  }
}
