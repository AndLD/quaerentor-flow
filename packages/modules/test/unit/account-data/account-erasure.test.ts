import { AccountErasure } from '../../../src/account-data/application/account-erasure.js'
import { deletionTokenPlace } from '../../../src/account-data/application/deletion-token.js'
import {
  IDENTITY_REFUSAL,
  IdentityRefused,
  IdentityUnavailable
} from '../../../src/accounts/application/identity-provider.js'
import { InMemoryJobQueue } from '../../../src/queue/index.js'
import { FakeCipher } from '../../support/fake-cipher.js'
import { RecordingNotifier } from '../../support/notifications/memory-notifications.js'
import { MemoryDeletions } from '../../support/account-data/memory-deletions.js'

const now = new Date('2027-01-20T10:00:00Z')
const before = new Date('2027-01-10T10:00:00Z')
const after = new Date('2027-02-01T10:00:00Z')

/** The erasure over memory, with deletions of several users whose times are given; the pool, the files and the queue are scripted. */
function erasureOf(): {
  erasure: AccountErasure
  notifier: RecordingNotifier
  rows: MemoryDeletions
  queue: InMemoryJobQueue
  cipher: FakeCipher
  /** What was done at the pool and the file storage, in order. */
  did: string[]
  warnings: string[]
  /** What the next call of a name fails with, by the user's token or the avatar's key. */
  failing: Map<string, Error>
  keep: (userId: string, eraseAt: Date, token?: string | null) => void
} {
  const rows = new MemoryDeletions()
  const cipher = new FakeCipher()
  const queue = new InMemoryJobQueue()
  const did: string[] = []
  const warnings: string[] = []
  const failing = new Map<string, Error>()
  const fails = (key: string): Promise<void> => {
    const failure = failing.get(key)
    return failure === undefined ? Promise.resolve() : Promise.reject(failure)
  }
  const notifier = new RecordingNotifier()
  const erasure = new AccountErasure(
    rows,
    rows,
    {
      cipher,
      provider: {
        refresh: async (token) => {
          did.push(`refresh ${token}`)
          await fails(`refresh ${token}`)
          return { accessToken: `access-of-${token}`, refreshToken: token }
        }
      },
      own: {
        deleteIdentity: async (accessToken) => {
          did.push(`deleteIdentity ${accessToken}`)
          await fails(`deleteIdentity ${accessToken}`)
        }
      }
    },
    {
      delete: async (key) => {
        did.push(`delete file ${key}`)
        await fails(`file ${key}`)
      }
    },
    queue,
    { now: () => now },
    { warn: (message) => void warnings.push(message) },
    notifier
  )
  return {
    notifier,
    erasure,
    rows,
    queue,
    cipher,
    did,
    warnings,
    failing,
    keep: (userId, eraseAt, token = `refresh-of-${userId}`) =>
      void rows.rows.set(userId, {
        userId,
        requestedAt: before,
        eraseAt,
        refreshToken: token === null ? null : cipher.encrypt(token, deletionTokenPlace(userId))
      })
  }
}

describe('the erasure of the accounts that are due', () => {
  it("deletes the pool's user by the kept token, then the avatar's file, then the rows, of each due account only", async () => {
    const { erasure, rows, did, keep } = erasureOf()
    keep('ann', before)
    keep('bob', after)
    rows.avatars.set('ann', 'avatars/ann.jpg')

    await erasure.eraseDue()

    expect(did).toEqual([
      'refresh refresh-of-ann',
      'deleteIdentity access-of-refresh-of-ann',
      'delete file avatars/ann.jpg'
    ])
    expect(rows.erased).toEqual(['ann'])
    expect(rows.rows.has('bob')).toBe(true)
  })

  it("deletes the files of the pictures of the user's bots, the deleted ones too, before their rows (task 25.2)", async () => {
    const { erasure, rows, did, keep } = erasureOf()
    keep('ann', before)
    rows.botImages.set('ann', ['bot-images/a.jpg', 'bot-images/b.jpg'])

    await erasure.eraseDue()

    expect(did.slice(-2)).toEqual(['delete file bot-images/a.jpg', 'delete file bot-images/b.jpg'])
    expect(rows.erased).toEqual(['ann'])
  })

  it("goes on past a token the pool refuses or that does not open, writing down the user's id only", async () => {
    const { erasure, rows, failing, warnings, keep } = erasureOf()
    keep('ann', before)
    keep('bob', before)
    keep('cy', before, null)
    failing.set('refresh refresh-of-ann', new IdentityRefused(IDENTITY_REFUSAL.Credentials))
    rows.rows.set('bob', { userId: 'bob', requestedAt: before, eraseAt: before, refreshToken: 'not a record' })

    await erasure.eraseDue()

    expect(rows.erased.sort()).toEqual(['ann', 'bob', 'cy'])
    expect(warnings).toHaveLength(3)
    expect(warnings.every((warning) => /account (ann|bob|cy) /.test(warning))).toBe(true)
  })

  it('leaves an account whose pool gives no answer, or whose file is not deleted, for the next pass, and erases the others', async () => {
    const { erasure, rows, failing, warnings, keep } = erasureOf()
    keep('ann', new Date('2027-01-01T00:00:00Z'))
    keep('bob', new Date('2027-01-02T00:00:00Z'))
    keep('cy', new Date('2027-01-03T00:00:00Z'))
    rows.avatars.set('bob', 'avatars/bob.jpg')
    failing.set('deleteIdentity access-of-refresh-of-ann', new IdentityUnavailable('a timeout'))
    failing.set('file avatars/bob.jpg', new Error('no storage'))

    await erasure.eraseDue()

    expect(rows.erased).toEqual(['cy'])
    expect([...rows.rows.keys()].sort()).toEqual(['ann', 'bob'])
    expect(warnings).toHaveLength(2)

    // The next pass finishes them: the pool's user is gone for the token now, which a refused refresh tells
    failing.clear()
    failing.set('refresh refresh-of-ann', new IdentityRefused(IDENTITY_REFUSAL.Credentials))
    await erasure.eraseDue()
    expect(rows.erased.sort()).toEqual(['ann', 'bob', 'cy'])
  })

  it('leaves an account for the next pass when the pool asks to wait: its user is still there to delete', async () => {
    const { erasure, rows, failing, warnings, keep } = erasureOf()
    keep('ann', before)
    failing.set('refresh refresh-of-ann', new IdentityRefused(IDENTITY_REFUSAL.TooManyAttempts))

    await erasure.eraseDue()

    expect(rows.erased).toEqual([])
    expect(warnings).toEqual([expect.stringContaining('goes on at the next pass')])
  })

  it('leaves what an admin erases due when it fails, so that a pass finishes it and no one cancels it', async () => {
    const { erasure, rows, failing, keep } = erasureOf()
    keep('ann', after)
    failing.set('refresh refresh-of-ann', new IdentityUnavailable('a timeout'))

    await expect(erasure.eraseNow('ann')).rejects.toThrow(IdentityUnavailable)
    expect(await rows.cancel('ann', now)).toBeNull()
    failing.clear()
    await erasure.eraseDue()
    expect(rows.erased).toEqual(['ann'])
  })

  it('erases an account now, before its time, and says there was nothing to erase for one that has no deletion', async () => {
    const { erasure, rows, keep } = erasureOf()
    keep('ann', after)

    expect(await erasure.eraseNow('nobody')).toBe(false)
    expect(await erasure.eraseNow('ann')).toBe(true)
    expect(rows.erased).toEqual(['ann'])
  })

  it('keeps an hourly job in the queue, which a pass of the consumer runs', async () => {
    const { erasure, queue } = erasureOf()

    await erasure.scheduleErasure()

    expect(await queue.scheduleIds({ name: 'account-erasure', parse: (value) => value })).toEqual(['erase-due'])
  })

  it('reminds a person whose account is erased within a day, once, and no one whose time is further or has come', async () => {
    const { erasure, keep, notifier } = erasureOf()
    keep('soon', new Date('2027-01-21T09:00:00Z'))
    keep('later', new Date('2027-01-22T10:00:00Z'))
    keep('due', new Date('2027-01-20T09:00:00Z'))

    await erasure.eraseDue()
    await erasure.eraseDue()

    // Told at each pass, with the same key: the store keeps one of it
    const key = 'account.deletion_reminder:2027-01-21T09:00:00.000Z'
    expect(notifier.told).toEqual([
      { userId: 'soon', kind: 'account.deletion_reminder', key },
      { userId: 'soon', kind: 'account.deletion_reminder', key }
    ])
  })
})
