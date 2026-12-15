/** What the sign-in page tells a person who came from another page; the address holds this word and never a person's data. */
export const NOTICE = { EmailConfirmed: 'confirmed', PasswordChanged: 'password-changed' } as const

export type Notice = (typeof NOTICE)[keyof typeof NOTICE]

export const noticeOf = (raw: string | undefined): Notice | null =>
  Object.values(NOTICE).find((known) => known === raw) ?? null
