/** The language model could not give a usable answer: the use case records it on the search run or the post, and the cause says why. */
export class LanguageModelFailed extends Error {
  /** What failed, without the words the message starts with. */
  readonly reason: string

  constructor(reason: string, cause?: unknown) {
    super(`the language model failed: ${reason}`, { cause })
    this.reason = reason
    this.name = 'LanguageModelFailed'
  }
}
