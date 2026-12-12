import 'reflect-metadata'
import type { ExecutionContext } from '@nestjs/common'
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js'
import { AccessTokenAuthenticator, CurrentUser, SignedIn } from '../../src/accounts/index.js'
import { SignIn } from '../../src/accounts/application/sign-in.js'
import type { UserRepository } from '../../src/accounts/application/user-repository.js'
import type { User } from '../../src/accounts/domain/user.js'

const ANN = '00000000-0000-4000-8000-00000000000a'
const TOKEN = 'a'.repeat(32)
const at = new Date('2026-12-12T10:00:00Z')
const ann: User = { id: ANN, language: 'uk', timeZone: 'Europe/Kyiv', createdAt: at }

const users: UserRepository = { ensure: (id) => Promise.resolve({ ...ann, id }) }
const signIn = new SignIn(new AccessTokenAuthenticator(`${ANN}:${TOKEN}`), users, { now: () => at })

/** An HTTP context of a request with these headers. */
function contextOf(headers: Record<string, string>): { context: ExecutionContext; request: { user?: User } } {
  const request: { headers: Record<string, string>; user?: User } = { headers }
  const context = { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext
  return { context, request }
}

describe('the access tokens of the environment', () => {
  it("tell a token's user, and no one's for another token", () => {
    const authenticator = new AccessTokenAuthenticator(` ${ANN}:${TOKEN} ,, `)

    expect(authenticator.userIdOf(TOKEN)).toBe(ANN)
    expect(authenticator.userIdOf('b'.repeat(32))).toBeNull()
    expect(new AccessTokenAuthenticator('').userIdOf(TOKEN)).toBeNull()
  })

  it.each([ANN, `not-a-uuid:${TOKEN}`, `${ANN}:short`])(
    'refuse a configured entry that is not a user and a long token (%s)',
    (entry) => {
      expect(() => new AccessTokenAuthenticator(entry)).toThrow('An access token must be')
    }
  )
})

describe('the sign-in', () => {
  it('gives the user of a known credential, and no one for none or an unknown one', async () => {
    expect(await signIn.userOf(TOKEN)).toEqual(ann)
    expect(await signIn.userOf(undefined)).toBeNull()
    expect(await signIn.userOf('unknown')).toBeNull()
  })

  it('lets a bearer of a known token through with its user on the request, and refuses any other', async () => {
    const guard = new SignedIn(signIn)
    const known = contextOf({ authorization: `Bearer ${TOKEN}` })

    await expect(guard.canActivate(known.context)).resolves.toBe(true)
    expect(known.request.user).toEqual(ann)
    await expect(guard.canActivate(contextOf({ authorization: TOKEN }).context)).rejects.toThrow('Not signed in')
    await expect(guard.canActivate(contextOf({}).context)).rejects.toThrow('Not signed in')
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
