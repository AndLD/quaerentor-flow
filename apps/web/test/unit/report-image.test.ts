import { reportImageOf, REPORT_IMAGE_SIDE } from '../../src/lib/avatar/avatar-image'

/** What the page's canvas would do, written down: jsdom has no canvas. */
function stubCanvas(bytes: (quality: number) => number): { size: number[]; images: number[][]; saved: number[] } {
  const drawn = { size: [0, 0], images: [] as number[][], saved: [] as number[] }
  const context = {
    fillStyle: '',
    fillRect: () => undefined,
    drawImage: (_bitmap: unknown, ...area: number[]) => drawn.images.push(area)
  }
  const canvas = {
    set width(value: number) {
      drawn.size[0] = value
    },
    set height(value: number) {
      drawn.size[1] = value
    },
    getContext: () => context,
    toBlob: (done: (blob: Blob | null) => void, type: string, quality: number) => {
      drawn.saved.push(quality)
      done(new Blob(['x'.repeat(bytes(quality))], { type }))
    }
  }
  jest.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement)
  return drawn
}

describe('the picture of a report made of a chosen file (task 18.2)', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('is the whole picture fitted to its longer side, in its proportions, as a JPEG in base64', async () => {
    Object.defineProperty(globalThis, 'createImageBitmap', {
      value: () => Promise.resolve({ width: 1600, height: 1000, close: () => undefined }),
      configurable: true,
      writable: true
    })
    const drawn = stubCanvas(() => 5)

    const image = await reportImageOf(new Blob(['a screenshot']))

    expect(Buffer.from(image, 'base64').toString()).toBe('xxxxx')
    expect(drawn.size).toEqual([REPORT_IMAGE_SIDE, 500])
    expect(drawn.images).toEqual([[0, 0, 1600, 1000, 0, 0, REPORT_IMAGE_SIDE, 500]])
  })

  it('is saved at the first quality that fits the most bytes the API keeps', async () => {
    Object.defineProperty(globalThis, 'createImageBitmap', {
      value: () => Promise.resolve({ width: 400, height: 300, close: () => undefined }),
      configurable: true,
      writable: true
    })
    const drawn = stubCanvas((quality) => (quality > 0.6 ? 100_000 : 1000))

    await reportImageOf(new Blob(['a screenshot']))

    expect(drawn.saved).toEqual([0.85, 0.7, 0.55])
    expect(drawn.size).toEqual([400, 300])
  })
})
