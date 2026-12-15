import {
  AVATAR_QUALITY,
  AVATAR_SIDE,
  avatarImageOf,
  centredSquare,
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

function stubCanvas(options: { context?: boolean; blob?: boolean } = {}): Drawn {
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
      done(options.blob === false ? null : new Blob(['JPEG!'], { type }))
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
