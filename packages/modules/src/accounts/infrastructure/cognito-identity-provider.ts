import {
  GetTokensFromRefreshTokenCommand,
  InitiateAuthCommand,
  type InitiateAuthCommandOutput,
  RespondToAuthChallengeCommand,
  RevokeTokenCommand
} from '@aws-sdk/client-cognito-identity-provider'
import { z } from 'zod'
import {
  type Identification,
  IDENTITY_REFUSAL,
  type IdentityProvider,
  IdentityRefused,
  type IdentityTokens,
  type SecondFactorChallenge,
  SecondFactorNeeded
} from '../application/identity-provider.js'
import { CognitoCalls, RATE_LIMITS, type Refusals } from './cognito-calls.js'
import type { CognitoSettings } from './cognito-settings.js'
import type { CognitoTokenVerifier } from './cognito-token-verifier.js'

/** The refusals of Cognito by the name of its exception; any other failure is an answer that never came. */
const REFUSAL_OF: Refusals = new Map([
  ['NotAuthorizedException', IDENTITY_REFUSAL.Credentials],
  ['UserNotFoundException', IDENTITY_REFUSAL.Credentials],
  ['PasswordResetRequiredException', IDENTITY_REFUSAL.Credentials],
  ['UserNotConfirmedException', IDENTITY_REFUSAL.EmailNotConfirmed],
  ...RATE_LIMITS
])

/** The challenge of a person with an authenticator app. */
const SECOND_FACTOR = 'SOFTWARE_TOKEN_MFA'

// A wait that is over, and one that ended after too many wrong codes, are both refused as not authorized
const SECOND_FACTOR_REFUSALS: Refusals = new Map([
  ['CodeMismatchException', IDENTITY_REFUSAL.CodeRefused],
  ['ExpiredCodeException', IDENTITY_REFUSAL.CodeRefused],
  ['NotAuthorizedException', IDENTITY_REFUSAL.SignInExpired],
  ...RATE_LIMITS
])

const signInResult = z.object({ AccessToken: z.string(), IdToken: z.string(), RefreshToken: z.string() })
/** A pool that does not rotate its refresh tokens gives no new one. */
const refreshResult = z.object({ AccessToken: z.string(), RefreshToken: z.string().optional() })

/** The pool names the person by its own id in the challenge, which its answer needs in place of the email. */
function challengeOf(
  { Session, ChallengeParameters }: InitiateAuthCommandOutput,
  email: string
): SecondFactorChallenge {
  const { USER_ID_FOR_SRP: username } = z
    .object({ USER_ID_FOR_SRP: z.string().default(email) })
    .parse(ChallengeParameters ?? {})
  return { username, session: z.string().parse(Session) }
}

/** Cognito behind the `IdentityProvider` port: the calls of the pool's own client, proved by its secret, so they need no key of AWS. */
export class CognitoIdentityProvider implements IdentityProvider {
  private readonly calls: CognitoCalls

  constructor(
    settings: CognitoSettings,
    private readonly verifier: CognitoTokenVerifier
  ) {
    this.calls = new CognitoCalls(settings)
  }

  async signIn(email: string, password: string): Promise<Identification> {
    const answer = await this.initiate(email, password)
    if (answer.ChallengeName === SECOND_FACTOR) throw new SecondFactorNeeded(challengeOf(answer, email))
    return this.identificationOf(answer.AuthenticationResult)
  }

  async answerSecondFactor({ username, session }: SecondFactorChallenge, code: string): Promise<Identification> {
    const answer = await this.calls.ask(
      () =>
        this.calls.client.send(
          new RespondToAuthChallengeCommand({
            ClientId: this.calls.clientId,
            ChallengeName: SECOND_FACTOR,
            Session: session,
            ChallengeResponses: {
              USERNAME: username,
              SOFTWARE_TOKEN_MFA_CODE: code,
              SECRET_HASH: this.calls.secretHashOf(username)
            }
          })
        ),
      SECOND_FACTOR_REFUSALS
    )
    return this.identificationOf(answer.AuthenticationResult)
  }

  async checkPassword(email: string, password: string): Promise<boolean> {
    try {
      const answer = await this.initiate(email, password)
      // A sign-in that asks for its second factor has taken the password already; one that went through is ended at once
      const refreshToken = answer.AuthenticationResult?.RefreshToken
      if (refreshToken !== undefined) await this.revoke(refreshToken)
      return true
    } catch (error) {
      if (error instanceof IdentityRefused && error.reason === IDENTITY_REFUSAL.Credentials) return false
      throw error
    }
  }

  refresh(refreshToken: string): Promise<IdentityTokens> {
    return this.calls.ask(async () => {
      const answer = await this.calls.client.send(
        new GetTokensFromRefreshTokenCommand({ ...this.calls.clientProof(), RefreshToken: refreshToken })
      )
      const next = refreshResult.parse(answer.AuthenticationResult)
      return { accessToken: next.AccessToken, refreshToken: next.RefreshToken ?? refreshToken }
    }, REFUSAL_OF)
  }

  revoke(refreshToken: string): Promise<void> {
    return this.calls.ask(async () => {
      await this.calls.client.send(new RevokeTokenCommand({ ...this.calls.clientProof(), Token: refreshToken }))
    }, REFUSAL_OF)
  }

  /** The tokens of a sign-in that went through, and the person they name. */
  private identificationOf(result: InitiateAuthCommandOutput['AuthenticationResult']): Promise<Identification> {
    return this.calls.ask(async () => {
      const { AccessToken, IdToken, RefreshToken } = signInResult.parse(result)
      return {
        tokens: { accessToken: AccessToken, refreshToken: RefreshToken },
        person: await this.verifier.personOf(IdToken)
      }
    }, REFUSAL_OF)
  }

  /** The pool's answer to an email and its password: the tokens, or the challenge of a second factor. */
  private initiate(email: string, password: string): Promise<InitiateAuthCommandOutput> {
    return this.calls.ask(
      () =>
        this.calls.client.send(
          new InitiateAuthCommand({
            AuthFlow: 'USER_PASSWORD_AUTH',
            ClientId: this.calls.clientId,
            AuthParameters: { USERNAME: email, PASSWORD: password, SECRET_HASH: this.calls.secretHashOf(email) }
          })
        ),
      REFUSAL_OF
    )
  }
}
