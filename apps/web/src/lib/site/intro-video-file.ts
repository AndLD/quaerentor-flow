import {
  LONGEST_INTRO_VIDEO_BYTES,
  LONGEST_INTRO_VIDEO_SECONDS,
  SITE_VIDEO_FILE_SPEC,
  siteVideoFileSchema,
  videoShapeSchema,
  type SiteVideoFile,
  type SiteVideoFileKind,
  type VideoShape
} from '@quaerentor/contracts'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'

// What the admin area does with a video before it is sent (I-166): the browser opens the file, so that a video it cannot play is refused at once with
// the reason, reads its length, draws the poster from a frame, and sends each file as the raw body of a request with its progress.

/** Why a file is not taken as a video, which the page tells in words. */
export const VIDEO_PROBLEM = {
  WrongType: 'wrongType',
  TooLarge: 'tooLarge',
  NotPlayable: 'notPlayable',
  TooLong: 'tooLong'
} as const

export type VideoProblem = (typeof VIDEO_PROBLEM)[keyof typeof VIDEO_PROBLEM]

export class VideoRefused extends Error {
  constructor(readonly problem: VideoProblem) {
    super(`The video is refused: ${problem}`)
    this.name = 'VideoRefused'
  }
}

/** The file is not a picture that the browser can read. */
export class PosterRefused extends Error {
  constructor() {
    super('The file is not a picture')
    this.name = 'PosterRefused'
  }
}

/** The upload was stopped by the admin. */
export class UploadStopped extends Error {
  constructor() {
    super('The upload was stopped')
    this.name = 'UploadStopped'
  }
}

/** A video the browser has opened: its length, its shape, and a way to draw the frame at a second of it. */
export interface OpenedVideo {
  readonly seconds: number
  /** Its width and height in pixels, as the player reads them; none for a video whose sides are outside what a shape may be (the figure is wide then). */
  readonly shape: VideoShape | null
  frameAt(second: number): Promise<Blob>
  close(): void
}

/** The width of a poster, in pixels: wide enough for the biggest place it is shown, small enough for a file of some tens of kilobytes. */
const POSTER_WIDTH = 1280
const POSTER_QUALITIES = [0.85, 0.7, 0.55, 0.4] as const
const POSTER_TYPE = 'image/jpeg'

/** How long a video with no length in its header is given to tell it, in milliseconds. */
const UNKNOWN_LENGTH_WAIT_MS = 5000

function once(target: EventTarget, done: string, failed: string): Promise<void> {
  return new Promise((resolve, reject) => {
    target.addEventListener(
      done,
      () => {
        resolve()
      },
      { once: true }
    )
    target.addEventListener(
      failed,
      () => {
        reject(new VideoRefused(VIDEO_PROBLEM.NotPlayable))
      },
      { once: true }
    )
  })
}

/** A canvas of the frame, as a JPEG that the API takes: the best quality that makes a file of at most the size a poster may be. */
async function jpegOf(draw: (context: CanvasRenderingContext2D) => void, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context === null) throw new PosterRefused()
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  draw(context)
  const longest = SITE_VIDEO_FILE_SPEC.poster.longest
  for (const quality of POSTER_QUALITIES) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, POSTER_TYPE, quality)
    })
    if (blob !== null && blob.size <= longest) return blob
  }
  throw new PosterRefused()
}

/** A picture of the admin's own as a poster: scaled to the width of a poster, never larger, as a JPEG. */
export async function posterOf(picture: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(picture)
  } catch {
    throw new PosterRefused()
  }
  const width = Math.min(bitmap.width, POSTER_WIDTH)
  const height = Math.max(Math.round((bitmap.height * width) / bitmap.width), 1)
  try {
    return await jpegOf(
      (context) => {
        context.drawImage(bitmap, 0, 0, width, height)
      },
      width,
      height
    )
  } finally {
    bitmap.close()
  }
}

/**
 * Opens a file as a video, in the page: refused with the reason when it is not an MP4 or a WebM, is larger than a video may be, cannot be played by
 * this browser (so that the visitors' may not either), or is longer than an hour.
 */
export async function openVideo(file: File): Promise<OpenedVideo> {
  if (!Object.hasOwn(SITE_VIDEO_FILE_SPEC.video.types, file.type)) throw new VideoRefused(VIDEO_PROBLEM.WrongType)
  if (file.size > LONGEST_INTRO_VIDEO_BYTES) throw new VideoRefused(VIDEO_PROBLEM.TooLarge)
  const video = document.createElement('video')
  if (video.canPlayType(file.type) === '') throw new VideoRefused(VIDEO_PROBLEM.NotPlayable)
  const address = URL.createObjectURL(file)
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const close = (): void => {
    URL.revokeObjectURL(address)
    video.removeAttribute('src')
    video.load()
  }
  try {
    const loaded = once(video, 'loadeddata', 'error')
    video.src = address
    await loaded
  } catch (error) {
    close()
    throw error
  }
  // A recording made by a browser or a screen recorder has no length in its header: the player finds it out when it is made to seek to the end
  if (video.duration === Infinity) {
    try {
      const known = once(video, 'durationchange', 'error')
      video.currentTime = Number.MAX_SAFE_INTEGER
      await Promise.race([known, new Promise((resolve) => setTimeout(resolve, UNKNOWN_LENGTH_WAIT_MS))])
    } catch {
      // A player that gives no length is refused just below
    }
  }
  const seconds = Math.round(video.duration)
  if (!Number.isFinite(video.duration) || seconds < 1 || video.videoWidth === 0) {
    close()
    throw new VideoRefused(VIDEO_PROBLEM.NotPlayable)
  }
  if (seconds > LONGEST_INTRO_VIDEO_SECONDS) {
    close()
    throw new VideoRefused(VIDEO_PROBLEM.TooLong)
  }
  const width = Math.min(video.videoWidth, POSTER_WIDTH)
  const height = Math.max(Math.round((video.videoHeight * width) / video.videoWidth), 1)
  const shape = videoShapeSchema.safeParse({ width: video.videoWidth, height: video.videoHeight })
  return {
    seconds,
    shape: shape.success ? shape.data : null,
    close,
    async frameAt(second) {
      const seeked = once(video, 'seeked', 'error')
      video.currentTime = Math.min(Math.max(second, 0), video.duration)
      await seeked
      return jpegOf(
        (context) => {
          context.drawImage(video, 0, 0, width, height)
        },
        width,
        height
      )
    }
  }
}

/** The path of the API that takes a kind of file. */
const uploadPathOf = (kind: SiteVideoFileKind): string => `/api/admin/site-content/video-files/${kind}`

/**
 * Sends a file as the raw body of a request, with its progress (a number of 0 to 1 each time a part has gone) and a way to stop it. The browser sets
 * the length of a file by itself, which the API needs to know before it reads the body. Either the key that the API kept, or why it refused.
 */
export function uploadVideoFile(
  kind: SiteVideoFileKind,
  file: Blob,
  onProgress: (done: number) => void,
  signal: AbortSignal
): Promise<{ file: SiteVideoFile } | { failure: Failure }> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', uploadPathOf(kind))
    request.setRequestHeader('content-type', file.type)
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    request.onload = () => {
      let answer: unknown
      try {
        answer = JSON.parse(request.responseText)
      } catch {
        answer = null
      }
      const kept = siteVideoFileSchema.safeParse(answer)
      resolve(request.status === 200 && kept.success ? { file: kept.data } : { failure: failureOf(answer) })
    }
    request.onerror = () => {
      resolve({ failure: NETWORK_FAILURE })
    }
    request.onabort = () => {
      reject(new UploadStopped())
    }
    signal.addEventListener(
      'abort',
      () => {
        request.abort()
      },
      { once: true }
    )
    if (signal.aborted) reject(new UploadStopped())
    else request.send(file)
  })
}
