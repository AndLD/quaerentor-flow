/** What the language check makes of a post: passed (as written, or corrected, maybe without some items), or rejected with the reason. */
export const LanguageVerdict = {
  Passed: 'passed',
  Rejected: 'rejected'
} as const

export type LanguageVerdict = (typeof LanguageVerdict)[keyof typeof LanguageVerdict]
