import { NotFoundException } from '@nestjs/common'
import { PERMISSION, type Permission, SESSION_COOKIE } from '@quaerentor/contracts'
import type { AccessControl } from '../../../src/access/index.js'
import { USER_ACCESS, type Sessions, type User } from '../../../src/accounts/index.js'
import { BotImages, PICTURE_ACCESS } from '../../../src/bot-images/index.js'
import {
  type ImageViewer,
  type PictureReaders,
  VISITOR
} from '../../../src/bots-library/application/picture-readers.js'
import { BotImageFilesController } from '../../../src/bots-library/interfaces/bot-image-files.controller.js'
import { MemoryFiles } from '../../support/accounts/memory-files.js'

const NAME = '11111111-1111-4111-8111-111111111111.jpg'
const SECRET = 'a-session'
const USER = '00000000-0000-4000-8000-00000000000a'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const ACTIVE_USER = { id: USER, access: USER_ACCESS.Active, eraseAt: null } as User
const request = { headers: { cookie: `${SESSION_COOKIE}=${SECRET}` } }

interface Options {
  /** What the store lets this viewer read of the one picture: nothing by default. */
  readonly access?: (viewer: ImageViewer) => 'everyone' | 'some' | null
  readonly user?: Partial<User> | null
  readonly permissions?: readonly Permission[]
  readonly secondFactor?: boolean
}

/** The controller over a file storage with one picture, and a rule that is given the viewer it was asked about. */
async function controllerOf(options: Options = {}): Promise<{
  controller: BotImageFilesController
  viewers: ImageViewer[]
  headers: Map<string, string>
  response: { setHeader(name: string, value: string): void }
}> {
  const files = new MemoryFiles()
  await files.put(`bot-images/${NAME}`, JPEG, 'image/jpeg')
  const images = new BotImages(files, {} as never, { now: () => new Date() }, { warn: () => undefined })
  const viewers: ImageViewer[] = []
  const readers = {
    accessOf: async (_key: string, viewer: () => Promise<ImageViewer>) => {
      const who = await viewer()
      viewers.push(who)
      return options.access?.(who) ?? null
    }
  } as unknown as PictureReaders as unknown as PictureReaders
  const sessions = {
    userOf: (secret: string | undefined) =>
      Promise.resolve(secret === SECRET && options.user !== null ? { ...ACTIVE_USER, ...options.user } : null),
    hasSecondFactor: () => Promise.resolve(options.secondFactor ?? true)
  } as unknown as Sessions
  const access = { permissionsOf: () => Promise.resolve(options.permissions ?? []) } as unknown as AccessControl
  const headers = new Map<string, string>()
  return {
    controller: new BotImageFilesController(images, readers, sessions, access),
    viewers,
    headers,
    response: { setHeader: (name, value) => void headers.set(name, value) }
  }
}

describe('the route of the pictures of the bots (I-194)', () => {
  it('answers the bytes to everyone for a minute while the picture is open, with the headers of a picture', async () => {
    const { controller, headers, response } = await controllerOf({ access: () => PICTURE_ACCESS.Everyone })

    const file = await controller.read(NAME, { headers: {} }, response)

    expect(file.getHeaders().type).toBe('image/jpeg')
    expect(headers.get('cache-control')).toBe('public, max-age=60')
    expect(headers.get('vary')).toBe('Cookie')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('content-security-policy')).toBe("default-src 'none'")
  })

  it('answers the owner and an admin for no cache, and 404 with none for a person who may not read the picture', async () => {
    const owner = await controllerOf({ access: ({ userId }) => (userId === USER ? PICTURE_ACCESS.Some : null) })
    await owner.controller.read(NAME, request, owner.response)
    expect(owner.headers.get('cache-control')).toBe('private, no-store')

    const visitor = await controllerOf({ access: ({ userId }) => (userId === USER ? PICTURE_ACCESS.Some : null) })
    await expect(Promise.resolve(visitor.controller.read(NAME, { headers: {} }, visitor.response))).rejects.toThrow(
      NotFoundException
    )
    expect(visitor.headers.get('cache-control')).toBe('no-store')
    await expect(
      Promise.resolve(visitor.controller.read('nothing.jpg', { headers: {} }, visitor.response))
    ).rejects.toThrow(NotFoundException)
  })

  it('sees a visitor where there is no session, an account that is not active or is being deleted, or no session of a user', async () => {
    for (const [options, headers] of [
      [{}, {}],
      [{ user: null }, request.headers],
      [{ user: { access: USER_ACCESS.Blocked } }, request.headers],
      [{ user: { access: USER_ACCESS.Waiting } }, request.headers],
      [{ user: { eraseAt: new Date() } }, request.headers]
    ] as const) {
      const { controller, viewers, response } = await controllerOf({
        ...options,
        permissions: [PERMISSION.BotsLibraryView]
      })

      await expect(Promise.resolve(controller.read(NAME, { headers }, response))).rejects.toThrow(NotFoundException)

      expect(viewers).toEqual([VISITOR])
    }
  })

  it('lets an admin see the pictures of the library only with the permission of its page and the second factor', async () => {
    const seen = async (options: Options): Promise<ImageViewer | undefined> => {
      const { controller, viewers, response } = await controllerOf(options)
      await Promise.resolve(controller.read(NAME, request, response)).catch(() => undefined)
      return viewers[0]
    }

    expect(await seen({})).toEqual({ userId: USER, reviewsLibrary: false })
    expect(await seen({ permissions: [PERMISSION.BotsLibraryView] })).toEqual({ userId: USER, reviewsLibrary: true })
    expect(await seen({ permissions: [PERMISSION.BotsLibraryManage] })).toEqual({ userId: USER, reviewsLibrary: true })
    expect(await seen({ permissions: [PERMISSION.BotsLibraryView], secondFactor: false })).toEqual({
      userId: USER,
      reviewsLibrary: false
    })
    expect(await seen({ permissions: [PERMISSION.WaitlistApprove] })).toEqual({ userId: USER, reviewsLibrary: false })
  })
})
