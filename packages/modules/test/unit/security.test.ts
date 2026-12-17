import { SessionEnded } from '../../src/accounts/application/access-tokens.js'
import { AccountSecurity } from '../../src/accounts/application/account-security.js'
import {
  type Identification,
  IDENTITY_REFUSAL,
  IdentityRefused,
  IdentityUnavailable
} from '../../src/accounts/application/identity-provider.js'
import type { Sessions } from '../../src/accounts/application/sessions.js'
import { USER_DEFAULTS, type User } from '../../src/accounts/domain/user.js'
import { SecurityController } from '../../src/accounts/interfaces/security.controller.js'
import { FakeOwnIdentity } from '../support/accounts/fake-own-identity.js'
import { MemoryUsers } from '../support/accounts/memory-users.js'

const ann: User = {
  id: 'u1',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  eraseAt: null,
  access: 'active',
  createdAt: new Date(0)
}

const listed = [
  { id: 's1', device: 'Firefox', createdAt: new Date(0), lastUsedAt: new Date(1000), current: true },
  { id: 's2', device: 'Chrome', createdAt: new Date(0), lastUsedAt: new Date(0), current: false }
]

/** A controller over sessions that list two, and end what they are asked to, one of them unrevoked. */
function controllerOf(): {
  controller: SecurityController
  ended: (readonly string[] | undefined)[]
  cookies: string[]
} {
  const ended: (readonly string[] | undefined)[] = []
  const sessions = {
    list: () => Promise.resolve(listed),
    end: (_userId: string, ids?: readonly string[]) => {
      ended.push(ids)
      // The provider takes the first revocation back and not the next ones
      return Promise.resolve({ ended: 1, unrevoked: ended.length === 1 ? 0 : 1 })
    }
  } as unknown as Sessions
  return { controller: new SecurityController(sessions, securityOf().security), ended, cookies: [] }
}

const request = { headers: { cookie: 'session=s' } }

describe('the routes of the sessions', () => {
  it('list the sessions with their times as the contract writes them', async () => {
    const { controller } = controllerOf()
    expect((await controller.listSessions(ann, request)).sessions[0]).toEqual({
      id: 's1',
      device: 'Firefox',
      createdAt: '1970-01-01T00:00:00.000Z',
      lastUsedAt: '1970-01-01T00:00:01.000Z',
      current: true
    })
  })

  it("end one session, clear the cookie only for the request's own, and answer 404 for any other id", async () => {
    const { controller, ended } = controllerOf()
    const cookies: string[] = []
    const response = { setHeader: (_name: 'set-cookie', value: string) => void cookies.push(value) }

    expect(await controller.endSession(ann, 's2', request, response)).toEqual({ signedOut: true })
    expect(cookies).toEqual([])
    await controller.endSession(ann, 's1', request, response)
    expect(cookies[0]).toContain('session=; Max-Age=0')
    await expect(controller.endSession(ann, 'nobody', request, response)).rejects.toMatchObject({ status: 404 })
    expect(ended).toEqual([['s2'], ['s1']])
  })

  it('end every session and clear the cookie', async () => {
    const { controller, ended } = controllerOf()
    const cookies: string[] = []
    await controller.endAllSessions(ann, { setHeader: (_name, value) => void cookies.push(String(value)) })
    expect(ended).toEqual([undefined])
    expect(cookies[0]).toContain('Max-Age=0')
  })
})

const PASSWORD = 'the password of the account'
const GOOGLE_ONLY = { password: false, google: true, authenticator: false }
const LINKED = { password: true, google: true, authenticator: false }

/** The security of one user over memory, with a provider that takes one password. */
function securityOf(user: User = ann): {
  security: AccountSecurity
  controller: SecurityController
  users: MemoryUsers
  own: FakeOwnIdentity
  /** What was done to the sessions and at the provider's sign-up, in order. */
  did: string[]
  warnings: string[]
  /** What the next call of the sign-up, and of the sign-in after it, fails with. */
  fail: { addPassword?: Error; signIn?: Error }
  caller: { user: User; secret: string }
  openFor: (owner: User) => void
  /** Whether the session has a new sign-in with Google. */
  confirmed: (is: boolean) => void
} {
  const users = new MemoryUsers(user)
  const own = new FakeOwnIdentity()
  const did: string[] = []
  const warnings: string[] = []
  const fail: { addPassword?: Error; signIn?: Error } = {}
  let owner = user
  let confirmed = true
  const sessions = {
    isConfirmed: () => Promise.resolve(confirmed),
    accessTokenOf: (secret: string | undefined) => Promise.resolve(secret === undefined ? null : 'access-1'),
    open: () => {
      did.push('open')
      return Promise.resolve({ secret: 'new-secret', expiresAt: new Date(0), user: owner })
    },
    endOthers: (secret: string | undefined) => {
      did.push(`endOthers of ${String(secret)}`)
      return Promise.resolve({ ended: 1, unrevoked: 1 })
    },
    signOut: (secret: string | undefined) => {
      did.push(`signOut ${String(secret)}`)
      return Promise.resolve()
    }
  }
  const security = new AccountSecurity(
    users,
    sessions,
    {
      own,
      google: true,
      provider: {
        checkPassword: (_email, password) => Promise.resolve(password === PASSWORD),
        signIn: (email) => {
          did.push(`signIn ${email}`)
          return fail.signIn === undefined ? Promise.resolve({} as Identification) : Promise.reject(fail.signIn)
        }
      },
      accounts: {
        addPassword: ({ email, language }, token) => {
          did.push(`addPassword ${email} ${language} ${token}`)
          return fail.addPassword === undefined ? Promise.resolve() : Promise.reject(fail.addPassword)
        }
      }
    },
    { warn: (message) => void warnings.push(message) }
  )
  return {
    security,
    controller: new SecurityController(sessions as unknown as Sessions, security),
    users,
    own,
    did,
    warnings,
    fail,
    caller: { user, secret: 's' },
    openFor: (other) => {
      owner = other
    },
    confirmed: (is) => {
      confirmed = is
    }
  }
}

const refused = (reason: string): { reason: string } => ({ reason })

describe('the ways an account signs in', () => {
  it('are told with Google linked only while the account has it on', async () => {
    const { security, own, caller } = securityOf()
    own.methods = LINKED

    expect(await security.read(caller)).toEqual({
      password: true,
      passwordAllowed: false,
      google: { available: true, linked: true },
      authenticator: false
    })
    expect((await security.read({ ...caller, user: { ...ann, googleOff: true } })).google.linked).toBe(false)
    await expect(security.read({ user: ann, secret: undefined })).rejects.toThrow(SessionEnded)
  })

  it('have their authenticator app added and turned off for the password only, never for the session alone', async () => {
    const { security, own, caller } = securityOf()

    expect(await security.startAuthenticator(caller, PASSWORD)).toBe('THESECRET')
    await security.confirmAuthenticator(caller, '123456')
    await security.turnOffAuthenticator(caller, PASSWORD)
    expect(own.calls).toEqual([
      'startAuthenticator access-1',
      'confirmAuthenticator access-1 123456',
      'turnOffAuthenticator access-1'
    ])

    const wrong = refused(IDENTITY_REFUSAL.CurrentPasswordRefused)
    await expect(security.startAuthenticator(caller, 'wrong')).rejects.toMatchObject(wrong)
    await expect(security.turnOffAuthenticator(caller, 'wrong')).rejects.toMatchObject(wrong)
    const nameless = { ...caller, user: { ...ann, email: null } }
    await expect(security.startAuthenticator(nameless, PASSWORD)).rejects.toMatchObject(wrong)
    expect(own.calls).toHaveLength(3)
  })

  it('tell the store whether the account has an authenticator app, for the admins page to mark those that have none', async () => {
    const { security, own, users, caller } = securityOf()

    own.methods = { ...LINKED, authenticator: true }
    await security.read(caller)
    expect(users.authenticators.get('u1')).toBe(true)
    await security.turnOffAuthenticator(caller, PASSWORD)
    expect(users.authenticators.get('u1')).toBe(false)
    await security.confirmAuthenticator(caller, '123456')
    expect(users.authenticators.get('u1')).toBe(true)
    own.methods = LINKED
    await security.read(caller)
    expect(users.authenticators.get('u1')).toBe(false)
  })

  it('lose Google only where a password is left, and then the sessions that Google may have opened', async () => {
    const { security, own, users, did, caller } = securityOf()

    own.methods = GOOGLE_ONLY
    await expect(security.unlinkGoogle(caller)).rejects.toMatchObject(refused(IDENTITY_REFUSAL.LastSignInMethod))
    own.methods = { ...LINKED, google: false }
    expect(await security.unlinkGoogle(caller)).toEqual({ ended: 0, unrevoked: 0 })
    own.methods = LINKED
    expect(await security.unlinkGoogle({ ...caller, user: { ...ann, googleOff: true } })).toMatchObject({ ended: 0 })
    expect(users.rows.get('u1')?.googleOff).toBe(false)
    expect(did).toEqual([])

    expect(await security.unlinkGoogle(caller)).toMatchObject({ ended: 1 })
    expect(users.rows.get('u1')?.googleOff).toBe(true)
    expect(did).toEqual(['endOthers of s'])
  })
})

describe('a password added to an account made with Google', () => {
  it('moves the account to its new identity, deletes the Google user, and only then ends the sessions before', async () => {
    const { security, own, did, warnings, caller } = securityOf()
    own.methods = GOOGLE_ONLY

    const { opened } = await security.addPassword(caller, PASSWORD, 'Firefox')

    expect(opened.secret).toBe('new-secret')
    expect(did).toEqual([
      'addPassword ann@example.com uk access-1',
      'signIn ann@example.com',
      'open',
      'endOthers of new-secret'
    ])
    expect(own.calls).toEqual(['methodsOf access-1', 'deleteIdentity access-1'])
    expect(warnings).toEqual([])
  })

  it('is refused to the session alone: it needs a new sign-in with Google, which the page is told of', async () => {
    const { security, own, did, caller, confirmed } = securityOf()
    own.methods = GOOGLE_ONLY
    expect((await security.read(caller)).passwordAllowed).toBe(true)
    confirmed(false)

    expect((await security.read(caller)).passwordAllowed).toBe(false)
    await expect(security.addPassword(caller, PASSWORD, undefined)).rejects.toMatchObject(
      refused(IDENTITY_REFUSAL.GoogleConfirmationNeeded)
    )
    expect(did).toEqual([])
  })

  it('goes on from a try that was cut after the password was made, and holds when the Google user stays', async () => {
    const { security, own, did, warnings, fail, caller } = securityOf()
    own.methods = GOOGLE_ONLY
    fail.addPassword = new IdentityRefused(IDENTITY_REFUSAL.EmailTaken)
    own.deleteIdentity = () => Promise.reject(new IdentityUnavailable('a timeout'))

    await expect(security.addPassword(caller, PASSWORD, undefined)).resolves.toBeDefined()

    expect(did).toContain('open')
    expect(warnings).toEqual([expect.stringContaining('was not deleted')])
  })

  it('is refused to an account that has one, and for a password that is not the one made before', async () => {
    const { security, own, did, fail, caller } = securityOf()
    const exists = refused(IDENTITY_REFUSAL.PasswordExists)

    await expect(security.addPassword(caller, PASSWORD, undefined)).rejects.toMatchObject(exists)
    own.methods = GOOGLE_ONLY
    const nameless = { ...caller, user: { ...ann, email: null } }
    await expect(security.addPassword(nameless, PASSWORD, undefined)).rejects.toMatchObject(exists)
    expect(did).toEqual([])

    fail.addPassword = new IdentityRefused(IDENTITY_REFUSAL.EmailTaken)
    fail.signIn = new IdentityRefused(IDENTITY_REFUSAL.Credentials)
    await expect(security.addPassword(caller, PASSWORD, undefined)).rejects.toMatchObject(exists)
    expect(did).not.toContain('open')
  })

  it("changes nothing when the password turns out to be another account's, or the provider refuses or fails", async () => {
    const { security, own, did, fail, caller, openFor } = securityOf()
    own.methods = GOOGLE_ONLY

    fail.addPassword = new IdentityRefused(IDENTITY_REFUSAL.PasswordRefused)
    await expect(security.addPassword(caller, PASSWORD, undefined)).rejects.toMatchObject(
      refused(IDENTITY_REFUSAL.PasswordRefused)
    )
    delete fail.addPassword
    fail.signIn = new IdentityUnavailable('a timeout')
    await expect(security.addPassword(caller, PASSWORD, undefined)).rejects.toThrow(IdentityUnavailable)
    delete fail.signIn
    openFor({ ...ann, id: 'u2' })
    await expect(security.addPassword(caller, PASSWORD, undefined)).rejects.toMatchObject(
      refused(IDENTITY_REFUSAL.PasswordExists)
    )

    expect(did.at(-1)).toBe('signOut new-secret')
    expect(own.calls.filter((call) => call.startsWith('deleteIdentity'))).toEqual([])
  })
})

describe('the routes of the ways to sign in', () => {
  it('answer by the contract, and a new password with the cookie of its new session', async () => {
    const { controller, own } = securityOf()
    const cookies: string[] = []
    const response = { setHeader: (_name: 'set-cookie', value: string | string[]) => void cookies.push(String(value)) }

    expect((await controller.read(ann, request)).password).toBe(true)
    expect(await controller.startAuthenticator(ann, request, { password: PASSWORD })).toEqual({ secret: 'THESECRET' })
    expect(await controller.confirmAuthenticator(ann, request, { code: '123456' })).toEqual({ changed: true })
    expect(await controller.turnOffAuthenticator(ann, request, { password: PASSWORD })).toEqual({ changed: true })
    own.methods = LINKED
    expect(await controller.unlinkGoogle(ann, request)).toEqual({ changed: true })
    own.methods = GOOGLE_ONLY
    expect(await controller.addPassword(ann, request, { password: PASSWORD }, response)).toEqual({ changed: true })
    expect(cookies).toEqual([expect.stringMatching(/^session=new-secret; Expires=/)])
  })

  it('answer a refusal by its code, and an ended session as no one', async () => {
    const { controller, own } = securityOf()
    own.methods = GOOGLE_ONLY

    await expect(controller.unlinkGoogle(ann, request)).rejects.toMatchObject({
      status: 409,
      response: { code: 'last_sign_in_method' }
    })
    await expect(controller.read(ann, { headers: {} })).rejects.toMatchObject({ status: 401 })
  })
})
