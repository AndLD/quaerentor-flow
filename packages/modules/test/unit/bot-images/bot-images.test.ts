import { NotFoundException } from '@nestjs/common'
import { BOT_IMAGE_SLOT, type BotImageSlot } from '@quaerentor/contracts'
import { FileStorageUnavailable } from '../../../src/accounts/application/file-storage.js'
import { ImageRefused } from '../../../src/accounts/index.js'
import type { BotImageKeys, BotImageStore } from '../../../src/bot-images/application/bot-image-store.js'
import { BotImages } from '../../../src/bot-images/application/bot-images.js'
import { BotImageFilesController } from '../../../src/bot-images/interfaces/bot-image-files.controller.js'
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

  keysOf(userId: string, botId: string): Promise<BotImageKeys | null> {
    return Promise.resolve(this.bot && userId === USER && botId === BOT ? this.keys : null)
  }

  setKey(_botId: string, slot: BotImageSlot, key: string | null): Promise<void> {
    this.keys = { ...this.keys, [slot]: key }
    if (slot === BOT_IMAGE_SLOT.Cover && key !== null) this.coverColor = null
    return Promise.resolve()
  }

  clear(): Promise<BotImageKeys> {
    const before = this.keys
    this.keys = { image: null, cover: null }
    return Promise.resolve(before)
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

  it('says whether the storage keeps files, and serves only a name that is an id and .jpg', async () => {
    const { images, files } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)

    expect(images.available).toBe(true)
    expect(await images.file(`${FIRST}.jpg`)).toEqual(new Uint8Array(JPEG))
    for (const name of ['', '..', '../avatars/x.jpg', 'x.jpg', `${FIRST}.png`])
      expect(await images.file(name)).toBeNull()
    expect(files.calls.filter((call) => call.startsWith('get'))).toEqual([`get bot-images/${FIRST}.jpg`])
  })
})

describe('the route of the pictures', () => {
  it('answers the bytes with the headers of an avatar, and 404 for a file that is not there', async () => {
    const { images } = imagesOf()
    await images.set(USER, BOT, BOT_IMAGE_SLOT.Image, JPEG_BASE64)
    const headers = new Map<string, string>()
    const controller = new BotImageFilesController(images)

    const file = await controller.read(`${FIRST}.jpg`, { setHeader: (name, value) => void headers.set(name, value) })

    expect(file.getHeaders().type).toBe('image/jpeg')
    expect(headers.get('cache-control')).toContain('immutable')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    await expect(controller.read('nothing.jpg', { setHeader: () => undefined })).rejects.toThrow(NotFoundException)
  })
})
