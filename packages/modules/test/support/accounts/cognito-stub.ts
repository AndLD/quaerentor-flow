import {
  createHash,
  createHmac,
  createSign,
  createVerify,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  type KeyObject
} from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

// A stub of a Cognito user pool (record 0005): the calls of the pool's client as the API makes them, checked by the client's secret as
// Cognito checks them, and RS256 tokens under published keys. It imports nothing of the project and uses only what Node.js strips from
// TypeScript, so that a process can run it as it is.

const REGION = 'eu-central-1'

/** The code the stub sends to everyone, for the confirmation of an email and for the reset of a password, unless a test sets another. */
export const STUB_CODE = '123456'

/** The code every authenticator app of the stub shows. */
export const STUB_AUTHENTICATOR_CODE = '246810'

/** The shortest password the stub takes, as the pool's policy. */
const MIN_PASSWORD_LENGTH = 10

export interface StubPerson {
  readonly sub: string
  email: string
  password: string
  confirmed: boolean
  locale?: string
  /** The code that the stub would have sent by email: the one that confirms the email or resets the password now, and a new email. */
  code: string
  /** A new email that waits for its code: the pool keeps the old one until it is confirmed. */
  pendingEmail?: string
  /** The id at Google of a person whom only Google signs in (the pool's `EXTERNAL_PROVIDER`, named `Google_<id>`); none for an account of the pool. */
  readonly googleId?: string
  /** What the pool keeps of Google's answer (`googleMapping`): written at every sign-in with Google, to a linked account too. */
  name?: string
  nickname?: string
  /** The ids at Google linked into this account: a sign-in with one of them is a sign-in as this person. */
  readonly linkedGoogleIds: string[]
  /** The authenticator app: its secret was given, its first code was right, and whether a sign-in asks for it. */
  authenticator: 'none' | 'given' | 'verified' | 'on'
}

/** The event of the pre-sign-up trigger, as the pool sends it (deploy/terraform/identity/pre-sign-up). */
export interface PreSignUpEvent {
  readonly triggerSource: 'PreSignUp_SignUp' | 'PreSignUp_ExternalProvider'
  readonly userPoolId: string
  readonly userName: string
  readonly request: {
    readonly userAttributes: Readonly<Record<string, string>>
    readonly clientMetadata?: Readonly<Record<string, string>>
  }
  /** What the trigger says of the new account: confirmed without a code, when it has another proof of the email. */
  readonly response: { autoConfirmUser?: boolean; autoVerifyEmail?: boolean }
}

/** A sign-in begun at the pool's own pages, waiting for the person to choose their Google account. */
interface HostedRequest {
  readonly clientId: string
  readonly redirectUri: string
  readonly state: string
  readonly codeChallenge: string
  readonly scope: string
}

/** A code the pool's pages gave, which the client exchanges once for the tokens. */
interface HostedCode {
  readonly person: StubPerson
  readonly request: HostedRequest
}

/** The id at Google of an email in the stub of Google: the same address is the same Google account. */
export const googleIdOf = (email: string): string =>
  BigInt(`0x${createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 15)}`).toString()

/** The attributes of a user that Google's claims are written to, by the attribute: the mapping of deploy/terraform/identity/google.tf. */
export const GOOGLE_MAPPING: Readonly<Partial<Record<'email' | 'name' | 'nickname', 'email' | 'email_verified'>>> = {
  name: 'email',
  nickname: 'email_verified'
}

interface Refusal {
  readonly refused: string
  readonly message?: string
}

type Input = Readonly<Record<string, unknown>>
type Answer = Record<string, unknown> | Refusal

const refuse = (refused: string, message?: string): Refusal => ({ refused, ...(message !== undefined && { message }) })
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const digestOf = (token: string): string => createHash('sha256').update(token).digest('hex')
const attributesOf = (values: Readonly<Record<string, string>>): { Name: string; Value: string }[] =>
  Object.entries(values).map(([Name, Value]) => ({ Name, Value }))
const encode = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url')

export class CognitoStub {
  readonly userPoolId = `${REGION}_StubPool1`
  readonly clientId = 'stub-client'
  readonly clientSecret = 'stub-client-secret'
  readonly people: StubPerson[] = []
  /** The names of the calls it took, in order. */
  readonly calls: string[] = []
  /** How long the access tokens it makes live; a negative number makes expired ones. */
  accessTokenSeconds = 900
  /** The exception that answers every call in place of the stub's own answer, until a test clears it. */
  failing: string | null = null
  /** The exceptions that answer single calls, by the call's name: a failure in the middle of a flow. */
  readonly refusing = new Map<string, string>()
  /** How long before its code a sign-in with Google was made, as when the pool's own cookie repeats an old one. */
  googleSignInAge = 0
  /** Whether the pool publishes its keys: `false` is an outage. */
  publishesKeys = true
  /** Whether `GetUser` leaves the email out of its answer, which a pool does not do. */
  hidesEmail = false
  /** Whether the challenge of a second factor gives the pool's own name of the person, as a pool does. */
  namesChallenges = true
  /** Whether a refresh gives a new refresh token and ends the one before it, as a pool with the rotation on does. */
  rotates = false
  /** The pool's pre-sign-up trigger, which a test gives (the function of deploy/terraform/identity/pre-sign-up); none runs without one. */
  preSignUp: ((event: PreSignUpEvent) => Promise<unknown>) | null = null
  /** The addresses the pool's client may send a sign-in back to; the pool refuses any other. */
  readonly callbackUrls: string[] = []
  private readonly hostedRequests = new Map<string, HostedRequest>()
  private readonly hostedCodes = new Map<string, HostedCode>()
  private readonly refreshTokens = new Map<string, StubPerson>()
  /** The refresh tokens that were revoked, by the digest their access tokens carry: those end with them. */
  private readonly revoked = new Set<string>()
  /** The sign-ins that wait for the code of the authenticator app. */
  private readonly challenges = new Map<string, StubPerson>()
  private readonly keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
  private readonly server: Server

  constructor() {
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const answer = (status: number, body: object): void => {
          response.writeHead(status, { 'content-type': 'application/x-amz-json-1.1' }).end(JSON.stringify(body))
        }
        const url = new URL(request.url ?? '/', 'http://stub')
        if (url.pathname.startsWith('/oauth2/') || url.pathname === '/stub-google') {
          void this.hosted(request.method ?? 'GET', url, Buffer.concat(chunks).toString('utf8'), request.headers).then(
            ({ status, headers, body }) => response.writeHead(status, headers).end(body),
            (error: unknown) => response.writeHead(500).end(String(error))
          )
          return
        }
        if (request.method === 'GET') {
          const published = this.publishesKeys && request.url === `/${this.userPoolId}/.well-known/jwks.json`
          answer(published ? 200 : 404, published ? this.jwks() : {})
          return
        }
        const name = text(request.headers['x-amz-target']).split('.').slice(1).join('')
        this.calls.push(name)
        void this.answer(name, JSON.parse(Buffer.concat(chunks).toString('utf8')) as Input).then((result) => {
          if ('refused' in result)
            answer(400, { __type: result.refused, message: result.message ?? 'Refused by the stub' })
          else answer(200, result)
        })
      })
    })
  }

  get url(): string {
    return `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`
  }

  start(port = 0): Promise<this> {
    return new Promise((resolve) => {
      this.server.listen(port, '127.0.0.1', () => {
        resolve(this)
      })
    })
  }

  stop(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => {
      this.server.close(() => {
        resolve()
      })
    })
  }

  /** A person who has an account, its email confirmed unless the test says otherwise. */
  add(person: Partial<StubPerson> & Pick<StubPerson, 'email'>): StubPerson {
    const added = {
      sub: randomUUID(),
      password: 'a-good-password',
      confirmed: true,
      code: STUB_CODE,
      linkedGoogleIds: [],
      authenticator: 'none' as const,
      ...(person.googleId !== undefined && { name: person.email, nickname: 'true' }),
      ...person
    }
    this.people.push(added)
    return added
  }

  /** A signed token of the pool, with claims of the test's own over the pool's, and another key in place of the pool's when given. */
  sign(claims: Readonly<Record<string, unknown>>, key: KeyObject = this.keys.privateKey): string {
    const now = Math.floor(Date.now() / 1000)
    const payload = {
      iss: `https://cognito-idp.${REGION}.amazonaws.com/${this.userPoolId}`,
      iat: now,
      exp: now + this.accessTokenSeconds,
      jti: randomUUID(),
      ...claims
    }
    const signed = `${encode({ alg: 'RS256', kid: 'stub-key', typ: 'JWT' })}.${encode(payload)}`
    return `${signed}.${createSign('RSA-SHA256').update(signed).sign(key).toString('base64url')}`
  }

  accessTokenOf(person: StubPerson, refreshToken?: string): string {
    return this.sign({
      sub: person.sub,
      token_use: 'access',
      client_id: this.clientId,
      username: this.usernameOf(person),
      ...(refreshToken !== undefined && { origin_jti: digestOf(refreshToken) })
    })
  }

  private async answer(name: string, input: Input): Promise<Answer> {
    if (this.failing !== null) return refuse(this.failing)
    const refusal = this.refusing.get(name)
    if (refusal !== undefined) return refuse(refusal)
    // The calls of the pool's administrator, which the triggers make with the keys of AWS: the stub takes them as they come
    switch (name) {
      case 'ListUsers':
        return this.listUsers(input)
      case 'AdminLinkProviderForUser':
        return this.link(input)
      case 'AdminDeleteUser':
        return this.deleteUser(input)
      case 'AdminSetUserMFAPreference':
        return this.resetAuthenticator(input)
    }
    // The calls of a signed-in person are proved by their access token, not by the client
    switch (name) {
      case 'UpdateUserAttributes':
        return this.updateAttributes(input)
      case 'VerifyUserAttribute':
        return this.verifyAttribute(input)
      case 'GetUser':
        return this.getUser(input)
      case 'ChangePassword':
        return this.changePassword(input)
      case 'AssociateSoftwareToken':
        return this.giveAuthenticator(input)
      case 'VerifySoftwareToken':
        return this.verifyAuthenticator(input)
      case 'SetUserMFAPreference':
        return this.preferAuthenticator(input)
      case 'DeleteUser':
        return this.deleteSelf(input)
    }
    if (input['ClientId'] !== this.clientId) return refuse('ResourceNotFoundException')
    switch (name) {
      case 'InitiateAuth':
        return this.signIn(input['AuthParameters'] as Input)
      case 'RespondToAuthChallenge':
        return this.answerChallenge(input)
      case 'GetTokensFromRefreshToken':
        return this.refresh(input)
      case 'SignUp':
        return await this.signUp(input)
      case 'ConfirmSignUp':
        return this.confirmSignUp(input)
      case 'ResendConfirmationCode':
        return this.resendCode(input, true)
      case 'ForgotPassword':
        return this.resendCode(input, false)
      case 'ConfirmForgotPassword':
        return this.confirmForgotPassword(input)
      case 'RevokeToken':
        if (input['ClientSecret'] !== this.clientSecret) return refuse('UnauthorizedException')
        this.refreshTokens.delete(text(input['Token']))
        this.revoked.add(digestOf(text(input['Token'])))
        return {}
      default:
        return refuse('UnknownOperationException')
    }
  }

  private signIn(input: Input): Answer {
    const email = text(input['USERNAME'])
    const person = this.find(email)
    if (input['SECRET_HASH'] !== this.secretHashOf(email)) return refuse('NotAuthorizedException')
    if (person?.password !== input['PASSWORD'] || person === undefined) return refuse('NotAuthorizedException')
    if (!person.confirmed) return refuse('UserNotConfirmedException')
    if (person.authenticator !== 'on') return this.signedIn(person)
    const session = randomBytes(24).toString('base64url')
    this.challenges.set(session, person)
    return {
      ChallengeName: 'SOFTWARE_TOKEN_MFA',
      Session: session,
      ChallengeParameters: this.namesChallenges ? { USER_ID_FOR_SRP: person.sub } : {}
    }
  }

  private signedIn(person: StubPerson): Answer {
    const refreshToken = this.refreshTokenOf(person)
    return { AuthenticationResult: { ...this.tokensOf(person, refreshToken), RefreshToken: refreshToken } }
  }

  /** The code of the authenticator app; the pool takes the user's own name here, not their email, in the proof of the client too. */
  private answerChallenge(input: Input): Answer {
    const responses = (input['ChallengeResponses'] as Input | undefined) ?? {}
    const person = this.challenges.get(text(input['Session']))
    const username = text(responses['USERNAME'])
    if (
      input['ChallengeName'] !== 'SOFTWARE_TOKEN_MFA' ||
      person?.sub !== username ||
      responses['SECRET_HASH'] !== this.secretHashOf(username)
    ) {
      return refuse('NotAuthorizedException', 'Invalid session for the user.')
    }
    if (responses['SOFTWARE_TOKEN_MFA_CODE'] !== STUB_AUTHENTICATOR_CODE) return refuse('CodeMismatchException')
    this.challenges.delete(text(input['Session']))
    return this.signedIn(person)
  }

  private giveAuthenticator(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    // The pool keeps the app before until the first code of the new one
    if (person.authenticator === 'none') person.authenticator = 'given'
    return { SecretCode: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' }
  }

  private verifyAuthenticator(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    if (person.authenticator === 'none') return refuse('SoftwareTokenMFANotFoundException')
    if (input['UserCode'] !== STUB_AUTHENTICATOR_CODE) return refuse('EnableSoftwareTokenMFAException')
    if (person.authenticator === 'given') person.authenticator = 'verified'
    return { Status: 'SUCCESS' }
  }

  private preferAuthenticator(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    const { Enabled } = (input['SoftwareTokenMfaSettings'] as { Enabled?: boolean } | undefined) ?? {}
    if (Enabled === true && (person.authenticator === 'none' || person.authenticator === 'given')) {
      return refuse('InvalidParameterException', 'User has not verified software token mfa')
    }
    if (person.authenticator === 'on' || Enabled === true) person.authenticator = Enabled === true ? 'on' : 'verified'
    return {}
  }

  /** The pool's administrator turns off the authenticator app's sign-in of a person, by their user name or their subject. */
  private resetAuthenticator(input: Input): Answer {
    const person = this.people.find(
      (known) => this.usernameOf(known) === input['Username'] || known.sub === input['Username']
    )
    if (person === undefined) return refuse('UserNotFoundException')
    if (person.authenticator === 'on') person.authenticator = 'verified'
    return {}
  }

  /** A person deletes their own user of the pool. */
  private deleteSelf(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    this.people.splice(this.people.indexOf(person), 1)
    return {}
  }

  /** The person a call names, or the refusal that tells why there is none: the proof of the client is checked before anything else. */
  private personOf(input: Input): StubPerson | Refusal {
    const email = text(input['Username'])
    if (input['SecretHash'] !== this.secretHashOf(email)) return refuse('NotAuthorizedException')
    return this.find(email) ?? refuse('UserNotFoundException')
  }

  /** The account of the pool that an email names; a person whom only Google signs in is named `Google_<id>`, not by their email. */
  private find(email: string): StubPerson | undefined {
    return this.people.find(
      (known) => known.googleId === undefined && known.email.toLowerCase() === email.toLowerCase()
    )
  }

  private async signUp(input: Input): Promise<Answer> {
    const email = text(input['Username'])
    if (input['SecretHash'] !== this.secretHashOf(email)) return refuse('NotAuthorizedException')
    if (this.find(email) !== undefined) return refuse('UsernameExistsException')
    const password = text(input['Password'])
    if (password.length < MIN_PASSWORD_LENGTH) return refuse('InvalidPasswordException')
    const { refused, response } = await this.trigger({
      triggerSource: 'PreSignUp_SignUp',
      userName: email,
      userAttributes: { email },
      ...(input['ClientMetadata'] !== undefined && {
        clientMetadata: input['ClientMetadata'] as Record<string, string>
      })
    })
    if (refused !== null) return refuse('UserLambdaValidationException', `PreSignUp failed with error ${refused}.`)
    const attributes = (input['UserAttributes'] as { Name: string; Value: string }[] | undefined) ?? []
    const locale = attributes.find(({ Name }) => Name === 'locale')?.Value
    const confirmed = response.autoConfirmUser === true && response.autoVerifyEmail === true
    this.add({ email, password, confirmed, ...(locale !== undefined && { locale }) })
    return { UserConfirmed: confirmed, UserSub: this.find(email)?.sub }
  }

  private confirmSignUp(input: Input): Answer {
    const person = this.personOf(input)
    if ('refused' in person) return person
    // Cognito answers so to the code of an email that is confirmed already
    if (person.confirmed) return refuse('NotAuthorizedException')
    if (input['ConfirmationCode'] !== person.code) return refuse('CodeMismatchException')
    person.confirmed = true
    return {}
  }

  /** A new code of the confirmation for an account that waits for it, or the code of a reset for one that has its email confirmed. */
  private resendCode(input: Input, forConfirmation: boolean): Answer {
    const person = this.personOf(input)
    if ('refused' in person) return person
    if (person.confirmed === forConfirmation) return refuse('InvalidParameterException')
    return { CodeDeliveryDetails: { DeliveryMedium: 'EMAIL' } }
  }

  private confirmForgotPassword(input: Input): Answer {
    const person = this.personOf(input)
    if ('refused' in person) return person
    // The pool sends no code of a reset to an account without a confirmed email (its ForgotPassword only pretends to), so that the code of
    // the sign-up resets nothing: whoever signs up second never changes the password of an account that waits for its code (I-183)
    if (!person.confirmed) return refuse('ExpiredCodeException')
    if (input['ConfirmationCode'] !== person.code) return refuse('CodeMismatchException')
    const password = text(input['Password'])
    if (password.length < MIN_PASSWORD_LENGTH) return refuse('InvalidPasswordException')
    person.password = password
    return {}
  }

  /** The person an access token of this stub names: its signature, use and expiry are checked as the pool checks them. */
  private holderOf(input: Input): StubPerson | Refusal {
    const [header = '', payload = '', signature = ''] = text(input['AccessToken']).split('.')
    const signed = createVerify('RSA-SHA256')
      .update(`${header}.${payload}`)
      .verify(this.keys.publicKey, signature, 'base64url')
    if (!signed) return refuse('NotAuthorizedException')
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Input
    const live = typeof claims['exp'] === 'number' && claims['exp'] > Math.floor(Date.now() / 1000)
    const person = this.people.find((known) => known.sub === claims['sub'])
    if (this.revoked.has(text(claims['origin_jti']))) return refuse('NotAuthorizedException')
    return live && claims['token_use'] === 'access' && person !== undefined ? person : refuse('NotAuthorizedException')
  }

  private updateAttributes(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    const attributes = (input['UserAttributes'] as { Name: string; Value: string }[] | undefined) ?? []
    const email = attributes.find(({ Name }) => Name === 'email')?.Value
    if (email !== undefined && this.taken(email, person)) return refuse('AliasExistsException')
    for (const { Name, Value } of attributes) {
      if (Name === 'locale') person.locale = Value
    }
    // The old email stays in use until the code of the new one is given
    if (email !== undefined) person.pendingEmail = email
    return email === undefined ? {} : { CodeDeliveryDetailsList: [{ DeliveryMedium: 'EMAIL', AttributeName: 'email' }] }
  }

  private verifyAttribute(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    if (person.pendingEmail === undefined || input['Code'] !== person.code) return refuse('CodeMismatchException')
    if (this.taken(person.pendingEmail, person)) return refuse('AliasExistsException')
    person.email = person.pendingEmail
    delete person.pendingEmail
    return {}
  }

  private getUser(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    const googleIds = this.googleIdsOf(person)
    return {
      Username: this.usernameOf(person),
      ...(person.authenticator === 'on' && { UserMFASettingList: ['SOFTWARE_TOKEN_MFA'] }),
      UserAttributes: [
        ...attributesOf(this.identityOf(person)).filter(({ Name }) => !(this.hidesEmail && Name === 'email')),
        ...(googleIds.length === 0
          ? []
          : [
              {
                Name: 'identities',
                Value: JSON.stringify(googleIds.map((userId) => ({ userId, providerName: 'Google' })))
              }
            ]),
        ...(person.locale === undefined ? [] : [{ Name: 'locale', Value: person.locale }])
      ]
    }
  }

  private changePassword(input: Input): Answer {
    const person = this.holderOf(input)
    if ('refused' in person) return person
    if (input['PreviousPassword'] !== person.password) return refuse('NotAuthorizedException')
    const password = text(input['ProposedPassword'])
    if (password.length < MIN_PASSWORD_LENGTH) return refuse('InvalidPasswordException')
    person.password = password
    return {}
  }

  /** Whether another account of the pool has this email, by any case; a person whom only Google signs in has none in the pool. */
  private taken(email: string, except: StubPerson): boolean {
    const holder = this.find(email)
    return holder !== undefined && holder !== except
  }

  /** The attributes of a user that say who they are: an account has an email of its own, and Google's is apart from it. */
  private identityOf({ sub, email, confirmed, googleId, name, nickname }: StubPerson): Record<string, string> {
    return {
      sub,
      ...(googleId === undefined && { email, email_verified: String(confirmed) }),
      ...(name !== undefined && { name }),
      ...(nickname !== undefined && { nickname })
    }
  }

  private refreshTokenOf(person: StubPerson): string {
    const refreshToken = randomBytes(24).toString('base64url')
    this.refreshTokens.set(refreshToken, person)
    return refreshToken
  }

  private refresh(input: Input): Answer {
    const person = this.refreshTokens.get(text(input['RefreshToken']))
    if (input['ClientSecret'] !== this.clientSecret || person === undefined) return refuse('NotAuthorizedException')
    if (!this.rotates) return { AuthenticationResult: this.tokensOf(person, text(input['RefreshToken'])) }
    this.refreshTokens.delete(text(input['RefreshToken']))
    return this.signedIn(person)
  }

  private googleIdsOf({ googleId, linkedGoogleIds }: StubPerson): string[] {
    return googleId === undefined ? linkedGoogleIds : [googleId]
  }

  private tokensOf(person: StubPerson, refreshToken: string, age = 0): Record<string, unknown> {
    const { locale } = person
    const { email_verified: verified, ...identity } = this.identityOf(person)
    return {
      AccessToken: this.accessTokenOf(person, refreshToken),
      IdToken: this.sign({
        ...identity,
        ...(verified !== undefined && { email_verified: verified === 'true' }),
        'cognito:username': this.usernameOf(person),
        ...(locale !== undefined && { locale }),
        token_use: 'id',
        auth_time: Math.floor(Date.now() / 1000) - age,
        aud: this.clientId,
        exp: Math.floor(Date.now() / 1000) + 900
      }),
      ExpiresIn: this.accessTokenSeconds,
      TokenType: 'Bearer'
    }
  }

  /** Runs the pre-sign-up trigger, if the test gave one: the message it refused with, or nothing, and what it says of the account. */
  private async trigger({
    triggerSource,
    userName,
    ...request
  }: Pick<PreSignUpEvent, 'triggerSource' | 'userName'> & PreSignUpEvent['request']): Promise<{
    refused: string | null
    response: PreSignUpEvent['response']
  }> {
    const response: PreSignUpEvent['response'] = {}
    try {
      await this.preSignUp?.({ triggerSource, userPoolId: this.userPoolId, userName, request, response })
      return { refused: null, response }
    } catch (error) {
      return { refused: error instanceof Error ? error.message : String(error), response }
    }
  }

  private usernameOf(person: StubPerson): string {
    return person.googleId === undefined ? person.sub : `Google_${person.googleId}`
  }

  private statusOf(person: StubPerson): string {
    if (person.googleId !== undefined) return 'EXTERNAL_PROVIDER'
    return person.confirmed ? 'CONFIRMED' : 'UNCONFIRMED'
  }

  /** The users with the attribute of the filter, as `email = "<address>"` asks; only an email is found by any case. */
  private listUsers(input: Input): Answer {
    const filter = /^(email|name) = "(.*)"$/.exec(text(input['Filter']))
    if (input['UserPoolId'] !== this.userPoolId || filter === null) return refuse('InvalidParameterException')
    const attribute = filter[1] ?? ''
    const folded = (value: string | undefined): string | undefined =>
      attribute === 'email' ? value?.toLowerCase() : value
    const asked = folded((filter[2] ?? '').replaceAll('\\"', '"').replaceAll('\\\\', '\\'))
    return {
      Users: this.people
        .filter((person) => folded(this.identityOf(person)[attribute]) === asked)
        .map((person) => ({
          Username: this.usernameOf(person),
          UserStatus: this.statusOf(person),
          Attributes: attributesOf(this.identityOf(person))
        }))
    }
  }

  /** Links an id at Google into an account; the pool refuses an id that is a user of its own already. */
  private link(input: Input): Answer {
    const destination = input['DestinationUser'] as Input | undefined
    const source = input['SourceUser'] as Input | undefined
    const person = this.people.find((known) => this.usernameOf(known) === destination?.['ProviderAttributeValue'])
    const googleId = text(source?.['ProviderAttributeValue'])
    if (
      person === undefined ||
      source?.['ProviderName'] !== 'Google' ||
      source['ProviderAttributeName'] !== 'Cognito_Subject'
    ) {
      return refuse('InvalidParameterException')
    }
    if (this.people.some((known) => known.googleId === googleId)) return refuse('InvalidParameterException')
    person.linkedGoogleIds.push(googleId)
    return {}
  }

  private deleteUser(input: Input): Answer {
    const index = this.people.findIndex((known) => this.usernameOf(known) === input['Username'])
    if (index < 0) return refuse('UserNotFoundException')
    this.people.splice(index, 1)
    return {}
  }

  /** The pool's own pages (`/oauth2/...`) and the stub of Google's page of accounts (`/stub-google`). */
  private async hosted(
    method: string,
    url: URL,
    body: string,
    headers: Readonly<Record<string, string | string[] | undefined>>
  ): Promise<{ status: number; headers: Record<string, string>; body: string }> {
    const json = (
      status: number,
      value: object
    ): { status: number; headers: Record<string, string>; body: string } => ({
      status,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(value)
    })
    if (method === 'GET' && url.pathname === '/oauth2/authorize') return this.authorize(url.searchParams)
    if (method === 'POST' && url.pathname === '/stub-google') return this.chooseGoogleAccount(new URLSearchParams(body))
    if (method === 'POST' && url.pathname === '/oauth2/token') {
      const answer = this.token(new URLSearchParams(body), text(headers['authorization']))
      return 'error' in answer ? json(400, answer) : json(200, answer)
    }
    return json(404, { error: 'not_found' })
  }

  /** Takes the request of a sign-in with Google and shows the stub of Google's page, where the person writes the email of their account. */
  private authorize(query: URLSearchParams): { status: number; headers: Record<string, string>; body: string } {
    const request = {
      clientId: query.get('client_id') ?? '',
      redirectUri: query.get('redirect_uri') ?? '',
      state: query.get('state') ?? '',
      codeChallenge: query.get('code_challenge') ?? '',
      scope: query.get('scope') ?? ''
    }
    const valid =
      request.clientId === this.clientId &&
      this.callbackUrls.includes(request.redirectUri) &&
      query.get('response_type') === 'code' &&
      query.get('identity_provider') === 'Google' &&
      query.get('code_challenge_method') === 'S256'
    if (!valid) return { status: 400, headers: { 'content-type': 'text/plain' }, body: 'redirect_mismatch' }
    const id = randomBytes(12).toString('base64url')
    this.hostedRequests.set(id, request)
    const page = `<!doctype html><title>Google (stub)</title><form method="post" action="/stub-google">
<input type="hidden" name="request" value="${id}"><label>Email <input name="email" type="email"></label>
<label><input name="verified" type="checkbox" checked> Verified</label><button type="submit">Continue</button></form>`
    return { status: 200, headers: { 'content-type': 'text/html' }, body: page }
  }

  /** The person chose a Google account: the pool signs them in as its user, making it first by the trigger, as Cognito does. */
  private async chooseGoogleAccount(
    form: URLSearchParams
  ): Promise<{ status: number; headers: Record<string, string>; body: string }> {
    const request = this.hostedRequests.get(form.get('request') ?? '')
    if (request === undefined) return { status: 400, headers: {}, body: 'no such request' }
    this.hostedRequests.delete(form.get('request') ?? '')
    const email = form.get('email') ?? ''
    const googleId = googleIdOf(email)
    const claims = { email, email_verified: String(form.get('verified') === 'on') }
    const mapped = Object.fromEntries(Object.entries(GOOGLE_MAPPING).map(([name, claim]) => [name, claims[claim]]))
    const back = (
      parameters: Record<string, string>
    ): { status: number; headers: Record<string, string>; body: string } => {
      const location = new URL(request.redirectUri)
      location.search = new URLSearchParams({ ...parameters, state: request.state }).toString()
      return { status: 302, headers: { location: location.toString() }, body: '' }
    }
    let person = this.people.find((known) => known.googleId === googleId || known.linkedGoogleIds.includes(googleId))
    if (person === undefined) {
      const userName = `Google_${googleId}`
      const { refused } = await this.trigger({
        triggerSource: 'PreSignUp_ExternalProvider',
        userName,
        userAttributes: mapped
      })
      if (refused !== null)
        return back({ error: 'invalid_request', error_description: `PreSignUp failed with error ${refused}. ` })
      // Cognito ends the sign-in that its trigger has just linked so; the same sign-in again goes through
      if (this.people.some((known) => known.linkedGoogleIds.includes(googleId))) {
        return back({ error: 'invalid_request', error_description: `Already found an entry for username ${userName}` })
      }
      person = this.add({ email, password: '', googleId })
    }
    // Cognito writes the mapped attributes at every sign-in, to the account that Google is linked into too
    Object.assign(person, mapped)
    const code = randomBytes(16).toString('base64url')
    this.hostedCodes.set(code, { person, request })
    return back({ code })
  }

  /** The token endpoint: a code, once, for the client that proves itself and the verifier whose digest the request carried. */
  private token(form: URLSearchParams, authorization: string): Record<string, unknown> {
    const proof = `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')}`
    if (authorization !== proof) return { error: 'invalid_client' }
    const found = this.hostedCodes.get(form.get('code') ?? '')
    this.hostedCodes.delete(form.get('code') ?? '')
    const challenge = createHash('sha256')
      .update(form.get('code_verifier') ?? '')
      .digest('base64url')
    if (
      found === undefined ||
      form.get('grant_type') !== 'authorization_code' ||
      form.get('redirect_uri') !== found.request.redirectUri ||
      challenge !== found.request.codeChallenge
    ) {
      return { error: 'invalid_grant' }
    }
    const refreshToken = this.refreshTokenOf(found.person)
    const tokens = this.tokensOf(found.person, refreshToken, this.googleSignInAge)
    return {
      access_token: tokens['AccessToken'],
      id_token: tokens['IdToken'],
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: this.accessTokenSeconds
    }
  }

  private secretHashOf(username: string): string {
    return createHmac('sha256', this.clientSecret)
      .update(username + this.clientId)
      .digest('base64')
  }

  private jwks(): object {
    const { n, e } = this.keys.publicKey.export({ format: 'jwk' })
    return { keys: [{ kid: 'stub-key', kty: 'RSA', alg: 'RS256', use: 'sig', n, e }] }
  }
}
