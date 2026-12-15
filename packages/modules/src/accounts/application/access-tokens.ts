/** The session's access token that a use case acts with: never given to the browser and never logged. */
export interface AccessTokens {
  /** The access token of a request's session (the guard has refreshed it already), or nothing when the session is over. */
  accessTokenOf(secret: string | undefined): Promise<string | null>
}

/** The session ended between the guard and the call that needs its token. */
export class SessionEnded extends Error {
  constructor() {
    super('The session ended')
    this.name = 'SessionEnded'
  }
}
