/** The formatting of a line of a post. */
export const TextStyle = {
  Plain: 'plain',
  Bold: 'bold',
  Italic: 'italic',
  Underline: 'underline',
  /** Hidden until the reader taps it (Telegram's spoiler). */
  Spoiler: 'spoiler'
} as const

export type TextStyle = (typeof TextStyle)[keyof typeof TextStyle]
