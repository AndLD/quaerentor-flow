/** The language rules of the post check, which the owner edits (task 4.3a): what a Ukrainian post must not hold, and what the model is told. */
export interface LanguageRules {
  /** The letters Ukrainian does not use: a text that holds one is not written in Ukrainian. Each is one letter. */
  readonly nonUkrainianLetters: readonly string[]
  /** Further rules for the model, each a sentence added to its instruction. */
  readonly notes: readonly string[]
}

/** The letters of `text` that `rules` forbid, each once, in lower case, in the order they first appear; empty for a text that holds none. */
export function forbiddenLettersOf(text: string, rules: LanguageRules): string[] {
  const forbidden = new Set(rules.nonUkrainianLetters.map((letter) => letter.toLowerCase()))
  const found = Array.from(text.toLowerCase()).filter((letter) => forbidden.has(letter))
  return Array.from(new Set(found))
}
