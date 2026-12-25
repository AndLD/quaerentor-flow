import { BOT_IMAGE_SLOT, type BotImageSlot } from '@quaerentor/contracts'
import { FileStorageUnavailable } from '../../../src/accounts/application/file-storage.js'
import { ImageRefused } from '../../../src/accounts/index.js'
import type { BotImageKeys, BotImageStore } from '../../../src/bot-images/application/bot-image-store.js'
import { BotImages, PICTURE_ACCESS, type PictureAccess } from '../../../src/bot-images/application/bot-images.js'
import { MemoryFiles } from '../../support/accounts/memory-files.js'

const at = new Date('2026-12-24T10:00:00Z')
const USER = '00000000-0000-4000-8000-00000000000a'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const JPEG_BASE64 = JPEG.toString('base64')
const FIRST = '11111111-1111-4111-8111-111111111111'
const SECOND = '22222222-2222-4222-8222-222222222222'
const IDS = [FIRST, SECOND]

/** The keys of one bot of the user, in memory. */
class MemoryImageStore implements BotImageStore {
  keys: BotImageKeys = { image: null, cover: null }
  coverColor: string | null = 'blue'
  bot = true
  /** The keys that a snapshot of the bots library shows (I-199). */
  readonly shown = new Set<string>()

  keysOf(userId: string, botId: string): Promise<BotImageKeys | null> {
    return Promise.resolve(this.bot && userId === USER && botId === BOT ? this.keys : null)
  }

  setKey(_botId: string, slot: BotImageSlot, key: string | null): Promise<void> {
    this.keys = { ...this.keys, [slot]: key }
    if (slot === BOT_IMAGE_SLOT.Cover && key !== null) this.coverColor = null
    return Promise.resolve()
  }

  clear(): Promise<readonly string[]> {
    const before = this.keys
    this.keys = { image: null, cover: null }
    const keys = [before.image, before.cover, ...this.shown].filter((key) => key !== null)
    this.shown.clear()
    return Promise.resolve(keys)
  }

  unused(keys: readonly string[]): Promise<string[]> {
    const held = new Set([this.keys.image, this.keys.cover, ...this.shown])
    return Promise.resolve(keys.filter((key) => !held.has(key)))
  }
}

function imagesOf(): { images: BotImages; files: MemoryFiles; store: MemoryImageStore; warnings: string[] } {
  const files = new MemoryFiles()
  const store = new MemoryImageStore()
  const warnings: string[] = []
  const ids = [...IDS]
  const images = new BotImages(
    files,
    store,
    { now: () => at },
    { warn: (message) => void warnings.push(message) },
    () => ids.shift() ?? 'unused'
  )
  return { images, files, store, warnings }
}

describe('the pictures of a bot’s public profile (task 25.2)', () => {
  it('keeps a JPEG under a key of its folder, and deletes the file it replaces', async () => {
    const { images, files, store } = imagesOf()

    expect(await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)).toBe(true)
    expect(store.keys.image).toBe(`bot-images/${FIRST}.jpg`)
    expect(files.files.get(`bot-images/${FIRST}.jpg`)?.contentType).toBe('image/jpeg')

    expect(await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)).toBe(true)
    expect(store.keys.image).toBe(`bot-images/${SECOND}.jpg`)
    expect([...files.files.keys()]).toEqual([`bot-images/${SECOND}.jpg`])
  })

  it('keeps the file of a picture that was replaced for as long as a snapshot of the library shows it (I-199)', async () => {
    const { images, files, store } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    store.shown.add(`bot-images/${FIRST}.jpg`)

    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    expect([...files.files.keys()].sort()).toEqual([`bot-images/${FIRST}.jpg`, `bot-images/${SECOND}.jpg`])

    // The snapshot is updated: nothing shows the first picture now, and the next look deletes it
    store.shown.clear()
    await images.discardUnused([`bot-images/${FIRST}.jpg`])
    expect([...files.files.keys()]).toEqual([`bot-images/${SECOND}.jpg`])
  })

  it('keeps a file that the profile or a snapshot still shows when the library asks to delete it', async () => {
    const { images, files, store } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)

    await images.discardUnused([store.keys.image, null])

    expect(files.files.size).toBe(1)
  })

  it('takes a cover image in the place of a cover colour', async () => {
    const { images, store } = imagesOf()

    await images.set(USER, BOT, BOT_IMAGE_SLOT.Cover, JPEG_BASE64)

    expect(store.coverColor).toBeNull()
  })

  it('refuses what is not a JPEG of the size of an avatar, and keeps nothing', async () => {
    const { images, files, store } = imagesOf()

    for (const image of [
      Buffer.from('GIF89a').toString('base64'),
      Buffer.concat([JPEG, Buffer.alloc(64 * 1024)]).toString('base64')
    ]) {
      await expect(images.set(USER, BOT, BOT_IMAGE_SLOT.Image, image)).rejects.toThrow(ImageRefused)
    }
    expect(files.files.size).toBe(0)
    expect(store.keys).toEqual({ image: null, cover: null })
  })

  it('finds no bot of another user or a deleted one, and writes no file for it', async () => {
    const { images, files, store } = imagesOf()

    expect(await images.set('someone-else', BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)).toBe(false)
    store.bot = false
    expect(await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)).toBe(false)
    expect(await images.remove(USER, BOT, BOT_IMAGE_SLOT.Image)).toBe(false)
    expect(files.files.size).toBe(0)
  })

  it('keeps no key when the storage gives no answer, which is how an API with no storage answers', async () => {
    const { images, files, store } = imagesOf()
    files.failing.add('put')

    await expect(images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)).rejects.toThrow(FileStorageUnavailable)
    expect(store.keys.image).toBeNull()
  })

  it('removes a picture and its file, and a slot with none is already removed', async () => {
    const { images, files, store } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)

    expect(await images.remove(USER, BOT, BOT_IMAGE_SLOT.Cover)).toBe(true)
    expect(await images.remove(USER, BOT, BOT_IMAGE_SLOT.Image)).toBe(true)

    expect(store.keys.image).toBeNull()
    expect(files.files.size).toBe(0)
  })

  it('deletes the pictures of the snapshots of a bot that was deleted too', async () => {
    const { images, files, store } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    await files.put('bot-images/in-a-snapshot.jpg', JPEG, 'image/jpeg')
    store.shown.add('bot-images/in-a-snapshot.jpg')

    await images.discardOf(BOT)

    expect(files.files.size).toBe(0)
  })

  it('deletes both pictures of a bot that was deleted, and only tells of a file that stays', async () => {
    const { images, files, store, warnings } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Cover, JPEG_BASE64)
    files.failing.add('delete')

    await images.discardOf(BOT)

    expect(store.keys).toEqual({ image: null, cover: null })
    expect(warnings).toHaveLength(2)
    expect(files.files.size).toBe(2)
  })

  it('says whether the storage keeps files, and serves only a name that is an id and .jpg, and only as far as the access says', async () => {
    const { images, files } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    const asked: string[] = []
    const everyone = (key: string): Promise<PictureAccess> => {
      asked.push(key)
      return Promise.resolve(PICTURE_ACCESS.Everyone)
    }

    expect(images.available).toBe(true)
    expect(await images.file(`${FIRST}.jpg`, everyone)).toEqual({
      bytes: new Uint8Array(JPEG),
      access: PICTURE_ACCESS.Everyone
    })
    for (const name of ['', '..', '../avatars/x.jpg', 'x.jpg', `${FIRST}.png`]) {
      expect(await images.file(name, everyone)).toBeNull()
    }
    expect(files.calls.filter((call) => call.startsWith('get'))).toEqual([`get bot-images/${FIRST}.jpg`])
    expect(asked).toEqual([`bot-images/${FIRST}.jpg`])
  })

  it('says no file for a picture that the access lets in but the storage has not', async () => {
    const { images } = imagesOf()

    expect(await images.file(`${FIRST}.jpg`, () => Promise.resolve(PICTURE_ACCESS.Everyone))).toBeNull()
  })

  it('reads no file for a picture that the person may not read, and says how it may be read otherwise', async () => {
    const { images, files } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    files.calls.length = 0

    expect(await images.file(`${FIRST}.jpg`, () => Promise.resolve(null))).toBeNull()
    expect(files.calls).toEqual([])
    expect(await images.file(`${FIRST}.jpg`, () => Promise.resolve(PICTURE_ACCESS.Some))).toMatchObject({
      access: PICTURE_ACCESS.Some
    })
  })
})
