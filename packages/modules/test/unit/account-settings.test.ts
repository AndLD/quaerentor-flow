import 'reflect-metadata'
import { ConfigurationError } from '@quaerentor/kernel'
import { z } from 'zod'
import { createFileStorage, createIdentity, fileStorageEnvironment } from '../../src/accounts/index.js'
import { AccountSettings, type Caller } from '../../src/accounts/application/account-settings.js'
import { type AccessTokens, type SessionEnding, SessionEnded } from '../../src/accounts/application/access-tokens.js'
import { FileStorageUnavailable } from '../../src/accounts/application/file-storage.js'
import {
  IDENTITY_REFUSAL,
  IdentityRefused,
  IdentityUnavailable
} from '../../src/accounts/application/identity-provider.js'
import {
  avatarBytesOf,
  avatarKeyOf,
  avatarKeyOfName,
  avatarPathOf,
  ImageRefused
} from '../../src/accounts/application/avatar.js'
import { USER_DEFAULTS, type User } from '../../src/accounts/domain/user.js'
import { accountAnswerOf } from '../../src/accounts/interfaces/account-answer.js'
import { rethrowAccountError } from '../../src/accounts/interfaces/account-error.js'
import { AccountController } from '../../src/accounts/interfaces/account.controller.js'
import { FilesController } from '../../src/accounts/interfaces/files.controller.js'
import { FakeOwnIdentity } from '../support/accounts/fake-own-identity.js'
import { JPEG, JPEG_BASE64 } from '../support/accounts/jpeg.js'
import { MemoryFiles } from '../support/accounts/memory-files.js'
import { MemoryUsers } from '../support/accounts/memory-users.js'
import { NO_FILES } from '../support/accounts/no-files.js'
import { NO_IDENTITY } from '../support/accounts/no-identity.js'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/
const OLD_KEY = 'avatars/11111111-1111-4111-8111-111111111111.jpg'

const ann: User = {
  id: '00000000-0000-4000-8000-00000000000a',
  email: 'ann@example.com',
  name: null,
  avatarKey: null,
  ...USER_DEFAULTS,
  eraseAt: null,
  access: 'active' as const,
  createdAt: new Date('2026-12-12T10:00:00Z')
}

/** The settings of one user over memory, with a session whose access token is `access-1` until a test ends it. */
/** The password of the account in these tests. */
const PASSWORD = 'the password of the account'

function settingsOf(user: User = ann): {
  settings: AccountSettings
  users: MemoryUsers
  files: MemoryFiles
  identity: FakeOwnIdentity
  warnings: string[]
  ended: string[]
  caller: Caller
  endSession: () => void
} {
  const users = new MemoryUsers(user)
  const files = new MemoryFiles()
  const identity = new FakeOwnIdentity()
  const warnings: string[] = []
  let token: string | null = 'access-1'
  const ended: string[] = []
  const sessions: AccessTokens & Pick<SessionEnding, 'endOthers'> = {
    accessTokenOf: (secret) => Promise.resolve(secret === undefined ? null : token),
    endOthers: (_secret, userId) => {
      ended.push(userId)
      return Promise.resolve({ ended: 1, unrevoked: 0 })
    }
  }
  return {
    settings: new AccountSettings(
      users,
      sessions,
      identity,
      files,
      { warn: (message) => void warnings.push(message) },
      { checkPassword: (_email, password) => Promise.resolve(password === PASSWORD) }
    ),
    users,
    files,
    identity,
    warnings,
    ended,
    caller: { user, secret: 'the-cookie' },
    endSession: () => {
      token = null
    }
  }
}

describe('the avatar as the domain keeps it', () => {
  it('has a key and a path of the service, and a name that stands for a key only when it is an id and .jpg', () => {
    const key = avatarKeyOf('22222222-2222-4222-8222-222222222222')

    expect(key).toBe('avatars/22222222-2222-4222-8222-222222222222.jpg')
    expect(avatarPathOf(key)).toBe('/api/files/avatars/22222222-2222-4222-8222-222222222222.jpg')
    expect(avatarKeyOfName('22222222-2222-4222-8222-222222222222.jpg')).toBe(key)
    for (const name of ['', '..', '../x.jpg', 'avatars/x.jpg', '22222222-2222-4222-8222-222222222222', 'x.jpg.jpg']) {
      expect(avatarKeyOfName(name)).toBeNull()
    }
  })

  it('takes a JPEG of at most 64 kB and refuses any other bytes', () => {
    expect(avatarBytesOf(JPEG_BASE64)).toEqual(JPEG)
    expect(avatarBytesOf(Buffer.concat([JPEG, Buffer.alloc(64 * 1024 - JPEG.length)]).toString('base64'))).toHaveLength(
      64 * 1024
    )
    for (const image of [
      Buffer.concat([JPEG, Buffer.alloc(64 * 1024)]).toString('base64'),
      Buffer.from('GIF89a').toString('base64'),
      Buffer.from([0xff, 0xd8]).toString('base64'),
      ''
    ]) {
      expect(() => avatarBytesOf(image)).toThrow(ImageRefused)
    }
  })
})

describe("the user's settings", () => {
  it('keep a name trimmed by the contract, clear it with an empty one, and the time zone, without a call of the provider', async () => {
    const { settings, caller, identity, users } = settingsOf()

    expect(await settings.update(caller, { name: 'Ann', timeZone: 'Europe/London' })).toMatchObject({
      name: 'Ann',
      timeZone: 'Europe/London',
      language: 'uk'
    })
    expect(await settings.update(caller, { name: '' })).toMatchObject({ name: null, timeZone: 'Europe/London' })
    expect(await settings.update(caller, { language: 'uk' })).toMatchObject({ language: 'uk' })

    expect(identity.calls).toEqual([])
    expect(users.rows.get(ann.id)).toMatchObject({ name: null, timeZone: 'Europe/London' })
  })

  it('keep that the onboarding and the tour are behind the user, and take the tour back to start it again', async () => {
    const { settings, caller, identity, users } = settingsOf()

    expect(await settings.update(caller, { onboardingDone: true, tourDone: true })).toMatchObject({
      onboardingDone: true,
      tourDone: true
    })
    expect(await settings.update(caller, { tourDone: false })).toMatchObject({ onboardingDone: true, tourDone: false })

    expect(identity.calls).toEqual([])
    expect(users.rows.get(ann.id)).toMatchObject({ onboardingDone: true, tourDone: false })
  })

  it('write a new language to the provider first, and keep the old one when the provider refuses', async () => {
    const { settings, caller, identity, users } = settingsOf()

    await expect(settings.update(caller, { language: 'en', name: 'Ann' })).resolves.toMatchObject({ language: 'en' })
    expect(identity.calls).toEqual(['setLanguage access-1 en'])

    const refused = settingsOf()
    refused.identity.failure = new IdentityUnavailable('a timeout')
    await expect(refused.settings.update(refused.caller, { language: 'en', name: 'Ann' })).rejects.toThrow(
      IdentityUnavailable
    )
    expect(refused.users.rows.get(ann.id)).toMatchObject({ language: 'uk', name: null })
    expect(users.rows.get(ann.id)).toMatchObject({ language: 'en' })
  })

  it('ask for the new email, and keep the one the provider has after the code, which is not always the one asked for', async () => {
    const { settings, caller, identity, users } = settingsOf()
    identity.confirmedEmail = 'other@example.com'

    await settings.requestEmailChange(caller, 'new@example.com', PASSWORD)
    expect(users.rows.get(ann.id)?.email).toBe('ann@example.com')
    expect(await settings.confirmEmailChange(caller, '123456')).toMatchObject({ email: 'other@example.com' })

    expect(identity.calls).toEqual([
      'requestEmailChange access-1 new@example.com',
      'confirmEmailChange access-1 123456'
    ])
  })

  it('change the password at the provider, end the other sessions, and keep nothing of it', async () => {
    const { settings, caller, identity, users, ended } = settingsOf()

    expect(await settings.changePassword(caller, 'the old one', 'the new one')).toEqual({ ended: 1, unrevoked: 0 })
    expect(ended).toEqual([caller.user.id])

    expect(identity.calls).toEqual(['changePassword access-1 the old one the new one'])
    expect(JSON.stringify([...users.rows.values()])).not.toMatch(/the old one|the new one/)
  })

  it('send no code to a new email without the password of the account, nor for an account with no email', async () => {
    const { settings, caller, identity } = settingsOf()

    await expect(settings.requestEmailChange(caller, 'new@example.com', 'a guess')).rejects.toMatchObject({
      reason: 'current_password_refused'
    })
    await expect(
      settings.requestEmailChange({ ...caller, user: { ...caller.user, email: null } }, 'new@example.com', PASSWORD)
    ).rejects.toMatchObject({ reason: 'current_password_refused' })
    expect(identity.calls).toEqual([])
  })

  it('are refused by a session that has ended, before any call to the provider', async () => {
    const { settings, caller, identity, endSession } = settingsOf()
    endSession()

    await expect(settings.requestEmailChange(caller, 'new@example.com', PASSWORD)).rejects.toThrow(SessionEnded)
    await expect(settings.changePassword({ ...caller, secret: undefined }, 'a', 'b')).rejects.toThrow(SessionEnded)
    expect(identity.calls).toEqual([])
  })
})

describe("the user's avatar", () => {
  it('is kept first, then its key is written, then the file before is deleted; the key is never an address', async () => {
    const { settings, caller, users, files } = settingsOf({ ...ann, avatarKey: OLD_KEY })
    files.files.set(OLD_KEY, { bytes: JPEG, contentType: 'image/jpeg' })

    const changed = await settings.setAvatar(caller, JPEG_BASE64)

    expect(changed.avatarKey).toMatch(new RegExp(`^avatars/${UUID.source}\\.jpg$`))
    expect(users.rows.get(ann.id)?.avatarKey).toBe(changed.avatarKey)
    expect(files.calls).toEqual([`put ${changed.avatarKey as string}`, `delete ${OLD_KEY}`])
    expect(files.files.get(changed.avatarKey as string)).toEqual({ bytes: JPEG, contentType: 'image/jpeg' })
    expect([...files.files.keys()]).toEqual([changed.avatarKey])
    expect(JSON.stringify([...users.rows.values()])).not.toMatch(/https?:|\/api\//)
  })

  it('takes a new key each time', async () => {
    const { settings, caller } = settingsOf()

    const first = await settings.setAvatar(caller, JPEG_BASE64)
    const second = await settings.setAvatar({ ...caller, user: first }, JPEG_BASE64)

    expect(second.avatarKey).not.toBe(first.avatarKey)
  })

  it('is refused when it is not a JPEG, or the storage gives no answer, with nothing changed', async () => {
    const { settings, caller, users, files } = settingsOf()

    await expect(settings.setAvatar(caller, Buffer.from('not a picture').toString('base64'))).rejects.toThrow(
      ImageRefused
    )
    expect(files.calls).toEqual([])
    files.failing.add('put')
    await expect(settings.setAvatar(caller, JPEG_BASE64)).rejects.toThrow(FileStorageUnavailable)
    expect(users.rows.get(ann.id)?.avatarKey).toBeNull()
  })

  it('stays kept when the file before it could not be deleted, which is logged and nothing more', async () => {
    const { settings, caller, files, warnings } = settingsOf({ ...ann, avatarKey: OLD_KEY })
    files.failing.add('delete')

    const changed = await settings.setAvatar(caller, JPEG_BASE64)
    const removed = await settings.removeAvatar({ ...caller, user: changed })

    expect(changed.avatarKey).not.toBeNull()
    expect(removed.avatarKey).toBeNull()
    expect(warnings).toEqual([
      expect.stringContaining(`was not deleted: FileStorageUnavailable: The file storage gave no answer`),
      expect.stringContaining('was not deleted')
    ])
  })

  it('is removed with its file, and removing none touches nothing', async () => {
    const { settings, caller, files, users } = settingsOf({ ...ann, avatarKey: OLD_KEY })

    expect(await settings.removeAvatar(caller)).toMatchObject({ avatarKey: null })
    expect(files.calls).toEqual([`delete ${OLD_KEY}`])
    expect(await settings.removeAvatar({ ...caller, user: users.rows.get(ann.id) as User })).toMatchObject({
      avatarKey: null
    })
    expect(files.calls).toHaveLength(1)
  })

  it('is read by its name, and a name that is no avatar is never looked for', async () => {
    const { settings, files } = settingsOf()
    const name = '22222222-2222-4222-8222-222222222222.jpg'
    files.files.set(`avatars/${name}`, { bytes: JPEG, contentType: 'image/jpeg' })

    expect(await settings.avatar(name)).toEqual(JPEG)
    expect(await settings.avatar('33333333-3333-4333-8333-333333333333.jpg')).toBeNull()
    expect(await settings.avatar('../secret')).toBeNull()
    expect(files.calls).toEqual([`get avatars/${name}`, 'get avatars/33333333-3333-4333-8333-333333333333.jpg'])
  })
})

describe('the answers of the settings', () => {
  it('tell the avatar by a path of the service, and nothing without one', () => {
    expect(accountAnswerOf(ann)).toMatchObject({ name: null, avatarUrl: null })
    expect(accountAnswerOf({ ...ann, name: 'Ann', avatarKey: OLD_KEY })).toMatchObject({
      name: 'Ann',
      avatarUrl: `/api/files/${OLD_KEY}`
    })
  })

  it('turn each failure into its HTTP error, and let any other through', () => {
    const catches = (error: unknown): unknown => {
      try {
        return rethrowAccountError(error)
      } catch (thrown) {
        return thrown
      }
    }
    const other = new Error('the store is down')

    expect(catches(new ImageRefused())).toMatchObject({ status: 422, response: { code: 'image_refused' } })
    expect(catches(new FileStorageUnavailable('a timeout'))).toMatchObject({
      status: 503,
      response: { code: 'files_unavailable' }
    })
    expect(catches(new SessionEnded())).toMatchObject({ status: 401 })
    expect(catches(new IdentityRefused(IDENTITY_REFUSAL.CurrentPasswordRefused))).toMatchObject({
      status: 422,
      response: { code: 'current_password_refused' }
    })
    expect(catches(new IdentityRefused(IDENTITY_REFUSAL.EmailTaken))).toMatchObject({ status: 409 })
    expect(catches(other)).toBe(other)
  })
})

describe('the routes of the settings', () => {
  const request = { headers: { cookie: 'session=the-cookie' } }

  it('answer the account that changed, and what is sent where nothing is to tell', async () => {
    const { settings, caller } = settingsOf()
    const controller = new AccountController(settings)

    expect(controller.read(ann)).toMatchObject({ id: ann.id })
    expect(await controller.update(ann, request, { name: 'Ann' })).toMatchObject({ name: 'Ann' })
    expect(await controller.changeEmail(ann, request, { email: 'new@example.com', password: PASSWORD })).toEqual({
      sent: true
    })
    expect(await controller.confirmEmailChange(ann, request, { code: '123456' })).toMatchObject({
      email: 'new@example.com'
    })
    expect(await controller.changePassword(ann, request, { currentPassword: 'a', newPassword: 'b' })).toEqual({
      changed: true
    })
    const withAvatar = await controller.setAvatar(ann, request, { image: JPEG_BASE64 })
    expect(withAvatar.avatarUrl).toMatch(new RegExp(`^/api/files/avatars/${UUID.source}\\.jpg$`))
    expect(await controller.removeAvatar({ ...ann, avatarKey: OLD_KEY }, request)).toMatchObject({ avatarUrl: null })
    expect(caller.secret).toBe('the-cookie')
  })

  it('turn the failure of a use case into its HTTP error, a session that ended included', async () => {
    const { settings, identity } = settingsOf()
    const controller = new AccountController(settings)

    identity.failure = new IdentityRefused(IDENTITY_REFUSAL.CurrentPasswordRefused)
    await expect(
      controller.changePassword(ann, request, { currentPassword: 'a', newPassword: 'b' })
    ).rejects.toMatchObject({
      status: 422
    })
    await expect(controller.setAvatar(ann, request, { image: 'AAAA' })).rejects.toMatchObject({ status: 422 })
    await expect(
      controller.changeEmail(ann, { headers: {} }, { email: 'a@example.com', password: PASSWORD })
    ).rejects.toMatchObject({
      status: 401
    })
  })

  it('serve an avatar with the headers of a file that never changes, and 404 for the rest', async () => {
    const { settings, files } = settingsOf()
    const name = '22222222-2222-4222-8222-222222222222.jpg'
    files.files.set(`avatars/${name}`, { bytes: JPEG, contentType: 'image/jpeg' })
    const headers: Record<string, string> = {}
    const response = { setHeader: (header: string, value: string): void => void (headers[header] = value) }
    const controller = new FilesController(settings)

    const served = await controller.avatar(name, response)
    expect(served.getHeaders()).toEqual({ type: 'image/jpeg', disposition: undefined, length: JPEG.length })
    expect(Buffer.concat((await served.getStream().toArray()) as Buffer[])).toEqual(JPEG)
    expect(headers).toEqual({
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'"
    })

    const missing: Record<string, string> = {}
    await expect(
      controller.avatar('33333333-3333-4333-8333-333333333333.jpg', {
        setHeader: (header, value) => void (missing[header] = value)
      })
    ).rejects.toMatchObject({ status: 404 })
    await expect(controller.avatar('..', response)).rejects.toMatchObject({ status: 404 })
    expect(missing).toEqual({})
    files.failing.add('get')
    await expect(controller.avatar(name, response)).rejects.toMatchObject({
      status: 503,
      response: { code: 'files_unavailable' }
    })
  })
})

describe('the file storage of the environment', () => {
  const bucket = {
    FILES_ENDPOINT: 'http://localhost:9',
    FILES_REGION: 'eu-milan-1',
    FILES_BUCKET: 'avatars',
    FILES_ACCESS_KEY_ID: 'key',
    FILES_SECRET_ACCESS_KEY: 'secret'
  }

  it('keeps nothing when none of it is set, and says so to whoever asks', async () => {
    const files = createFileStorage(NO_FILES)

    await expect(files.put('a', JPEG, 'image/jpeg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.get('a')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.delete('a')).rejects.toThrow(FileStorageUnavailable)
  })

  it('takes an address of the storage or nothing, and no other value', () => {
    const { FILES_ENDPOINT: endpoint } = fileStorageEnvironment

    expect(
      [undefined, '', 'https://example.com', 'a bucket'].map((value) => endpoint.safeParse(value).success)
    ).toEqual([true, true, true, false])
    expect(z.object(fileStorageEnvironment).parse({})).toEqual(NO_FILES)
  })

  it('names what is missing when only a part is set, and takes a whole one', () => {
    expect(() => createFileStorage({ ...bucket, FILES_BUCKET: '', FILES_SECRET_ACCESS_KEY: '' })).toThrow(
      new ConfigurationError([
        'FILES_BUCKET: needed with the other values of the file storage',
        'FILES_SECRET_ACCESS_KEY: needed with the other values of the file storage'
      ])
    )
    expect(createFileStorage(bucket)).toBeDefined()
  })

  it('leaves the own calls of a signed-in person to a provider that is there', async () => {
    const { own } = createIdentity(NO_IDENTITY)

    for (const call of [
      own.setLanguage('token', 'en'),
      own.requestEmailChange('token', 'a@example.com'),
      own.confirmEmailChange('token', '123456'),
      own.changePassword('token', 'a', 'b')
    ]) {
      await expect(call).rejects.toThrow(IdentityUnavailable)
    }
  })
})
