import { LONGEST_VIDEO_SIDE, SHORTEST_VIDEO_SIDE, type VideoShape } from '@quaerentor/contracts'
import type { Logger } from '@quaerentor/kernel'
import type { FileStorage } from '../../accounts/index.js'

// The shape of an intro video that was kept before its shape was (I-229): the poster that was drawn from a frame has the proportions of the video, so
// the size that its JPEG header tells is the one the video has, as near as a figure needs. A poster of the admin's own picture may differ, which a
// player that is whole on its black copes with; where nothing can be read, the video has no shape and the figure is 16:9, as it was.

/** The markers of a JPEG's frame header (SOF0 to SOF15) that hold the size, except the three that are no frames: DHT, JPG and DAC. */
const isFrameMarker = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc

/** The width and height that a JPEG's frame header tells, or none for bytes that are no JPEG, are cut before the header, or tell a size no video has. */
export function jpegShapeOf(bytes: Uint8Array): VideoShape | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let place = 2
  while (place + 4 <= bytes.length) {
    if (bytes[place] !== 0xff) return null
    const marker = bytes[place + 1] as number
    // Fill bytes before a marker, and the markers that stand alone
    if (marker === 0xff) {
      place++
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      place += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) return null
    const length = ((bytes[place + 2] as number) << 8) | (bytes[place + 3] as number)
    if (isFrameMarker(marker)) {
      if (place + 9 > bytes.length) return null
      const height = ((bytes[place + 5] as number) << 8) | (bytes[place + 6] as number)
      const width = ((bytes[place + 7] as number) << 8) | (bytes[place + 8] as number)
      const inside = (side: number): boolean => side >= SHORTEST_VIDEO_SIDE && side <= LONGEST_VIDEO_SIDE
      return inside(width) && inside(height) ? { width, height } : null
    }
    place += 2 + length
  }
  return null
}

/** The most posters whose shapes are remembered: a file's key is never reused, so a remembered shape never goes stale, and ten videos are kept at most. */
const REMEMBERED = 64

/**
 * Gives the videos that have no shape the one their poster tells. What a poster says is remembered while the process lives, since the landing page's
 * words are asked for again and again; a poster that cannot be read from the storage is asked for again next time.
 */
export class VideoShapes {
  private readonly remembered = new Map<string, VideoShape | null>()

  constructor(
    private readonly files: FileStorage,
    private readonly logger: Logger
  ) {}

  async fill<T extends { poster: string; shape: VideoShape | null }>(videos: readonly T[]): Promise<T[]> {
    return Promise.all(
      videos.map(async (video) => (video.shape === null ? { ...video, shape: await this.of(video.poster) } : video))
    )
  }

  private async of(poster: string): Promise<VideoShape | null> {
    if (this.remembered.has(poster)) return this.remembered.get(poster) ?? null
    let bytes: Uint8Array | null
    try {
      bytes = await this.files.get(poster)
    } catch (error) {
      this.logger.warn({ error: String(error) }, 'The shape of an intro video could not be read from its poster')
      return null
    }
    const shape = bytes === null ? null : jpegShapeOf(bytes)
    if (this.remembered.size >= REMEMBERED) this.remembered.clear()
    this.remembered.set(poster, shape)
    return shape
  }
}
