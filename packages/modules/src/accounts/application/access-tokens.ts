/** The session's access token that a use case acts with: never given to the browser and never logged. */
export interface AccessTokens {
  /** The access token of a request's session (the guard has refreshed it already), or nothing when the session is over. */
  accessTokenOf(secret: string | undefined): Promise<string | null>
}

/** The access token of a request's session; throws a `SessionEnded` when the session is over. */
export async function tokenOf(sessions: AccessTokens, secret: string | undefined): Promise<string> {
  const token = await sessions.accessTokenOf(secret)
  if (token === null) throw new SessionEnded()
  return token
}

/** Sessions ended here; the provider did not answer to the revocation of the tokens of `unrevoked` of them, whose access tokens end by themselves. */
export interface EndedSessions {
  readonly ended: number
  readonly unrevoked: number
}

/** What a change of the password does to the other sessions of the account (task 12.17): the provider ends none by itself. */
export interface SessionEnding {
  /** Ends every session of a user but the request's own. */
  endOthers(secret: string | undefined, userId: string): Promise<EndedSessions>
  /** Ends every session of the account of an email. */
  endOfEmail(email: string): Promise<EndedSessions>
}

/** The session ended between the guard and the call that needs its token. */
export class SessionEnded extends Error {
  constructor() {
    super('The session ended')
    this.name = 'SessionEnded'
  }
}
