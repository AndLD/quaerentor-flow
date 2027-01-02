import type { OwnFault } from '@quaerentor/kernel'

/** The web search could not answer: the use case records it on the search run, and the cause says why. */
export class SearchFailed extends Error {
  constructor(
    /** What failed, without the prefix of the message. */
    readonly reason: string,
    cause?: unknown,
    /** What of the user's own setup failed it, which is no incident (task 18.3). */
    readonly fault?: OwnFault
  ) {
    super(`the search failed: ${reason}`, { cause })
    this.name = 'SearchFailed'
  }
}
