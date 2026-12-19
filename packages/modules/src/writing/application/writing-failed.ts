/** A lasting failure of the writing stage: the run fails at once with the reason, without trying again. */
export class WritingFailed extends Error {
  constructor(readonly reason: string) {
    super(`the writing failed: ${reason}`)
    this.name = 'WritingFailed'
  }
}
