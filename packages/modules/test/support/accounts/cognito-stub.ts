import { createHmac, createSign, generateKeyPairSync, randomBytes, randomUUID, type KeyObject } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

// A stub of a Cognito user pool (record 0005): the calls of the pool's client as the API makes them, checked by the client's secret as
// Cognito checks them, and RS256 tokens under published keys. It imports nothing of the project and uses only what Node.js strips from
// TypeScript, so that a process can run it as it is.

const REGION = 'eu-central-1'

export interface StubPerson {
  readonly sub: string
  email: string
  password: string
  confirmed: boolean
  locale?: string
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
    const added = { sub: randomUUID(), password: 'a-good-password', confirmed: true, ...person }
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
    if (input['ClientId'] !== this.clientId) return refuse('ResourceNotFoundException')
    switch (name) {
      case 'InitiateAuth':
        return this.signIn(input['AuthParameters'] as Input)
      case 'GetTokensFromRefreshToken':
        return this.refresh(input)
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
