import { LanguageModelFailed } from './language-model-failed.js'

/** The language model answered, but no answer could be used: the reason says why, and another model may answer the same request (I-29). */
export class LanguageModelAnswerRefused extends LanguageModelFailed {
  constructor(reason: string, cause?: unknown) {
    super(reason, cause)
    this.name = 'LanguageModelAnswerRefused'
  }
}
