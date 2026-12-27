import {
  openVideo,
  PosterRefused,
  posterOf,
  UploadStopped,
  uploadVideoFile,
  VIDEO_PROBLEM,
  VideoRefused
} from '../../src/lib/site/intro-video-file'

/** A `<video>` of the browser as far as the page uses it: it loads, seeks and tells its size when the test says. */
class FakeVideo extends EventTarget {
  static next: FakeVideo | null = null
  duration = 30
  videoWidth = 1920
  videoHeight = 1080
  muted = false
  playsInline = false
  preload = ''
  canPlay = 'maybe'
  loadsAs: 'loadeddata' | 'error' | 'nothing' = 'loadeddata'
  seeksAs: 'seeked' | 'error' = 'seeked'
  onSeekToEnd: ((video: FakeVideo) => void) | null = null
  sought: number[] = []
  removed = false
  private at = 0

  canPlayType(): string {
    return this.canPlay
  }

  set src(_address: string) {
    if (this.loadsAs !== 'nothing') queueMicrotask(() => this.dispatchEvent(new Event(this.loadsAs)))
  }

  get currentTime(): number {
    return this.at
  }

  set currentTime(second: number) {
    this.at = second
    this.sought.push(second)
    if (second === Number.MAX_SAFE_INTEGER) this.onSeekToEnd?.(this)
    else queueMicrotask(() => this.dispatchEvent(new Event(this.seeksAs)))
  }

  removeAttribute(): void {
    this.removed = true
  }

  load(): void {
    return undefined
  }
}

/** A canvas whose JPEGs have the sizes that the test lists, one for each quality that is tried. */
class FakeCanvas {
  static sizes: number[] = []
  /** With no size listed, a canvas gives a small JPEG, unless the test wants none. */
  static strict = false
  static hasContext = true
  static drawn: number[][] = []
  width = 0
  height = 0

  getContext(): object | null {
    if (!FakeCanvas.hasContext) return null
    return {
      fillStyle: '',
      fillRect: () => undefined,
      drawImage: (_source: unknown, _x: number, _y: number, width: number, height: number) => {
        FakeCanvas.drawn.push([width, height])
      }
    }
  }

  toBlob(done: (blob: Blob | null) => void, type: string): void {
    const size = FakeCanvas.sizes.shift() ?? (FakeCanvas.strict ? undefined : 100)
    done(size === undefined ? null : new Blob([new Uint8Array(size)], { type }))
  }
}

// eslint-disable-next-line @typescript-eslint/no-deprecated -- the overload by a tag's name is the one that the page calls
const originalCreate = document.createElement.bind(document)

beforeEach(() => {
  FakeVideo.next = null
  FakeCanvas.sizes = []
  FakeCanvas.strict = false
  FakeCanvas.hasContext = true
  FakeCanvas.drawn = []
  URL.createObjectURL = jest.fn(() => 'blob:video')
  URL.revokeObjectURL = jest.fn()
  jest.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag === 'video') {
      const video = FakeVideo.next ?? new FakeVideo()
      FakeVideo.next = video
      return video
    }
    if (tag === 'canvas') return new FakeCanvas()
    return originalCreate(tag)
  }) as typeof document.createElement) // eslint-disable-line @typescript-eslint/no-deprecated
})

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

const mp4 = (size = 10): File => {
  const file = new File(['x'], 'launch.mp4', { type: 'video/mp4' })
  Object.defineProperty(file, 'size', { value: size })
  return file
}
const video = (changes: Partial<FakeVideo> = {}): FakeVideo => {
  const made = new FakeVideo()
  Object.assign(made, changes)
  FakeVideo.next = made
  return made
}
const refusedWith = async (file: File): Promise<unknown> =>
  openVideo(file).then(
    () => null,
    (error: unknown) => (error instanceof VideoRefused ? error.problem : error)
  )

describe('opening a video in the page (I-166)', () => {
  it('refuses a file that is no MP4 or WebM, one that is too large, and one that the browser cannot play', async () => {
    expect(await refusedWith(new File(['x'], 'a.mov', { type: 'video/quicktime' }))).toBe(VIDEO_PROBLEM.WrongType)
    expect(await refusedWith(new File(['x'], 'a', { type: 'constructor' }))).toBe(VIDEO_PROBLEM.WrongType)
    expect(await refusedWith(mp4(100 * 1024 * 1024 + 1))).toBe(VIDEO_PROBLEM.TooLarge)
    video({ canPlay: '' })
    expect(await refusedWith(mp4())).toBe(VIDEO_PROBLEM.NotPlayable)
    video({ loadsAs: 'error' })
    expect(await refusedWith(mp4())).toBe(VIDEO_PROBLEM.NotPlayable)
    // eslint-disable-next-line @typescript-eslint/unbound-method -- a mock of the page's own function
    expect(URL.revokeObjectURL).toHaveBeenCalled()
  })

  it('refuses a video with no picture, one of no length, and one longer than an hour', async () => {
    video({ videoWidth: 0 })
    expect(await refusedWith(mp4())).toBe(VIDEO_PROBLEM.NotPlayable)
    video({ duration: Number.NaN })
    expect(await refusedWith(mp4())).toBe(VIDEO_PROBLEM.NotPlayable)
    video({ duration: 0.2 })
    expect(await refusedWith(mp4())).toBe(VIDEO_PROBLEM.NotPlayable)
    video({ duration: 3601 })
    expect(await refusedWith(mp4())).toBe(VIDEO_PROBLEM.TooLong)
  })

  it('reads the length and draws the frame that is asked for, scaled to the width of a poster', async () => {
    video({ duration: 29.6 })

    const opened = await openVideo(mp4())
    const frame = await opened.frameAt(5)

    expect(opened.seconds).toBe(30)
    expect(frame.type).toBe('image/jpeg')
    expect(FakeVideo.next?.sought).toEqual([5])
    expect(FakeCanvas.drawn).toEqual([[1280, 720]])
    await opened.frameAt(-4)
    await opened.frameAt(99)
    expect(FakeVideo.next?.sought).toEqual([5, 0, 29.6])
    opened.close()
    expect(FakeVideo.next?.removed).toBe(true)
  })

  it('reads the width and the height of the video as its shape, whole as the player has them, and none where they are outside what a shape may be (I-229)', async () => {
    video({ videoWidth: 1080, videoHeight: 1920 })
    expect((await openVideo(mp4())).shape).toEqual({ width: 1080, height: 1920 })

    video({ videoWidth: 1080, videoHeight: 1080 })
    expect((await openVideo(mp4())).shape).toEqual({ width: 1080, height: 1080 })

    video({ videoWidth: 12000, videoHeight: 100 })
    expect((await openVideo(mp4())).shape).toBeNull()
  })

  it('finds out the length of a recording that has none in its header, by seeking to its end', async () => {
    video({
      duration: Infinity,
      onSeekToEnd: (made) => {
        made.duration = 12
        queueMicrotask(() => made.dispatchEvent(new Event('durationchange')))
      }
    })

    expect((await openVideo(mp4())).seconds).toBe(12)
  })

  it('refuses a recording whose length never comes', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] })
    video({ duration: Infinity })

    const opening = refusedWith(mp4())
    await jest.advanceTimersByTimeAsync(0)
    await jest.advanceTimersByTimeAsync(6000)

    expect(await opening).toBe(VIDEO_PROBLEM.NotPlayable)
  })

  it('tries a smaller poster until it is small enough, and refuses a frame that stays too large or cannot be drawn', async () => {
    video()
    const opened = await openVideo(mp4())
    FakeCanvas.strict = true
    FakeCanvas.sizes = [900 * 1024, 700 * 1024, 100]
    expect((await opened.frameAt(1)).size).toBe(100)

    FakeCanvas.sizes = [900 * 1024, 900 * 1024, 900 * 1024, 900 * 1024]
    await expect(opened.frameAt(1)).rejects.toThrow(PosterRefused)
    FakeCanvas.sizes = []
    await expect(opened.frameAt(1)).rejects.toThrow(PosterRefused)
    FakeCanvas.hasContext = false
    await expect(opened.frameAt(1)).rejects.toThrow(PosterRefused)
  })

  it('refuses a frame that the player cannot seek to', async () => {
    video({ seeksAs: 'error' })
    const opened = await openVideo(mp4())

    await expect(opened.frameAt(1)).rejects.toThrow(VideoRefused)
  })
})

describe('a picture of the admin’s own as a poster (I-166)', () => {
  const close = jest.fn()

  it('is scaled down to the width of a poster and never up, as a JPEG', async () => {
    globalThis.createImageBitmap = jest.fn(() => Promise.resolve({ width: 3000, height: 1500, close } as ImageBitmap))
    expect((await posterOf(new File(['x'], 'p.png', { type: 'image/png' }))).type).toBe('image/jpeg')
    globalThis.createImageBitmap = jest.fn(() => Promise.resolve({ width: 640, height: 360, close } as ImageBitmap))
    await posterOf(new File(['x'], 'p.png', { type: 'image/png' }))

    expect(FakeCanvas.drawn).toEqual([
      [1280, 640],
      [640, 360]
    ])
    expect(close).toHaveBeenCalledTimes(2)
  })

  it('is refused when the browser cannot read it', async () => {
    globalThis.createImageBitmap = jest.fn(() => Promise.reject(new Error('no')))

    await expect(posterOf(new File(['x'], 'p.txt', { type: 'text/plain' }))).rejects.toThrow(PosterRefused)
  })
})

/** The request of the page as far as an upload uses it. */
class FakeRequest {
  static last: FakeRequest | null = null
  static answer: { status: number; text: string } | 'error' | 'wait' = {
    status: 200,
    text: '{"key":"site-videos/k.mp4","bytes":3}'
  }
  headers: Record<string, string> = {}
  status = 0
  responseText = ''
  upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
    onprogress: null
  }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  opened: [string, string] | null = null
  sent: unknown = null
  aborted = false

  constructor() {
    FakeRequest.last = this
  }

  open(method: string, path: string): void {
    this.opened = [method, path]
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value
  }

  send(body: unknown): void {
    this.sent = body
    this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 })
    queueMicrotask(() => {
      const answer = FakeRequest.answer
      if (answer === 'wait') return
      if (answer === 'error') this.onerror?.()
      else {
        this.status = answer.status
        this.responseText = answer.text
        this.onload?.()
      }
    })
  }

  abort(): void {
    this.aborted = true
    this.onabort?.()
  }
}

describe('sending a file of a video (I-166)', () => {
  beforeEach(() => {
    FakeRequest.answer = { status: 200, text: '{"key":"site-videos/k.mp4","bytes":3}' }
    globalThis.XMLHttpRequest = FakeRequest as unknown as typeof XMLHttpRequest
  })

  it('sends the file as the body with its type, tells the progress, and answers the key that was kept', async () => {
    const progress: number[] = []
    const blob = new Blob(['abc'], { type: 'video/mp4' })

    const outcome = await uploadVideoFile('video', blob, (done) => progress.push(done), new AbortController().signal)

    expect(outcome).toEqual({ file: { key: 'site-videos/k.mp4', bytes: 3 } })
    expect(FakeRequest.last?.opened).toEqual(['POST', '/api/admin/site-content/video-files/video'])
    expect(FakeRequest.last?.headers['content-type']).toBe('video/mp4')
    expect(FakeRequest.last?.sent).toBe(blob)
    expect(progress).toEqual([0.25])
  })

  it('answers the reason that the API refused with, whatever its words, and a network that is down', async () => {
    const blob = new Blob(['abc'], { type: 'image/jpeg' })
    const signal = new AbortController().signal
    FakeRequest.answer = { status: 413, text: '{"code":"file_too_large","message":"x"}' }
    expect(await uploadVideoFile('poster', blob, () => undefined, signal)).toEqual({ failure: 'file_too_large' })
    FakeRequest.answer = { status: 502, text: '<html>bad gateway</html>' }
    expect(await uploadVideoFile('poster', blob, () => undefined, signal)).toEqual({ failure: 'internal' })
    FakeRequest.answer = { status: 200, text: '{"unexpected":true}' }
    expect(await uploadVideoFile('poster', blob, () => undefined, signal)).toEqual({ failure: 'internal' })
    FakeRequest.answer = 'error'
    expect(await uploadVideoFile('poster', blob, () => undefined, signal)).toEqual({ failure: 'network' })
  })

  it('stops when the admin stops it, and sends nothing when it was stopped before', async () => {
    FakeRequest.answer = 'wait'
    const stop = new AbortController()
    const sending = uploadVideoFile('video', new Blob(['abc'], { type: 'video/mp4' }), () => undefined, stop.signal)

    stop.abort()

    await expect(sending).rejects.toThrow(UploadStopped)
    expect(FakeRequest.last?.aborted).toBe(true)

    const before = new AbortController()
    before.abort()
    FakeRequest.last = null
    await expect(
      uploadVideoFile('video', new Blob(['abc'], { type: 'video/mp4' }), () => undefined, before.signal)
    ).rejects.toThrow(UploadStopped)
    expect(FakeRequest.last).not.toBeNull()
    expect((FakeRequest.last as FakeRequest | null)?.sent).toBeNull()
  })
})
