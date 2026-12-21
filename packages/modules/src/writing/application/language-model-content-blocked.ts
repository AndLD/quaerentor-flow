import { LanguageModelAnswerRefused } from './language-model-answer-refused.js'

/** The model's provider refused the request by its own rules on content, so it gave no answer; asking again does not help. */
export class LanguageModelContentBlocked extends LanguageModelAnswerRefused {
  constructor(reason: string, cause?: unknown) {
    super(reason, cause)
    this.name = 'LanguageModelContentBlocked'
  }
}
