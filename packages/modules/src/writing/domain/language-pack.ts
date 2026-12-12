import type { LanguageRules } from './language-rules.js'

/** The letters a post in Ukrainian never holds: those of Russian that Ukrainian does not use (0.1.0's language rules). */
export const RUSSIAN_ONLY_LETTERS = ['ё', 'ы', 'э', 'ъ'] as const

/** The rules of the language check of a bot that writes in Ukrainian, with the notes of its user (the product's bots, Language). */
export const ukrainianRules = (notes: readonly string[]): LanguageRules => ({
  nonUkrainianLetters: RUSSIAN_ONLY_LETTERS,
  notes
})
