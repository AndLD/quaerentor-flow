import { jest } from '@jest/globals'
import { IDENTITY_REFUSAL, IdentityRefused } from '../../src/accounts/application/identity-provider.js'
import { AccountCredentials } from '../../src/accounts/application/account-credentials.js'
import {
  REQUEST_COUNTS_KEPT_MS,
  type RequestCounts,
  DEFAULT_SIGN_UP_LIMITS,
  limitedAddress,
  SIGN_UP_WINDOW_MS,
  SignUpLimits
} from '../../src/accounts/application/sign-up-limits.js'
import { SignUpPruning } from '../../src/accounts/application/sign-up-pruning.js'
import type { AccountIdentities } from '../../src/accounts/application/account-identities.js'
import { proxyTrustOf } from '../../src/http/index.js'
import { CredentialsController } from '../../src/accounts/interfaces/credentials.controller.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

class MemoryCounts implements RequestCounts {
  readonly windows = new Map<string, number>()
  deleted: Date | null = null

  add(key: string, windowStart: Date): Promise<number> {
    const id = `${key}@${windowStart.toISOString()}`
    const count = (this.windows.get(id) ?? 0) + 1
    this.windows.set(id, count)
    return Promise.resolve(count)
  }

  deleteBefore(before: Date): Promise<void> {
    this.deleted = before
    return Promise.resolve()
  }
}

const START = new Date('2026-12-22T10:10:00Z')
// Not a real hash: it shows the value that is hashed
const hash = (value: string): string => `h(${value})`

describe('the limit of the sign-up (I-153)', () => {
  let now = START
  const counts = new MemoryCounts()
  const limits = new SignUpLimits(counts, hash, { now: () => now })

  beforeEach(() => {
    now = START
    counts.windows.clear()
  })

  it('lets an address ask as many sign-ups as its count says, then refuses, then lets the next window in', async () => {
    for (let index = 0; index < DEFAULT_SIGN_UP_LIMITS.perAddress; index++) {
      expect(await limits.allows('203.0.113.1', `person${String(index)}@example.com`)).toBe(true)
    }
    expect(await limits.allows('203.0.113.1', 'one-more@example.com')).toBe(false)
    expect(await limits.allows('203.0.113.2', 'one-more@example.com')).toBe(true)

    now = new Date(START.getTime() + SIGN_UP_WINDOW_MS)
    expect(await limits.allows('203.0.113.1', 'one-more@example.com')).toBe(true)
  })

  it('lets an email be asked for as often as its count says, from any address, whatever its case', async () => {
    for (let index = 0; index < DEFAULT_SIGN_UP_LIMITS.perEmail; index++) {
      expect(
        await limits.allows(`203.0.113.${String(index)}`, index % 2 === 0 ? 'Ann@Example.com' : ' ann@example.com ')
      ).toBe(true)
    }
    expect(await limits.allows('203.0.113.99', 'ann@example.com')).toBe(false)
    expect(await limits.allows('203.0.113.99', 'bob@example.com')).toBe(true)
  })

  it('does not count the email of a request that its address refuses', async () => {
    for (let index = 0; index < DEFAULT_SIGN_UP_LIMITS.perAddress; index++)
      await limits.allows('203.0.113.1', `p${String(index)}@example.com`)

    expect(await limits.allows('203.0.113.1', 'late@example.com')).toBe(false)

    expect(await limits.allows('203.0.113.2', 'late@example.com')).toBe(true)
    expect([...counts.windows.keys()].filter((key) => key.includes('late@example.com'))).toHaveLength(1)
  })

  it('takes the numbers of the deployment when it sets them', async () => {
    const strict = new SignUpLimits(counts, hash, { now: () => now }, { perAddress: 2, perEmail: 1 })

    expect(await strict.allows('203.0.113.1', 'ann@example.com')).toBe(true)
    expect(await strict.allows('203.0.113.2', 'ann@example.com')).toBe(false)
    expect(await strict.allows('203.0.113.1', 'bob@example.com')).toBe(true)
    expect(await strict.allows('203.0.113.1', 'cid@example.com')).toBe(false)
  })

  it('limits by email alone when the address is not known, and keeps only hashes under the name of the limit', async () => {
    expect(await limits.allows(undefined, 'ann@example.com')).toBe(true)

    expect([...counts.windows.keys()]).toEqual(['h(sign-up-email:ann@example.com)@2026-12-22T10:00:00.000Z'])
  })
})

describe('the sign-up past its limit', () => {
  const signUp = jest.fn(() => Promise.resolve())
  const identities = { signUp } as unknown as AccountIdentities
  const credentials = (isOpen: boolean, allows: boolean, asked: string[]): AccountCredentials =>
    new AccountCredentials(
      identities,
      { isOpen: () => Promise.resolve(isOpen), status: () => Promise.resolve({ open: isOpen, waitingList: false }) },
      { endOfEmail: () => Promise.resolve({ ended: 0, unrevoked: 0 }) },
      { findByEmail: () => Promise.resolve([]) },
      new RecordingNotifier(),
      { published: true, recordSignUp: () => Promise.resolve() },
      {
        allows: (address, email) => {
          asked.push(`${address ?? 'none'} ${email}`)
          return Promise.resolve(allows)
        }
      }
    )
  const account = { email: 'ann@example.com', password: 'p', language: 'en' } as const

  beforeEach(() => signUp.mockClear())

  it('is refused as too many attempts before the provider is asked', async () => {
    const asked: string[] = []

    await expect(credentials(true, false, asked).signUp(account, '203.0.113.1')).rejects.toMatchObject({
      reason: IDENTITY_REFUSAL.TooManyAttempts
    })

    expect(asked).toEqual(['203.0.113.1 ann@example.com'])
    expect(signUp).not.toHaveBeenCalled()
  })

  it('is counted only when it is not refused for another reason first', async () => {
    const asked: string[] = []

    await expect(credentials(false, true, asked).signUp(account, '203.0.113.1')).rejects.toBeInstanceOf(IdentityRefused)
    await credentials(true, true, asked).signUp(account, undefined)

    expect(asked).toEqual(['none ann@example.com'])
    expect(signUp).toHaveBeenCalledTimes(1)
  })

  it('gets the address of the request from the proxy that the edge puts in front, and not from what the client sent first', async () => {
    const asked: string[] = []
    const controller = new CredentialsController(credentials(true, true, asked))

    await controller.signUp(
      { ...account, acceptsTerms: true },
      { headers: { 'x-forwarded-for': '10.1.1.1, 203.0.113.7' }, socket: { remoteAddress: '172.16.0.2' } }
    )

    expect(asked).toEqual(['203.0.113.7 ann@example.com'])
  })

  it('counts the address that a CDN saw when the deployment tells of two proxies, and the connections own when the sender is no proxy', async () => {
    const asked: string[] = []
    const behindCdn = proxyTrustOf({ API_TRUSTED_PROXIES: ['private'], API_PROXY_HOPS: 2 })
    const controller = new CredentialsController(credentials(true, true, asked), behindCdn)

    await controller.signUp(
      { ...account, acceptsTerms: true },
      { headers: { 'x-forwarded-for': '203.0.113.7, 198.51.100.30' }, socket: { remoteAddress: '172.16.0.2' } }
    )
    await controller.signUp(
      { ...account, acceptsTerms: true },
      { headers: { 'x-forwarded-for': '10.1.1.1' }, socket: { remoteAddress: '192.0.2.44' } }
    )

    expect(asked).toEqual(['203.0.113.7 ann@example.com', '192.0.2.44 ann@example.com'])
  })
})

describe('the pruning of what the sign-up leaves', () => {
  it('deletes the acceptances that no user took in 30 days and the windows that began a day ago', async () => {
    const pruned: Date[] = []
    const counts = new MemoryCounts()
    const now = new Date('2026-12-22T10:30:00Z')

    await new SignUpPruning({ prune: (before) => Promise.resolve(void pruned.push(before)) }, counts, {
      now: () => now
    }).run()

    expect(pruned).toEqual([new Date('2026-11-22T10:30:00Z')])
    expect(counts.deleted).toEqual(new Date(now.getTime() - REQUEST_COUNTS_KEPT_MS))
  })
})

describe('the address that the limit counts', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:DB8:1:2::1', '2001:db8:1:2::/64'],
    ['2001:db8:1:2:ffff::', '2001:db8:1:2::/64'],
    ['2001:db8::5', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['not an address', 'not an address']
  ])('is %s counted as %s', (address, counted) => {
    expect(limitedAddress(address)).toBe(counted)
  })
})
