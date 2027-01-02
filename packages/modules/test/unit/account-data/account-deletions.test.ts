import { AccountDeletions } from '../../../src/account-data/application/account-deletions.js'
import { deletionTokenPlace } from '../../../src/account-data/application/deletion-token.js'
import { SessionEnded } from '../../../src/accounts/application/access-tokens.js'
import { IdentityRefused, IdentityUnavailable } from '../../../src/accounts/application/identity-provider.js'
import { USER_DEFAULTS, type User } from '../../../src/accounts/domain/user.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { MemoryDeletions } from '../../support/account-data/memory-deletions.js'
import { FakeOwnIdentity } from '../../support/accounts/fake-own-identity.js'

const now = new Date('2026-12-15T10:00:00Z')
const DAY_MS = 24 * 60 * 60 * 1000

const ann: User = {
  id: 'ann',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  eraseAt: null,
  access: 'active',
  createdAt: new Date(0)
}

const PASSWORD = 'the password of the account'

/** What the deletion does of a user's account, over memory: the bots, the sessions and the provider are scripted by the test. */
function deletionsOf(): {
  deletions: AccountDeletions
  rows: MemoryDeletions
  cipher: FakeCipher
  own: FakeOwnIdentity
  /** What was done to the bots, the sessions and the provider, in order. */
  did: string[]
  warnings: string[]
  /** The refresh token of the request's session; none when it does not open. */
  session: { refreshToken: string | null }
  /** The state of the user's bots. */
  bots: { id: string; state: 'active' | 'paused' }[]
  revoking: { failure: Error | null }
  /** The refusal of the gateway when the subscriptions are cancelled (17.3). */
  gateway: { refusal: Error | null }
} {
  const rows = new MemoryDeletions()
  const cipher = new FakeCipher()
  const own = new FakeOwnIdentity()
  const did: string[] = []
  const warnings: string[] = []
  const session: { refreshToken: string | null } = { refreshToken: 'refresh-own' }
  const bots: { id: string; state: 'active' | 'paused' }[] = [
    { id: 'b1', state: 'active' },
    { id: 'b2', state: 'paused' },
    { id: 'b3', state: 'active' }
  ]
  const revoking: { failure: Error | null } = { failure: null }
  const gateway: { refusal: Error | null } = { refusal: null }
  const deletions = new AccountDeletions(
    rows,
    {
      list: () => Promise.resolve(bots.map(({ id, state }) => ({ id, state }) as never)),
      pause: (_owner, id) => {
        did.push(`pause ${id}`)
        return Promise.resolve({ ok: true } as never)
      }
    },
    {
      accessTokenOf: (secret) => Promise.resolve(secret === undefined ? null : 'access-own'),
      refreshTokenOf: () => Promise.resolve(session.refreshToken),
      endAll: (_userId, keep) => {
        did.push(`endAll keeping ${String(keep)}`)
        return Promise.resolve({ ended: 3, unrevoked: 0 })
      }
    },
    {
      own,
      cipher,
      provider: {
        checkPassword: (_email, password) => Promise.resolve(password === PASSWORD),
        revoke: (token) => {
          did.push(`revoke ${token}`)
          return revoking.failure === null ? Promise.resolve() : Promise.reject(revoking.failure)
        }
      }
    },
    { now: () => now },
    { warn: (message) => void warnings.push(message) },
    {
      endForDeletion: (userId) => {
        did.push(`end subscriptions of ${userId}`)
        return gateway.refusal === null ? Promise.resolve() : Promise.reject(gateway.refusal)
      }
    }
  )
  return { deletions, rows, cipher, own, did, warnings, session, bots, revoking, gateway }
}

describe('asking for the deletion of an account', () => {
  it('cancels the subscriptions at the gateway first, and changes nothing when the gateway refuses (task 17.3)', async () => {
    const { deletions, rows, did, gateway } = deletionsOf()
    gateway.refusal = new Error('the gateway refused')

    await expect(deletions.request({ user: ann, secret: 's' }, PASSWORD)).rejects.toThrow('the gateway refused')

    expect(did).toEqual(['end subscriptions of ann'])
    expect(rows.rows.has('ann')).toBe(false)
  })

  it("pauses the active bots, keeps the asking session's refresh token sealed and ends the sessions, in this order", async () => {
    const { deletions, rows, cipher, did } = deletionsOf()

    const eraseAt = await deletions.request({ user: ann, secret: 's' }, PASSWORD)

    expect(eraseAt).toEqual(new Date(now.getTime() + 30 * DAY_MS))
    // The paused bot is left as it is; the session's own is kept and the others go
    expect(did).toEqual(['end subscriptions of ann', 'pause b1', 'pause b3', 'endAll keeping s'])
    const kept = rows.rows.get('ann')
    expect(kept).toMatchObject({ requestedAt: now, eraseAt })
    expect(kept?.refreshToken).not.toContain('refresh-own')
    expect(cipher.decrypt(kept?.refreshToken ?? '', deletionTokenPlace('ann'))).toBe('refresh-own')
  })

  it('refuses an account with a password the wrong one, or none, and changes nothing', async () => {
    const { deletions, rows, did } = deletionsOf()

    await expect(deletions.request({ user: ann, secret: 's' }, 'wrong')).rejects.toMatchObject({
      reason: 'current_password_refused'
    })
    await expect(deletions.request({ user: ann, secret: 's' }, undefined)).rejects.toBeInstanceOf(IdentityRefused)
    await expect(deletions.request({ user: { ...ann, email: null }, secret: 's' }, PASSWORD)).rejects.toBeInstanceOf(
      IdentityRefused
    )
    expect(did).toEqual([])
    expect(rows.rows.size).toBe(0)
  })

  it('asks an account made with Google for nothing', async () => {
    const { deletions, own, rows } = deletionsOf()
    own.methods = { password: false, google: true, authenticator: false }

    await deletions.request({ user: ann, secret: 's' }, undefined)

    expect(rows.rows.has('ann')).toBe(true)
  })

  it('does nothing once the session is over: without it no one knows whether there is a password to ask for', async () => {
    const { deletions, rows, did } = deletionsOf()

    await expect(deletions.request({ user: ann, secret: undefined }, undefined)).rejects.toThrow(SessionEnded)

    expect(did).toEqual([])
    expect(rows.rows.size).toBe(0)
  })

  it('gives the same time again and keeps the token it kept, revoking none of its own session', async () => {
    const { deletions, rows, did } = deletionsOf()
    const first = await deletions.request({ user: ann, secret: 's' }, PASSWORD)
    const kept = rows.rows.get('ann')
    did.length = 0

    const again = await deletions.request({ user: ann, secret: 's' }, PASSWORD)

    expect(again).toEqual(first)
    expect(rows.rows.get('ann')).toBe(kept)
    // The bots are all paused by now in a real store; here the fake lists the same, so they are asked again, which is safe
    expect(did).toContain('endAll keeping s')
  })

  it("revokes the token of another session that asks again, since the deletion kept the first one's", async () => {
    const { deletions, session, did } = deletionsOf()
    await deletions.request({ user: ann, secret: 's' }, PASSWORD)
    session.refreshToken = 'refresh-another'
    did.length = 0

    await deletions.request({ user: ann, secret: 'other' }, PASSWORD)

    expect(did.at(-1)).toBe('endAll keeping undefined')
  })

  it('keeps no token when the session has none that opens, and revokes every session', async () => {
    const { deletions, rows, session, did } = deletionsOf()
    session.refreshToken = null

    await deletions.request({ user: ann, secret: 's' }, PASSWORD)

    expect(rows.rows.get('ann')?.refreshToken).toBeNull()
    expect(did.at(-1)).toBe('endAll keeping undefined')
  })

  it('writes down the tokens the provider did not take back', async () => {
    const { deletions, warnings } = deletionsOf()
    ;(deletions as unknown as { sessions: { endAll: () => Promise<unknown> } }).sessions.endAll = () =>
      Promise.resolve({ ended: 2, unrevoked: 2 })

    await deletions.request({ user: ann, secret: 's' }, PASSWORD)

    expect(warnings).toEqual(['The tokens of 2 ended sessions were not revoked'])
  })

  it('stops at a provider that gives no answer before it changes anything', async () => {
    const { deletions, own, rows, did } = deletionsOf()
    own.failure = new IdentityUnavailable('a timeout')

    await expect(deletions.request({ user: ann, secret: 's' }, PASSWORD)).rejects.toBeInstanceOf(IdentityUnavailable)
    expect(did).toEqual([])
    expect(rows.rows.size).toBe(0)
  })
})

describe('cancelling the deletion of an account', () => {
  it('removes the deletion and revokes the token it kept', async () => {
    const { deletions, rows, did } = deletionsOf()
    await deletions.request({ user: ann, secret: 's' }, PASSWORD)
    did.length = 0

    expect(await deletions.cancel('ann')).toBe(true)
    expect(rows.rows.size).toBe(0)
    expect(did).toEqual(['revoke refresh-own'])
  })

  it('only writes down a revocation that failed, and tells that there was nothing to cancel', async () => {
    const { deletions, warnings, revoking } = deletionsOf()
    await deletions.request({ user: ann, secret: 's' }, PASSWORD)
    revoking.failure = new IdentityUnavailable('a timeout')

    expect(await deletions.cancel('ann')).toBe(true)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('was not revoked')
    expect(await deletions.cancel('ann')).toBe(false)
  })

  it('revokes nothing when no token was kept', async () => {
    const { deletions, session, did } = deletionsOf()
    session.refreshToken = null
    await deletions.request({ user: ann, secret: 's' }, PASSWORD)
    did.length = 0

    expect(await deletions.cancel('ann')).toBe(true)
    expect(did).toEqual([])
  })
})
