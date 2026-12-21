import type { Clock, Logger } from '@quaerentor/kernel'
import type { KeyFinding } from '../../accounts/index.js'
import type { LanguageModel } from '../application/language-model.js'
import type { LanguageModels, ModelRequests } from '../application/language-models.js'
import { GeminiLanguageModel } from './gemini/gemini-language-model.js'
import { LanguageModelWithFallback } from './gemini/language-model-with-fallback.js'

/** The models of Gemini (0.1.0's adapter), their names configuration, asked with a user's own key, or for a test run with the service's. */
export interface GeminiSettings {
  readonly apiUrl: string
  readonly model: string
  /** The model asked when the first is not available (I-15); none for no second. */
  readonly fallbackModel: string | undefined
}

/**
 * The wait for one answer of the second model (0.1.x's number): in an overload a large selection sent to it can take much longer than the
 * first model's minute.
 */
const FALLBACK_REQUEST_TIMEOUT_MS = 180_000

export class GeminiModels implements LanguageModels {
  constructor(
    private readonly settings: GeminiSettings,
    private readonly log: Logger,
    private readonly clock: Clock
  ) {}

  modelOf(apiKey: string, keyFound?: KeyFinding, requests?: ModelRequests): LanguageModel {
    const { apiUrl, model, fallbackModel } = this.settings
    const gemini = (
      name: string,
      options: { maxTries?: number; requestTimeoutMs?: number } = {}
    ): GeminiLanguageModel =>
      new GeminiLanguageModel({
        apiKey,
        apiUrl,
        model: name,
        ...options,
        ...(keyFound && { keyFound }),
        ...(requests && { fetch: requests }),
        onRefusedAnswer: (reason) => {
          this.log.warn({ model: name, reason }, 'an answer of the language model was refused')
        },
        // What tells an overload from a spent quota (0.1.x's line): no key and nothing of the request or the answer
        onRequestEnded: ({ tries, modelVersion, tokens }) => {
          this.log.info({ model: name, modelVersion, tries, tokens }, 'a request to the language model ended')
        }
      })
    return new LanguageModelWithFallback(
      { name: model, model: gemini(model), onceModel: gemini(model, { maxTries: 1 }) },
      fallbackModel === undefined
        ? undefined
        : { name: fallbackModel, model: gemini(fallbackModel, { requestTimeoutMs: FALLBACK_REQUEST_TIMEOUT_MS }) },
      this.log,
      this.clock
    )
  }
}
