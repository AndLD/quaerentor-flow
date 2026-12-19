import { LanguageModelAnswerRefused } from '../../application/language-model-answer-refused.js'
import { LanguageModelUnavailable } from '../../application/language-model-unavailable.js'
import type { Clock, Logger } from '@quaerentor/kernel'
import type { LanguageModel, StructuredRequest } from '../../application/language-model.js'

/**
 * How long a request to the second model may take: it is a larger, slower model than the first, and the selection of 400 candidates, where the
 * runs met the overload, is not answered by it in the 60 s of the first (measured on the real API, I-15).
 */
export const FALLBACK_REQUEST_TIMEOUT_MS = 180_000

/** How long after the first model spent its tries it gets only one a request (I-27). */
export const OVERLOAD_MEMORY_MS = 10 * 60_000

/** A language model with the name the log shows. */
export interface NamedLanguageModel {
  readonly name: string
  readonly model: LanguageModel
}

/** The first model, which can also be asked with a single try a request. */
export interface FirstLanguageModel extends NamedLanguageModel {
  readonly onceModel: LanguageModel
}

/**
 * The first model, and the second one, if there is one, for a request the first could not answer because it was not available (I-15): it spent
 * its tries on an overload, a rate limit or a timeout. For ten minutes after that the first gets one try a request, so that an overload does not
 * cost every request of a run all of them (I-27); an answer of the first ends this. A request that says so also goes to the second model when
 * the first answered but no answer could be used (I-29). Any other failure, such as a refused request, is not sent to the second model, which
 * would refuse it too. The log says which model answered each request.
 */
export class LanguageModelWithFallback implements LanguageModel {
  private overloadedUntil: number | undefined

  constructor(
    private readonly first: FirstLanguageModel,
    private readonly second: NamedLanguageModel | undefined,
    private readonly logger: Pick<Logger, 'info' | 'warn'>,
    private readonly clock: Clock
  ) {}

  async generateStructured<Answer>(request: StructuredRequest<Answer>): Promise<Answer> {
    const { second } = this
    if (second === undefined) {
      return this.ask(this.first, request)
    }
    const overloaded = this.overloadedUntil !== undefined && this.clock.now().getTime() < this.overloadedUntil
    const model = overloaded ? this.first.onceModel : this.first.model
    try {
      const answer = await this.ask({ name: this.first.name, model }, request)
      this.overloadedUntil = undefined
      return answer
    } catch (error) {
      if (error instanceof LanguageModelAnswerRefused && request.secondModelOnRefusal === true) {
        // The first model answered, so it is not overloaded
        this.overloadedUntil = undefined
        this.logger.warn(
          { model: this.first.name, fallbackModel: second.name, reason: error.message },
          'no answer of the language model could be used, the second one is asked'
        )
        return this.ask(second, request)
      }
      if (!(error instanceof LanguageModelUnavailable)) {
        throw error
      }
      // The one try of an overload does not start the ten minutes again, so all the tries are made once they end
      if (!overloaded) {
        this.overloadedUntil = this.clock.now().getTime() + OVERLOAD_MEMORY_MS
      }
      this.logger.warn(
        { model: this.first.name, fallbackModel: second.name, reason: error.message },
        'the language model is not available, the second one is asked'
      )
      return this.ask(second, request)
    }
  }

  private async ask<Answer>({ name, model }: NamedLanguageModel, request: StructuredRequest<Answer>): Promise<Answer> {
    const answer = await model.generateStructured(request)
    this.logger.info({ model: name }, 'the language model answered')
    return answer
  }
}
