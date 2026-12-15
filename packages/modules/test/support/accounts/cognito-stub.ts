import {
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
}

interface Refusal {
  readonly refused: string
}

type Input = Readonly<Record<string, unknown>>
type Answer = Record<string, unknown> | Refusal

const refuse = (refused: string): Refusal => ({ refused })
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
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
  /** Whether the pool publishes its keys: `false` is an outage. */
  publishesKeys = true
  /** Whether `GetUser` leaves the email out of its answer, which a pool does not do. */
  hidesEmail = false
  /** Whether a refresh gives a new refresh token and ends the one before it, as a pool with the rotation on does. */
  rotates = false
  private readonly refreshTokens = new Map<string, StubPerson>()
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
        if (request.method === 'GET') {
          const published = this.publishesKeys && request.url === `/${this.userPoolId}/.well-known/jwks.json`
          answer(published ? 200 : 404, published ? this.jwks() : {})
          return
        }
        const name = text(request.headers['x-amz-target']).split('.').slice(1).join('')
        this.calls.push(name)
        const result = this.answer(name, JSON.parse(Buffer.concat(chunks).toString('utf8')) as Input)
        if ('refused' in result) answer(400, { __type: result.refused, message: 'Refused by the stub' })
        else answer(200, result)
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
    const added = { sub: randomUUID(), password: 'a-good-password', confirmed: true, code: STUB_CODE, ...person }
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

  accessTokenOf(person: StubPerson): string {
    return this.sign({ sub: person.sub, token_use: 'access', client_id: this.clientId, username: person.sub })
  }

  private answer(name: string, input: Input): Answer {
    if (this.failing !== null) return refuse(this.failing)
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
    }
    if (input['ClientId'] !== this.clientId) return refuse('ResourceNotFoundException')
    switch (name) {
      case 'InitiateAuth':
        return this.signIn(input['AuthParameters'] as Input)
      case 'GetTokensFromRefreshToken':
        return this.refresh(input)
      case 'SignUp':
        return this.signUp(input)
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
        return {}
      default:
        return refuse('UnknownOperationException')
    }
  }

  private signIn(input: Input): Answer {
    const email = text(input['USERNAME'])
    const person = this.people.find((known) => known.email.toLowerCase() === email.toLowerCase())
    if (input['SECRET_HASH'] !== this.secretHashOf(email)) return refuse('NotAuthorizedException')
    if (person?.password !== input['PASSWORD'] || person === undefined) return refuse('NotAuthorizedException')
    if (!person.confirmed) return refuse('UserNotConfirmedException')
    return { AuthenticationResult: { ...this.tokensOf(person), RefreshToken: this.refreshTokenOf(person) } }
  }

  /** The person a call names, or the refusal that tells why there is none: the proof of the client is checked before anything else. */
  private personOf(input: Input): StubPerson | Refusal {
    const email = text(input['Username'])
    if (input['SecretHash'] !== this.secretHashOf(email)) return refuse('NotAuthorizedException')
    return this.find(email) ?? refuse('UserNotFoundException')
  }

  private find(email: string): StubPerson | undefined {
    return this.people.find((known) => known.email.toLowerCase() === email.toLowerCase())
  }

  private signUp(input: Input): Answer {
    const email = text(input['Username'])
    if (input['SecretHash'] !== this.secretHashOf(email)) return refuse('NotAuthorizedException')
    if (this.find(email) !== undefined) return refuse('UsernameExistsException')
    const password = text(input['Password'])
    if (password.length < MIN_PASSWORD_LENGTH) return refuse('InvalidPasswordException')
    const attributes = (input['UserAttributes'] as { Name: string; Value: string }[] | undefined) ?? []
    const locale = attributes.find(({ Name }) => Name === 'locale')?.Value
    this.add({ email, password, confirmed: false, ...(locale !== undefined && { locale }) })
    return { UserConfirmed: false, UserSub: this.find(email)?.sub }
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
    return {
      Username: person.sub,
      UserAttributes: [
        { Name: 'sub', Value: person.sub },
        ...(this.hidesEmail ? [] : [{ Name: 'email', Value: person.email }]),
        { Name: 'email_verified', Value: 'true' },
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

  /** Whether another person has this email, as an account of the pool has it by any case. */
  private taken(email: string, except: StubPerson): boolean {
    return this.people.some((known) => known !== except && known.email.toLowerCase() === email.toLowerCase())
  }

  private refreshTokenOf(person: StubPerson): string {
    const refreshToken = randomBytes(24).toString('base64url')
    this.refreshTokens.set(refreshToken, person)
    return refreshToken
  }

  private refresh(input: Input): Answer {
    const person = this.refreshTokens.get(text(input['RefreshToken']))
    if (input['ClientSecret'] !== this.clientSecret || person === undefined) return refuse('NotAuthorizedException')
    if (!this.rotates) return { AuthenticationResult: this.tokensOf(person) }
    this.refreshTokens.delete(text(input['RefreshToken']))
    return { AuthenticationResult: { ...this.tokensOf(person), RefreshToken: this.refreshTokenOf(person) } }
  }

  private tokensOf(person: StubPerson): Record<string, unknown> {
    const { sub, email, locale } = person
    return {
      AccessToken: this.accessTokenOf(person),
      IdToken: this.sign({
        sub,
        email,
        email_verified: true,
        ...(locale !== undefined && { locale }),
        token_use: 'id',
        aud: this.clientId,
        exp: Math.floor(Date.now() / 1000) + 900
      }),
      ExpiresIn: this.accessTokenSeconds,
      TokenType: 'Bearer'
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
