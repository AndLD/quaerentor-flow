import { NOTIFICATION_KIND } from '@quaerentor/kernel'
import { NEW_ACCOUNT_MS, SignInDevices } from '../../src/accounts/application/sign-in-devices.js'
import { deviceCookieName, deviceCookieOf } from '../../src/accounts/interfaces/device-cookie.js'
import { SymmetricSecretCipher } from '../../src/secrets/index.js'
import { RecordingNotifier } from '../support/notifications/memory-notifications.js'
import { changedRecord } from '../support/changed-record.js'

const made = new Date('2026-12-01T10:00:00Z')
const later = new Date(made.getTime() + NEW_ACCOUNT_MS + 1)
const ann = { id: '00000000-0000-4000-8000-0000000000a1', createdAt: made }
const bob = { id: '00000000-0000-4000-8000-0000000000b1', createdAt: made }
const cipher = new SymmetricSecretCipher(Buffer.alloc(32, 1).toString('base64url'))

const devicesAt = (at: Date): { devices: SignInDevices; notifier: RecordingNotifier } => {
  const notifier = new RecordingNotifier()
  return { devices: new SignInDevices(cipher, notifier, { now: () => at }), notifier }
}

describe('the devices a user signs in on', () => {
  it('are told of once each: a device with the mark of its user is known', async () => {
    const { devices, notifier } = devicesAt(later)

    const mark = await devices.seen(ann, undefined)
    await devices.seen(ann, mark)

    expect(notifier.told).toEqual([{ userId: ann.id, kind: NOTIFICATION_KIND.NewDeviceSignIn }])
  })

  it("are not known by another user's mark, or by one that was changed", async () => {
    const { devices, notifier } = devicesAt(later)
    const mark = await devices.seen(ann, undefined)

    await devices.seen(bob, mark)
    await devices.seen(ann, changedRecord(mark))

    expect(notifier.told.map(({ userId }) => userId)).toEqual([ann.id, bob.id, ann.id])
  })

  it('let an error that is not of the mark itself through', async () => {
    const broken = new SignInDevices(
      {
        encrypt: () => 'mark',
        decrypt: () => {
          throw new Error('no key')
        }
      },
      new RecordingNotifier(),
      { now: () => later }
    )

    await expect(broken.seen(ann, 'mark')).rejects.toThrow('no key')
  })

  it('tell nothing of the device that has just made the account', async () => {
    const { devices, notifier } = devicesAt(new Date(made.getTime() + NEW_ACCOUNT_MS))

    await expect(devices.seen(ann, undefined)).resolves.toEqual(expect.any(String))

    expect(notifier.told).toEqual([])
  })

  it('keep a cookie for each user of a browser, which only the sign-in paths get', async () => {
    const { devices, notifier } = devicesAt(later)

    const cookie = await deviceCookieOf(devices, { headers: {} }, ann)
    const [pair = ''] = cookie.split(';')
    await deviceCookieOf(devices, { headers: { cookie: `session=x; ${pair}` } }, ann)

    expect(cookie).toContain('Max-Age=34560000; Path=/api/session; HttpOnly; Secure; SameSite=Lax')
    expect(deviceCookieName(ann.id)).not.toBe(deviceCookieName(bob.id))
    expect(notifier.told).toHaveLength(1)
  })
})
