import type { SignInDevices } from '../../src/accounts/application/sign-in-devices.js'
import { Reflector } from '@nestjs/core'
import 'reflect-metadata'
import type { ExecutionContext } from '@nestjs/common'
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js'
import { SecretRefused } from '@quaerentor/kernel'
import { createIdentity, CurrentUser, identityEnvironment, SignedIn } from '../../src/accounts/index.js'
import type { TokenVerdict } from '../../src/accounts/application/access-token-verifier.js'
import {
  type Identification,
  IDENTITY_REFUSAL,
  type IdentifiedPerson,
  type IdentityProvider,
  IdentityRefused,
  type IdentityTokens,
  IdentityUnavailable,
  type SecondFactorChallenge,
  SecondFactorNeeded
} from '../../src/accounts/application/identity-provider.js'
import type { SessionRepository, StoredSession } from '../../src/accounts/application/session-repository.js'
import { type SessionCipher, Sessions, SIGN_IN_WITH, SignInPending } from '../../src/accounts/application/sessions.js'
import { USER_DEFAULTS, type User } from '../../src/accounts/domain/user.js'
import { AccountSettings } from '../../src/accounts/application/account-settings.js'
import { AccountController } from '../../src/accounts/interfaces/account.controller.js'
import type { FailedSignIns } from '../../src/accounts/application/failed-sign-ins.js'
import { SessionController } from '../../src/accounts/interfaces/session.controller.js'
import { sessionSecretOf } from '../../src/accounts/interfaces/session-cookie.js'
import { SymmetricSecretCipher } from '../../src/secrets/index.js'
import { FakeOwnIdentity } from '../support/accounts/fake-own-identity.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'
import { MemoryUsers } from '../support/accounts/memory-users.js'
import { NO_IDENTITY } from '../support/accounts/no-identity.js'

const DAY = 24 * 60 * 60 * 1000
const start = new Date('2026-12-12T10:00:00Z')
const person: IdentifiedPerson = {
  subject: 'ann-at-the-provider',
  email: 'ann@example.com',
  language: null,
  emailConfirmed: true,
  googleOnly: false
}
const ann: User = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: person.email,
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  eraseAt: null,
  access: 'active' as const,
  createdAt: start
}

/** A provider that takes every password, and fails as the test says. */
class FakeProvider implements IdentityProvider {
  readonly refreshed: string[] = []
  readonly revoked: string[] = []
  /** What the next call fails with. */
  failure: Error | null = null

  signIn(): Promise<Identification> {
    return this.answer({ tokens: { accessToken: 'access-1', refreshToken: 'refresh-1' }, person })
  }

  /** The challenge and the code it was answered with. */
  readonly answered: string[] = []

  answerSecondFactor({ username, session }: SecondFactorChallenge, code: string): Promise<Identification> {
    this.answered.push(`${username} ${session} ${code}`)
    return this.answer({ tokens: { accessToken: 'access-1', refreshToken: 'refresh-1' }, person })
  }

  refresh(refreshToken: string): Promise<IdentityTokens> {
    this.refreshed.push(refreshToken)
    return this.answer({ accessToken: 'access-2', refreshToken: 'refresh-2' })
  }

  revoke(refreshToken: string): Promise<void> {
    this.revoked.push(refreshToken)
    return this.answer(undefined)
  }

  checkPassword(): Promise<boolean> {
    return this.answer(true)
  }

  private answer<Value>(value: Value): Promise<Value> {
    const failure = this.failure
    this.failure = null
    return failure === null ? Promise.resolve(value) : Promise.reject(failure)
  }
}

/** The sessions of one user over memory, with a provider that takes every password and a verifier the test scripts. */
function signInOf(cipher: SessionCipher = new SymmetricSecretCipher('k'.repeat(43))): {
  sessions: Sessions
  users: MemoryUsers
  rows: Map<string, StoredSession>
  provider: FakeProvider
  verdicts: TokenVerdict[]
  pass: (ms: number) => void
} {
  let now = start
  const rows = new Map<string, StoredSession>()
  const repository: SessionRepository = {
    open: (session) => Promise.resolve(void rows.set(session.id, session)),
    find: (digest) => {
      const session = [...rows.values()].find((row) => row.secretDigest === digest)
      return Promise.resolve(session === undefined ? null : { session, user: ann, subject: person.subject })
    },
    touch: (id, change) => {
      const row = rows.get(id)
      if (row !== undefined) rows.set(id, { ...row, ...change })
      return Promise.resolve()
    },
    end: (id) => Promise.resolve(void rows.delete(id)),
    listOf: (_userId, at) =>
      Promise.resolve(
        [...rows.values()].filter(({ expiresAt }) => expiresAt > at).sort((a, b) => +b.lastUsedAt - +a.lastUsedAt)
      ),
    endOf: (_userId, ids) => {
      const ended = [...rows.values()].filter(({ id }) => ids === undefined || ids.includes(id))
      for (const { id } of ended) rows.delete(id)
      return Promise.resolve(ended)
    },
    endOfEmail: (email) =>
      repository.endOf(email === ann.email ? ann.id : 'nobody', email === ann.email ? undefined : [])
  }
  const provider = new FakeProvider()
  // The next verdicts in order; the last one stays
  const verdicts: TokenVerdict[] = [{ state: 'valid', subject: person.subject }]
  const verify = (): Promise<TokenVerdict> =>
    Promise.resolve((verdicts.length > 1 ? verdicts.shift() : verdicts[0]) ?? { state: 'refused' })
  const identity = { provider, verifier: { verify }, cipher }
  const users = new MemoryUsers(ann)
  users.ensure = () => Promise.resolve(users.rows.get(ann.id) as User)
  return {
    sessions: new Sessions(identity, users, repository, { now: () => now }),
    users,
    rows,
    provider,
    verdicts,
    pass: (ms) => {
      now = new Date(now.getTime() + ms)
    }
  }
}

/** The settings of a user who changes nothing, for a controller that is asked for the account only. */
const sessionSettings = (sessions: Sessions): AccountSettings =>
  new AccountSettings(
    new MemoryUsers(ann),
    sessions,
    new FakeOwnIdentity(),
    new MemoryFiles(),
    { warn: () => undefined },
    { checkPassword: () => Promise.resolve(false) }
  )

const onlyRow = (rows: Map<string, StoredSession>): StoredSession => [...rows.values()][0] as StoredSession

describe('a session', () => {
  it('is kept with the digest of its secret and the tokens encrypted, and lets its user through', async () => {
    const { sessions, rows } = signInOf()

    const opened = await sessions.signIn(person.email, 'password', 'Firefox on a Mac'.padEnd(400, '.'))

    expect(opened).toMatchObject({ user: ann, expiresAt: new Date(start.getTime() + 30 * DAY) })
    const row = onlyRow(rows)
    expect(row.device).toHaveLength(300)
    expect(JSON.stringify(row)).not.toMatch(/access-1|refresh-1/)
    expect(JSON.stringify(row)).not.toContain(opened.secret)
    expect(await sessions.userOf(opened.secret)).toEqual(ann)
    expect(await sessions.userOf('another secret')).toBeNull()
    expect(await sessions.userOf(undefined)).toBeNull()
  })

  it('gives its access token to a use case, and none when it is not there or does not open', async () => {
    const { sessions, rows } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)

    expect(await sessions.accessTokenOf(secret)).toBe('access-1')
    expect(await sessions.accessTokenOf('another secret')).toBeNull()
    expect(await sessions.accessTokenOf(undefined)).toBeNull()
    rows.set(onlyRow(rows).id, { ...onlyRow(rows), accessToken: 'v1.aes256gcm.other' })
    expect(await sessions.accessTokenOf(secret)).toBeNull()
  })

  it('keeps a new sign-in with Google for five minutes, and never an old one', async () => {
    const { sessions, pass } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)
    const MINUTE = 60 * 1000
    expect(await sessions.isConfirmed(secret)).toBe(false)

    expect(await sessions.confirm(secret, new Date(+start - 5 * MINUTE - 1))).toBe(false)
    expect(await sessions.isConfirmed(secret)).toBe(false)
    expect(await sessions.confirm('another secret', start)).toBe(false)
    expect(await sessions.confirm(secret, start)).toBe(true)
    expect(await sessions.isConfirmed(secret)).toBe(true)
    expect(await sessions.isConfirmed('another secret')).toBe(false)

    pass(5 * MINUTE)
    expect(await sessions.isConfirmed(secret)).toBe(true)
    pass(1)
    expect(await sessions.isConfirmed(secret)).toBe(false)
  })

  it('waits for the code of an authenticator app, with nothing of the wait readable in what the browser keeps', async () => {
    const { sessions, rows, provider, users } = signInOf()
    provider.failure = new SecondFactorNeeded({ username: 'ann-at-the-pool', session: 'the-wait' })

    const pending: unknown = await sessions.signIn(person.email, 'password', undefined).catch((error: unknown) => error)

    if (!(pending instanceof SignInPending)) throw new Error('The sign-in did not wait')
    expect(pending.sealed).not.toContain('the-wait')
    expect(rows.size).toBe(0)
    const opened = await sessions.completeSignIn(pending.sealed, '123456', 'Firefox')
    expect(opened).toMatchObject({ user: ann })
    expect(provider.answered).toEqual(['ann-at-the-pool the-wait 123456'])
    expect(onlyRow(rows).device).toBe('Firefox')
    // Only a sign-in that passed the code opens the admin area; one that never asked for it does not
    expect(await sessions.hasSecondFactor(opened.secret)).toBe(true)
    expect(await sessions.hasSecondFactor(undefined)).toBe(false)
    // A password sign-in that asked for the code shows an authenticator app; one that did not shows none
    expect(users.authenticators.get(ann.id)).toBe(true)
    provider.failure = null
    await sessions.signIn(person.email, 'password', undefined)
    expect(users.authenticators.get(ann.id)).toBe(false)
  })

  it('does not count a sign-in that never asked for the code as one that passed it', async () => {
    const { sessions } = signInOf()

    const { secret } = await sessions.signIn(person.email, 'password', undefined)

    expect(await sessions.hasSecondFactor(secret)).toBe(false)
  })

  it.each([undefined, '', 'made elsewhere'])('never goes on with a wait it did not seal (%s)', async (sealed) => {
    const { sessions, provider } = signInOf()

    await expect(sessions.completeSignIn(sealed, '123456', undefined)).rejects.toMatchObject({
      reason: 'sign_in_expired'
    })
    expect(provider.answered).toEqual([])
  })

  it('is refused to Google while the user has it turned off, its tokens ended, and not to the password', async () => {
    const { sessions, users, rows, provider } = signInOf()
    await users.change(ann.id, { googleOff: true })
    const identification = { tokens: { accessToken: 'a', refreshToken: 'of-google' }, person }

    await expect(sessions.open(identification, undefined, SIGN_IN_WITH.Google)).rejects.toMatchObject({
      reason: 'google_unlinked'
    })
    expect(provider.revoked).toEqual(['of-google'])
    provider.failure = new IdentityUnavailable('a timeout')
    await expect(sessions.open(identification, undefined, SIGN_IN_WITH.Google)).rejects.toMatchObject({
      reason: 'google_unlinked'
    })
    expect(rows.size).toBe(0)
    await expect(sessions.open(identification, undefined)).resolves.toBeDefined()
    await users.change(ann.id, { googleOff: false })
    await expect(sessions.open(identification, undefined, SIGN_IN_WITH.Google)).resolves.toBeDefined()
  })

  it('writes its last use at most every five minutes', async () => {
    const { sessions, rows, pass } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)

    pass(4 * 60 * 1000)
    await sessions.userOf(secret)
    expect(onlyRow(rows)).toMatchObject({ device: '', lastUsedAt: start })
    pass(60 * 1000)
    await sessions.userOf(secret)
    expect(onlyRow(rows).lastUsedAt).toEqual(new Date(start.getTime() + 5 * 60 * 1000))
  })

  it('gets new tokens when its access token has expired, and goes on with them', async () => {
    const { sessions, rows, provider, verdicts } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)
    const before = onlyRow(rows)
    verdicts.unshift({ state: 'expired' })

    expect(await sessions.userOf(secret)).toEqual(ann)

    expect(provider.refreshed).toEqual(['refresh-1'])
    expect(onlyRow(rows).accessToken).not.toBe(before.accessToken)
    verdicts.unshift({ state: 'expired' })
    await sessions.userOf(secret)
    expect(provider.refreshed).toEqual(['refresh-1', 'refresh-2'])
  })

  it.each<[string, TokenVerdict[]]>([
    ['its token is refused', [{ state: 'refused' }]],
    ["its token is another person's", [{ state: 'valid', subject: 'bob' }]],
    ["its new token is another person's", [{ state: 'expired' }, { state: 'valid', subject: 'bob' }]],
    ['its new token is not valid either', [{ state: 'expired' }]]
  ])('ends when %s', async (_why, next) => {
    const { sessions, rows, verdicts } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)
    verdicts.splice(0, verdicts.length, ...next)

    expect(await sessions.userOf(secret)).toBeNull()
    expect(rows.size).toBe(0)
  })

  it('ends after thirty days, and when the provider refuses its refresh token', async () => {
    const old = signInOf()
    const { secret } = await old.sessions.signIn(person.email, 'password', undefined)
    old.pass(30 * DAY)
    expect(await old.sessions.userOf(secret)).toBeNull()
    expect(old.rows.size).toBe(0)

    const revoked = signInOf()
    const opened = await revoked.sessions.signIn(person.email, 'password', undefined)
    revoked.verdicts.splice(0, 1, { state: 'expired' })
    revoked.provider.failure = new IdentityRefused(IDENTITY_REFUSAL.Credentials)
    expect(await revoked.sessions.userOf(opened.secret)).toBeNull()
    expect(revoked.rows.size).toBe(0)
  })

  it.each([new IdentityUnavailable('a timeout'), new IdentityRefused(IDENTITY_REFUSAL.TooManyAttempts)])(
    'stays when the provider cannot refresh it now (%s)',
    async (failure) => {
      const { sessions, rows, provider, verdicts } = signInOf()
      const { secret } = await sessions.signIn(person.email, 'password', undefined)
      verdicts.splice(0, 1, { state: 'expired' })
      provider.failure = failure

      await expect(sessions.userOf(secret)).rejects.toBe(failure)
      expect(rows.size).toBe(1)
    }
  )

  it('is over once signed out, its tokens revoked', async () => {
    const { sessions, rows, provider } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)

    await sessions.signOut(secret)
    await sessions.signOut(secret)
    await sessions.signOut(undefined)

    expect(rows.size).toBe(0)
    expect(provider.revoked).toEqual(['refresh-1'])
  })

  it('is over when its tokens no longer open, as after a new key', async () => {
    const { sessions, rows, provider, verdicts } = signInOf()
    const spoil = (field: 'accessToken' | 'refreshToken'): void => {
      rows.set(onlyRow(rows).id, { ...onlyRow(rows), [field]: 'v1.aes256gcm.other' })
    }

    const first = await sessions.signIn(person.email, 'password', undefined)
    spoil('accessToken')
    expect(await sessions.userOf(first.secret)).toBeNull()

    const second = await sessions.signIn(person.email, 'password', undefined)
    spoil('refreshToken')
    verdicts.splice(0, 1, { state: 'expired' })
    expect(await sessions.userOf(second.secret)).toBeNull()

    const third = await sessions.signIn(person.email, 'password', undefined)
    spoil('refreshToken')
    await sessions.signOut(third.secret)
    expect(rows.size).toBe(0)
    expect(provider.revoked).toEqual([])
  })

  it('lets a failure of the cipher through, which says nothing of the session', async () => {
    const broken = new Error('no memory')
    const { sessions, rows } = signInOf({
      encrypt: (value) => value,
      decrypt: () => {
        throw broken
      }
    })
    const { secret } = await sessions.signIn(person.email, 'password', undefined)

    await expect(sessions.userOf(secret)).rejects.toBe(broken)
    expect(rows.size).toBe(1)
  })
})

/** An HTTP context of a request with these headers. */
function contextOf(headers: Record<string, string | string[]>): {
  context: ExecutionContext
  request: { user?: User }
} {
  const request: { headers: Record<string, string | string[]>; user?: User } = { headers }
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => contextOf,
    getClass: () => Object
  } as unknown as ExecutionContext
  return { context, request }
}

describe('the sessions of a user (task 12.17)', () => {
  it("are listed with the request's own marked, the last used first", async () => {
    const { sessions, pass } = signInOf()
    const first = await sessions.signIn(person.email, 'password', 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0')
    pass(60_000)
    const second = await sessions.signIn(person.email, 'password', undefined)

    const listed = await sessions.list(first.secret, ann.id)
    expect(listed.map(({ current }) => current)).toEqual([false, true])
    expect(listed[1]?.device).toContain('Firefox')
    expect((await sessions.list(second.secret, ann.id)).map(({ current }) => current)).toEqual([true, false])
  })

  it('end one, the others, or every one, each refresh token revoked, and count those the provider did not take', async () => {
    const { sessions, rows, provider } = signInOf()
    const opened = await Promise.all([1, 2, 3].map(() => sessions.signIn(person.email, 'password', undefined)))
    const [mine, other] = [...rows.keys()]

    expect(await sessions.end(ann.id, [other ?? ''])).toEqual({ ended: 1, unrevoked: 0 })
    provider.failure = new IdentityUnavailable('a timeout')
    // The first opened is the first kept: it stays, and the third goes, its provider not answering
    expect(await sessions.endOthers(opened[0]?.secret, ann.id)).toEqual({ ended: 1, unrevoked: 1 })
    expect([...rows.keys()]).toEqual([mine])
    expect(await sessions.endOthers(opened[0]?.secret, ann.id)).toEqual({ ended: 0, unrevoked: 0 })
    expect(await sessions.end(ann.id)).toEqual({ ended: 1, unrevoked: 0 })
    expect(rows.size).toBe(0)
    expect(provider.revoked).toHaveLength(3)
  })

  it("end every one but the request's own at the provider, which stays good for a deletion's kept token (task 12.18)", async () => {
    const { sessions, rows, provider } = signInOf()
    const first = await sessions.signIn(person.email, 'password', undefined)
    await sessions.signIn(person.email, 'password', undefined)

    expect(await sessions.refreshTokenOf(first.secret)).toBe('refresh-1')
    expect(await sessions.refreshTokenOf('no such session')).toBeNull()
    expect(await sessions.refreshTokenOf(undefined)).toBeNull()
    expect(await sessions.endAll(ann.id, first.secret)).toEqual({ ended: 2, unrevoked: 0 })
    expect(rows.size).toBe(0)
    expect(provider.revoked).toHaveLength(1)

    await sessions.signIn(person.email, 'password', undefined)
    expect(await sessions.endAll(ann.id)).toEqual({ ended: 1, unrevoked: 0 })
    expect(provider.revoked).toHaveLength(2)
  })

  it('end every one of the account of an email, after a reset of its password', async () => {
    const { sessions, rows } = signInOf()
    await sessions.signIn(person.email, 'password', undefined)

    expect(await sessions.endOfEmail('someone@example.com')).toEqual({ ended: 0, unrevoked: 0 })
    expect(await sessions.endOfEmail(ann.email ?? '')).toEqual({ ended: 1, unrevoked: 0 })
    expect(rows.size).toBe(0)
  })
})

describe('the guard of the signed-in routes', () => {
  it("reads the session's cookie among the others, and nothing else", () => {
    expect(sessionSecretOf({ headers: { cookie: 'theme=dark; session=abc; x=y' } })).toBe('abc')
    expect(sessionSecretOf({ headers: { cookie: 'my-session=abc' } })).toBeUndefined()
    expect(sessionSecretOf({ headers: {} })).toBeUndefined()
  })

  it('lets a known session through with its user on the request, and refuses any other', async () => {
    const { sessions } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)
    const guard = new SignedIn(sessions, new Reflector())
    const known = contextOf({ cookie: `session=${secret}` })

    await expect(guard.canActivate(known.context)).resolves.toBe(true)
    expect(known.request.user).toEqual(ann)
    await expect(guard.canActivate(contextOf({ authorization: `Bearer ${secret}` }).context)).rejects.toThrow(
      'Not signed in'
    )
  })

  it('answers 503 while the provider gives no answer, and lets any other failure through', async () => {
    const { sessions, provider, verdicts } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)
    const guard = new SignedIn(sessions, new Reflector())
    const { context } = contextOf({ cookie: `session=${secret}` })
    verdicts.splice(0, 1, { state: 'expired' })

    provider.failure = new IdentityUnavailable('a timeout')
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 503,
      response: { code: 'identity_unavailable' }
    })
    provider.failure = new IdentityRefused(IDENTITY_REFUSAL.TooManyAttempts)
    await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 429 })
    const other = new Error('the store is down')
    provider.failure = other
    await expect(guard.canActivate(context)).rejects.toBe(other)
  })

  it("gives a handler the request's user", () => {
    class Probe {
      handle(@CurrentUser() user: User): User {
        return user
      }
    }
    const metadata = Reflect.getMetadata(ROUTE_ARGS_METADATA, Probe, 'handle') as Record<
      string,
      { factory: (data: unknown, context: ExecutionContext) => User }
    >
    const [argument] = Object.values(metadata)
    const { context, request } = contextOf({})
    request.user = ann

    expect(argument?.factory(undefined, context)).toEqual(ann)
  })
})

describe('the session of the browser', () => {
  const devices = { seen: () => Promise.resolve('mark') } as unknown as SignInDevices
  const refused: string[] = []
  const failures = { refused: (email: string) => Promise.resolve(void refused.push(email)) } as unknown as FailedSignIns

  it('is opened with a cookie that only the server reads, and answers the user', async () => {
    const { sessions, provider } = signInOf()
    const cookies: string[] = []
    const setHeader = (_name: string, value: string | string[]): void => void cookies.push(...[value].flat())
    const controller = new SessionController(sessions, devices, failures)
    const body = { email: person.email, password: 'password' }

    const answer = await controller.signIn(body, { headers: { 'user-agent': 'Firefox' } }, { setHeader })

    expect(answer).toEqual({
      ...ann,
      avatarKey: undefined,
      googleOff: undefined,
      avatarUrl: null,
      createdAt: start.toISOString()
    })
    expect(new AccountController(sessionSettings(sessions)).read(ann)).toEqual(answer)
    expect(cookies).toEqual([
      expect.stringMatching(
        /^session=[\w-]{43}; Expires=Mon, 11 Jan 2027 10:00:00 GMT; Path=\/; HttpOnly; Secure; SameSite=Lax$/
      ),
      expect.stringMatching(
        /^device_[0-9a-f]{16}=mark; Max-Age=34560000; Path=\/api\/session; HttpOnly; Secure; SameSite=Lax$/
      )
    ])
    provider.failure = new IdentityRefused(IDENTITY_REFUSAL.Credentials)
    await expect(controller.signIn(body, { headers: {} }, { setHeader })).rejects.toMatchObject({ status: 401 })
    expect(cookies).toHaveLength(2)
    // A wrong password is counted for its account (I-105), and the answer is the one every refusal gets
    expect(refused).toEqual([person.email])
    provider.failure = new IdentityRefused(IDENTITY_REFUSAL.EmailNotConfirmed)
    await expect(controller.signIn(body, { headers: {} }, { setHeader })).rejects.toBeDefined()
    expect(refused).toEqual([person.email])

    expect(await controller.signOut({ headers: {} }, { setHeader })).toEqual({ signedOut: true })
  })

  it('goes on with the code of an authenticator app, by a cookie of its own that ends with the wait', async () => {
    const { sessions, provider } = signInOf()
    const controller = new SessionController(sessions, devices, failures)
    const cookies: string[][] = []
    const response = { setHeader: (_name: 'set-cookie', value: string | string[]) => void cookies.push([value].flat()) }
    provider.failure = new SecondFactorNeeded({ username: 'u', session: 's' })

    await expect(
      controller.signIn({ email: person.email, password: 'password' }, { headers: {} }, response)
    ).rejects.toMatchObject({ status: 403, response: { code: 'second_factor_needed' } })
    const [pending = ''] = cookies[0]?.[0]?.split(';') ?? []
    expect(cookies[0]?.[0]).toMatch(
      /^pending_sign_in=.+; Max-Age=180; Path=\/api\/session; HttpOnly; Secure; SameSite=Lax$/
    )

    provider.failure = new IdentityRefused(IDENTITY_REFUSAL.CodeRefused)
    const waiting = { headers: { cookie: pending, 'user-agent': 'Firefox' } }
    await expect(controller.completeSignIn({ code: '000000' }, waiting, response)).rejects.toMatchObject({
      status: 422
    })
    expect(cookies).toHaveLength(1)
    expect(await controller.completeSignIn({ code: '123456' }, waiting, response)).toMatchObject({ id: ann.id })
    expect(cookies[1]).toEqual([
      expect.stringMatching(/^session=/),
      expect.stringMatching(/^pending_sign_in=; Max-Age=0/),
      expect.stringMatching(/^device_/)
    ])
    await expect(controller.completeSignIn({ code: '123456' }, { headers: {} }, response)).rejects.toMatchObject({
      status: 401,
      response: { code: 'sign_in_expired' }
    })
  })

  it('is signed out even when the provider does not answer', async () => {
    const { sessions, rows, provider } = signInOf()
    const { secret } = await sessions.signIn(person.email, 'password', undefined)
    provider.failure = new IdentityUnavailable('a timeout')
    const cookies: string[] = []
    const setHeader = (_name: string, value: string): void => void cookies.push(value)

    const answer = await new SessionController(sessions, devices, failures).signOut(
      { headers: { cookie: `session=${secret}` } },
      { setHeader }
    )

    expect(answer).toEqual({ signedOut: true })
    expect(rows.size).toBe(0)
    expect(cookies).toEqual([expect.stringContaining('session=; Max-Age=0')])
  })
})

describe('the identity of the environment', () => {
  const pool = {
    COGNITO_USER_POOL_ID: 'eu-central-1_Pool1',
    COGNITO_CLIENT_ID: 'client',
    COGNITO_CLIENT_SECRET: 'secret',
    SESSIONS_KEY: 'k'.repeat(43)
  }

  it('signs no one in when none of it is set', async () => {
    const { provider, verifier, cipher } = createIdentity(NO_IDENTITY)

    await expect(provider.signIn('ann@example.com', 'password')).rejects.toThrow(IdentityUnavailable)
    await expect(provider.refresh('token')).rejects.toThrow(IdentityUnavailable)
    await expect(provider.revoke('token')).rejects.toThrow(IdentityUnavailable)
    await expect(provider.checkPassword('ann@example.com', 'password')).rejects.toThrow(IdentityUnavailable)
    await expect(verifier.verify('token')).rejects.toThrow(IdentityUnavailable)
    expect(() => cipher.decrypt('', { table: 'sessions', rowId: '1', field: 'access_token' })).toThrow(SecretRefused)
  })

  it('takes the id of a pool or nothing', () => {
    const { COGNITO_USER_POOL_ID: id } = identityEnvironment

    expect([undefined, '', 'eu-central-1_AbC1', 'a-name'].map((value) => id.safeParse(value).success)).toEqual([
      true,
      true,
      true,
      false
    ])
  })

  it('hashes a network address by a key of the sessions’ key for this use alone', () => {
    const { hashAddress } = createIdentity(pool)
    const other = createIdentity({ ...pool, SESSIONS_KEY: 'j'.repeat(43) })
    const none = createIdentity(NO_IDENTITY)

    expect(hashAddress('203.0.113.7')).toBe(createIdentity(pool).hashAddress('203.0.113.7'))
    expect(hashAddress('203.0.113.7')).not.toBe(hashAddress('203.0.113.8'))
    expect(other.hashAddress('203.0.113.7')).not.toBe(hashAddress('203.0.113.7'))
    expect(none.hashAddress('203.0.113.7')).not.toContain('203')
  })

  it('names what is missing when only a part is set, and takes a whole one with AWS or a stub', () => {
    expect(() => createIdentity({ ...pool, COGNITO_CLIENT_SECRET: '', SESSIONS_KEY: '' })).toThrow(
      'COGNITO_CLIENT_SECRET: needed with the other values of the sign-in; SESSIONS_KEY: needed'
    )
    expect(() => createIdentity({ ...pool, SESSIONS_KEY: 'short' })).toThrow('32 bytes')
    expect(createIdentity(pool).cipher).toBeInstanceOf(SymmetricSecretCipher)
    expect(createIdentity({ ...pool, COGNITO_ENDPOINT: 'http://localhost:9' })).toBeDefined()
  })

  it('takes the key of the pool’s administrator whole or not at all, and has no reset without it', async () => {
    expect(() => createIdentity({ ...pool, COGNITO_ADMIN_ACCESS_KEY_ID: 'AKIAEXAMPLE' })).toThrow(
      'COGNITO_ADMIN_SECRET_ACCESS_KEY: needed with COGNITO_ADMIN_ACCESS_KEY_ID'
    )
    expect(() => createIdentity({ ...pool, COGNITO_ADMIN_SECRET_ACCESS_KEY: 'secret' })).toThrow(
      'COGNITO_ADMIN_ACCESS_KEY_ID: needed with COGNITO_ADMIN_SECRET_ACCESS_KEY'
    )
    await expect(createIdentity(pool).admin.resetAuthenticator('subject')).rejects.toThrow(IdentityUnavailable)
    await expect(createIdentity(NO_IDENTITY).admin.resetAuthenticator('subject')).rejects.toThrow(IdentityUnavailable)
  })
})
