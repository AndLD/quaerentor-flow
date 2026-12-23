import { createHash } from 'node:crypto'
import {
  FAILED_SIGN_IN_NOTICES_PER_WINDOW,
  FAILED_SIGN_IN_WINDOW_MS,
  FAILED_SIGN_INS_LIMIT,
  FailedSignIns,
  isGuessRefusal
} from '../../src/accounts/application/failed-sign-ins.js'
import { IDENTITY_REFUSAL } from '../../src/accounts/application/identity-provider.js'
import type { RequestCounts } from '../../src/accounts/application/sign-up-limits.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'

class MemoryCounts implements Pick<RequestCounts, 'add' | 'count'> {
  readonly windows = new Map<string, number>()
  broken = false

  add(key: string, windowStart: Date): Promise<number> {
    if (this.broken) return Promise.reject(new Error('the store is down'))
    const id = `${key}@${windowStart.toISOString()}`
    this.windows.set(id, (this.windows.get(id) ?? 0) + 1)
    return Promise.resolve(this.windows.get(id) ?? 0)
  }

  count(key: string, windowStart: Date): Promise<number> {
    return Promise.resolve(this.windows.get(`${key}@${windowStart.toISOString()}`) ?? 0)
  }
}

const hash = (value: string): string => createHash('sha256').update(value).digest('hex')
const START = new Date('2026-12-24T10:00:00Z')

describe('the refused sign-ins of an account (I-105)', () => {
  let now = START
  let counts: MemoryCounts
  let notifier: RecordingNotifier
  let warnings: unknown[]
  let failed: FailedSignIns
  let lookupFails = false
  const accounts = {
    idOfEmail: (email: string) =>
      lookupFails
        ? Promise.reject(new Error('the store is down'))
        : Promise.resolve(email.startsWith('nobody@') ? null : `user-${email.split('@')[0] ?? ''}`)
  }

  beforeEach(() => {
    now = START
    lookupFails = false
    counts = new MemoryCounts()
    notifier = new RecordingNotifier()
    warnings = []
    failed = new FailedSignIns(
      counts,
      hash,
      accounts,
      notifier,
      { now: () => now },
      {
        warn: (message: string) => void warnings.push(message)
      }
    )
  })

  const refuse = async (times: number, email = 'ann@example.com', everyMs = 1_000): Promise<void> => {
    for (let each = 0; each < times; each += 1) {
      await failed.refused(email)
      now = new Date(now.getTime() + everyMs)
    }
  }
  const later = (windows: number): void => void (now = new Date(now.getTime() + windows * FAILED_SIGN_IN_WINDOW_MS))

  it('tells the admins once when the refusals are many, and names the account by its id alone', async () => {
    await refuse(FAILED_SIGN_INS_LIMIT - 1)
    expect(notifier.admins).toEqual([])

    await refuse(5)

    expect(notifier.admins).toEqual([
      {
        kind: 'admin.failed_sign_ins',
        params: { name: 'user-ann' },
        key: 'admin.failed_sign_ins:user-ann:2026-12-24T10:00:00.000Z'
      }
    ])
  })

  it('counts an email in any case of letters as one, and keeps neither the email nor an address in what it keeps', async () => {
    await refuse(5, 'Ann@Example.com')
    await refuse(5, ' ann@example.com ')

    expect(notifier.admins).toHaveLength(1)
    const keys = [...counts.windows.keys()]
    expect(keys.length).toBeGreaterThan(0)
    expect(JSON.stringify([keys, notifier.admins])).not.toMatch(/example/i)
  })

  it('keeps telling nothing while the refusals go on, one in each window at least', async () => {
    await refuse(FAILED_SIGN_INS_LIMIT)
    for (let each = 0; each < 4; each++) {
      later(1)
      await refuse(1)
    }
    later(1)
    await refuse(FAILED_SIGN_INS_LIMIT)

    expect(notifier.admins).toHaveLength(1)
  })

  it('tells again when many come after the refusals stopped for a window or more', async () => {
    await refuse(FAILED_SIGN_INS_LIMIT)
    later(3)
    await refuse(FAILED_SIGN_INS_LIMIT)

    expect(notifier.admins.map(({ key }) => key)).toEqual([
      'admin.failed_sign_ins:user-ann:2026-12-24T10:00:00.000Z',
      'admin.failed_sign_ins:user-ann:2026-12-24T10:45:00.000Z'
    ])
  })

  it('counts the refusals of the last window and of this one together, and of an account by itself', async () => {
    now = new Date(START.getTime() + FAILED_SIGN_IN_WINDOW_MS - 3_000)
    await refuse(6, 'ann@example.com', 1_000)
    await refuse(FAILED_SIGN_INS_LIMIT - 7)
    expect(notifier.admins).toEqual([])

    await refuse(1)
    await refuse(FAILED_SIGN_INS_LIMIT - 1, 'bob@example.com')

    expect(notifier.admins.map(({ params }) => params?.name)).toEqual(['user-ann'])
  })

  it('tells at most a few accounts in a window, whatever the emails a script tries', async () => {
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) await refuse(FAILED_SIGN_INS_LIMIT, `${name}@example.com`)

    expect(notifier.admins).toHaveLength(FAILED_SIGN_IN_NOTICES_PER_WINDOW)
  })

  it('leaves a stretch to be told by the next refusal when the account could not be looked up', async () => {
    lookupFails = true
    await refuse(FAILED_SIGN_INS_LIMIT)
    expect(notifier.admins).toEqual([])
    expect(warnings).toHaveLength(1)

    lookupFails = false
    await refuse(1)

    expect(notifier.admins).toHaveLength(1)
  })

  it('tells no one of an email with no account, and says nothing of it', async () => {
    await refuse(FAILED_SIGN_INS_LIMIT * 2, 'nobody@example.com')

    expect(notifier.admins).toEqual([])
    expect(warnings).toEqual([])
  })

  it('never fails the sign-in it counts, and logs no email when the store is down', async () => {
    counts.broken = true

    await expect(failed.refused('ann@example.com')).resolves.toBeUndefined()

    expect(JSON.stringify(warnings)).not.toContain('ann@example.com')
    expect(warnings).toHaveLength(1)
  })

  it("counts a wrong password and the provider's own limit, and no other refusal", () => {
    expect(
      Object.values(IDENTITY_REFUSAL)
        .filter((reason) => isGuessRefusal(reason))
        .sort()
    ).toEqual([IDENTITY_REFUSAL.Credentials, IDENTITY_REFUSAL.TooManyAttempts].sort())
  })
})
