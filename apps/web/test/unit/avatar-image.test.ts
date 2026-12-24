import {
  AVATAR_QUALITY,
  AVATAR_SIDE,
  avatarImageOf,
  centredCrop,
  centredSquare,
  COVER_HEIGHT,
  COVER_WIDTH,
  coverImageOf,
  NotAnImage
} from '../../src/lib/avatar/avatar-image'

describe('the square of a picture', () => {
  it.each([
    [1000, 600, { x: 200, y: 0, side: 600 }],
    [600, 1000, { x: 0, y: 200, side: 600 }],
    [300, 300, { x: 0, y: 0, side: 300 }],
    [101, 50, { x: 26, y: 0, side: 50 }]
  ])('is the largest one in the middle of %i by %i', (width, height, square) => {
    expect(centredSquare(width, height)).toEqual(square)
  })
})

/** What the page's canvas would do, written down: jsdom has no canvas. */
interface Drawn {
  readonly fills: string[]
  readonly images: number[][]
  readonly saved: { type: string; quality: number }[]
  size: number[]
}

function stubCanvas(options: { context?: boolean; blob?: boolean; bytes?: (quality: number) => number } = {}): Drawn {
  const drawn: Drawn = { fills: [], images: [], saved: [], size: [] }
  const context = {
    set fillStyle(color: string) {
      drawn.fills.push(color)
    },
    fillRect: (...area: number[]) => drawn.fills.push(`rect ${area.join(' ')}`),
    drawImage: (_bitmap: unknown, ...area: number[]) => drawn.images.push(area)
  }
  const canvas = {
    set width(value: number) {
      drawn.size[0] = value
    },
    set height(value: number) {
      drawn.size[1] = value
    },
    getContext: () => (options.context === false ? null : context),
    toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
      drawn.saved.push({ type, quality })
      done(
        options.blob === false
          ? null
          : new Blob([options.bytes ? 'x'.repeat(options.bytes(quality)) : 'JPEG!'], { type })
      )
    }
  }
  jest.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement)
  return drawn
}

/** jsdom has no `createImageBitmap`: the browser's own is replaced by what a test says it gives. */
function stubBitmap(make: () => Promise<unknown>): void {
  Object.defineProperty(globalThis, 'createImageBitmap', { value: make, configurable: true, writable: true })
}

describe('the avatar made of a chosen file', () => {
  const closed: boolean[] = []

  beforeEach(() => {
    closed.length = 0
    stubBitmap(() => Promise.resolve({ width: 1000, height: 600, close: () => void closed.push(true) }))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is a JPEG of a centred square on a white ground, in base64, and the picture is let go', async () => {
    const drawn = stubCanvas()

    const image = await avatarImageOf(new Blob(['a photo']))

    expect(Buffer.from(image, 'base64').toString()).toBe('JPEG!')
    expect(drawn.size).toEqual([AVATAR_SIDE, AVATAR_SIDE])
    expect(drawn.fills).toEqual(['#ffffff', `rect 0 0 ${String(AVATAR_SIDE)} ${String(AVATAR_SIDE)}`])
    expect(drawn.images).toEqual([[200, 0, 600, 600, 0, 0, AVATAR_SIDE, AVATAR_SIDE]])
    expect(drawn.saved).toEqual([{ type: 'image/jpeg', quality: AVATAR_QUALITY }])
    expect(closed).toEqual([true])
  })

  it('is refused when the browser cannot read the file', async () => {
    stubBitmap(() => Promise.reject(new Error('not an image')))

    await expect(avatarImageOf(new Blob(['text']))).rejects.toThrow(NotAnImage)
  })

  it.each([
    ['has no canvas to draw on', { context: false }],
    ['cannot make a JPEG of it', { blob: false }]
  ])('is refused when the browser %s, and the picture is let go', async (_why, options) => {
    stubCanvas(options)

    await expect(avatarImageOf(new Blob(['a photo']))).rejects.toThrow(NotAnImage)
    expect(closed).toEqual([true])
  })

  it('is refused when the made JPEG cannot be read', async () => {
    stubCanvas()
    jest.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)
    })

    await expect(avatarImageOf(new Blob(['a photo']))).rejects.toThrow(NotAnImage)
  })
})

describe('the part of a picture that fills a cover', () => {
  it.each([
    [1000, 1000, { x: 0, y: 300, width: 1000, height: 400 }],
    [1440, 576, { x: 0, y: 0, width: 1440, height: 576 }],
    [720, 1280, { x: 0, y: 496, width: 720, height: 288 }],
    [300, 300, { x: 0, y: 90, width: 300, height: 120 }]
  ])('is the widest strip of the shape of %i by %i that it holds, in the middle', (width, height, part) => {
    expect(centredCrop(width, height, COVER_WIDTH, COVER_HEIGHT)).toEqual(part)
  })
})

describe('the cover made of a chosen file (task 25.2)', () => {
  const closed: boolean[] = []

  beforeEach(() => {
    closed.length = 0
    stubBitmap(() => Promise.resolve({ width: 1000, height: 1000, close: () => void closed.push(true) }))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is a JPEG of the middle of the picture, drawn at the size of a cover, and the picture is let go', async () => {
    const drawn = stubCanvas()

    const image = await coverImageOf(new Blob(['a photo']))

    expect(Buffer.from(image, 'base64').toString()).toBe('JPEG!')
    expect(drawn.size).toEqual([COVER_WIDTH, COVER_HEIGHT])
    expect(drawn.images).toEqual([[0, 300, 1000, 400, 0, 0, COVER_WIDTH, COVER_HEIGHT]])
    expect(drawn.saved).toEqual([{ type: 'image/jpeg', quality: AVATAR_QUALITY }])
    expect(closed).toEqual([true])
  })

  it('is made again at a lower quality until it is no larger than the API takes', async () => {
    const drawn = stubCanvas({ bytes: (quality) => (quality > 0.6 ? 90_000 : 30_000) })

    await coverImageOf(new Blob(['a noisy photo']))

    expect(drawn.saved.map(({ quality }) => quality)).toEqual([AVATAR_QUALITY, 0.7, 0.55])
  })

  it('is the last try when none is small enough, which the API then refuses', async () => {
    const drawn = stubCanvas({ bytes: () => 90_000 })

    await coverImageOf(new Blob(['a photo']))

    expect(drawn.saved).toHaveLength(4)
  })

  it('is refused when the file is no picture, or the browser makes no JPEG of it', async () => {
    stubBitmap(() => Promise.reject(new Error('not an image')))
    await expect(coverImageOf(new Blob(['text']))).rejects.toThrow(NotAnImage)

    stubBitmap(() => Promise.resolve({ width: 10, height: 10, close: () => void closed.push(true) }))
    stubCanvas({ blob: false })
    await expect(coverImageOf(new Blob(['a photo']))).rejects.toThrow(NotAnImage)
  })
})
