import { LanguageModelFailed } from './language-model-failed.js'

/** The language model spent all its tries on an overload, a rate limit or a timeout: another model may answer the same request (I-15). */
export class LanguageModelUnavailable extends LanguageModelFailed {
  constructor(reason: string, cause?: unknown) {
    super(reason, cause)
    this.name = 'LanguageModelUnavailable'
  }
}
