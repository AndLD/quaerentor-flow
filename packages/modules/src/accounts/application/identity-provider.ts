/** What the identity provider gives for a sign-in: a short-lived token that proves it, and one that gets the next. */
export interface IdentityTokens {
  readonly accessToken: string
  readonly refreshToken: string
}

/** The person a sign-in proved, as the identity provider knows them. */
export interface IdentifiedPerson {
  /** The provider's lasting id of the person; their email can change. */
  readonly subject: string
  readonly email: string
  /** The language the person signed up in, when the provider has one the service speaks. */
  readonly language: string | null
}

export interface Identification {
  readonly tokens: IdentityTokens
  readonly person: IdentifiedPerson
}

/** The flows of passwords and tokens that the identity provider keeps (record 0005); a refusal is an `IdentityRefused`. */
export interface IdentityProvider {
  signIn(email: string, password: string): Promise<Identification>
  /** The next tokens of a session whose access token expired. */
  refresh(refreshToken: string): Promise<IdentityTokens>
  /** Ends a refresh token, and the access tokens made with it. */
  revoke(refreshToken: string): Promise<void>
  /**
   * Whether this is the password of the account of this email, asked before a change that the session alone must not make (task 12.17);
   * it opens no session. An account with no password (signed up with Google) has none to give.
   */
  checkPassword(email: string, password: string): Promise<boolean>
}

export const IDENTITY_REFUSAL = {
  /** A wrong email or password, or a token the provider no longer takes; which one is never told. */
  Credentials: 'credentials',
  /** The email of the account is not confirmed yet. */
  EmailNotConfirmed: 'email_not_confirmed',
  /** Too many tries: the provider refuses for a while. */
  TooManyAttempts: 'too_many_attempts',
  /** A sign-up with an email that has an account. */
  EmailTaken: 'email_taken',
  /** A new password that the provider's policy refuses. */
  PasswordRefused: 'password_refused',
  /** A wrong or an expired code, or the code of a person the provider does not know. */
  CodeRefused: 'code_refused',
  /** The current password that a change of the password was given is not the account's. */
  CurrentPasswordRefused: 'current_password_refused',
  /** A new person, while the admins have closed the sign-up: no account is made for them here. */
  SignUpClosed: 'sign_up_closed'
} as const

export type IdentityRefusal = (typeof IDENTITY_REFUSAL)[keyof typeof IDENTITY_REFUSAL]

/** The identity provider said no. */
export class IdentityRefused extends Error {
  constructor(readonly reason: IdentityRefusal) {
    super(`The identity provider refused: ${reason}`)
    this.name = 'IdentityRefused'
  }
}

/** The identity provider gave no usable answer: it is not configured, not reachable, or failed. */
export class IdentityUnavailable extends Error {
  constructor(cause: unknown) {
    super('The identity provider gave no answer', { cause })
    this.name = 'IdentityUnavailable'
  }
}
