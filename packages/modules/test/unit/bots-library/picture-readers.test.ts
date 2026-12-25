import { PICTURE_ACCESS } from '../../../src/bot-images/index.js'
import {
  type ImageViewer,
  type PictureStore,
  PictureReaders,
  VISITOR
} from '../../../src/bots-library/application/picture-readers.js'

const KEY = 'bot-images/11111111-1111-4111-8111-111111111111.jpg'
const OWNER: ImageViewer = { userId: 'owner', reviewsLibrary: false }

/** The store of one picture: whether it is open, and the viewers that may read it though it is not. */
class MemoryPictureStore implements PictureStore {
  open = false
  readonly readers: ImageViewer[] = []

  isOpen(): Promise<boolean> {
    return Promise.resolve(this.open)
  }

  isReadBy(_key: string, viewer: ImageViewer): Promise<boolean> {
    return Promise.resolve(this.readers.includes(viewer))
  }
}

describe('who may read a picture of a bot (I-194)', () => {
  it('gives it to everyone while it is open, and does not look for who asks', async () => {
    const store = new MemoryPictureStore()
    store.open = true
    let asked = 0

    const access = await new PictureReaders(store).accessOf(KEY, () => {
      asked += 1
      return Promise.resolve(VISITOR)
    })

    expect(access).toBe(PICTURE_ACCESS.Everyone)
    expect(asked).toBe(0)
  })

  it('gives a picture that is not open to the viewers that the store lets in, and to nobody else', async () => {
    const store = new MemoryPictureStore()
    store.readers.push(OWNER)
    const readers = new PictureReaders(store)

    expect(await readers.accessOf(KEY, () => Promise.resolve(OWNER))).toBe(PICTURE_ACCESS.Some)
    expect(await readers.accessOf(KEY, () => Promise.resolve(VISITOR))).toBeNull()
    expect(await readers.accessOf(KEY, () => Promise.resolve({ userId: 'other', reviewsLibrary: false }))).toBeNull()
  })
})
