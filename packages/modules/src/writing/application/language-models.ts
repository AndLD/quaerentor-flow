import type { KeyFinding } from '../../accounts/index.js'
import type { LanguageModel } from './language-model.js'

/** Makes the language model of a run with its user's own key of Gemini (record 0008). */
export interface LanguageModels {
  modelOf(apiKey: string, keyFound?: KeyFinding): LanguageModel
}
