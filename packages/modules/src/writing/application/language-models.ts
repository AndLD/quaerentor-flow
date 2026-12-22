import type { KeyFinding } from '../../accounts/index.js'
import type { LanguageModel } from './language-model.js'

/** How a model's requests are sent, where they are not sent with `fetch` alone. */
export type ModelRequests = (url: string, init: RequestInit) => Promise<Response>

/**
 * Makes the language model of a run with its user's own key of Gemini (record 0008), or for a test run with `requests` that sends each with
 * a key of the service (record 0013).
 */
export interface LanguageModels {
  modelOf(apiKey: string, keyFound?: KeyFinding, requests?: ModelRequests): LanguageModel
}
