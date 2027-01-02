/** The side of an avatar's square, in pixels: large enough for the biggest place it is shown, small enough for a few kilobytes. */
export const AVATAR_SIDE = 256

export const AVATAR_QUALITY = 0.85

const AVATAR_TYPE = 'image/jpeg'

/** What a canvas is filled with before the picture is drawn, so that a transparent part of it is white and not black. */
const GROUND = '#ffffff'

/** The file is not a picture the browser can read. */
export class NotAnImage extends Error {
  constructor() {
    super('The file is not a picture')
    this.name = 'NotAnImage'
  }
}

/** The largest square in the middle of a picture. */
export function centredSquare(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height)
  return { x: Math.round((width - side) / 2), y: Math.round((height - side) / 2), side }
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      // Read as a data address, the result is a string
      resolve(reader.result as string)
    }
    reader.onerror = () => {
      reject(new NotAnImage())
    }
    reader.readAsDataURL(blob)
  })
}

/** The width and the height of a bot's cover, in pixels: wide, for the top of a card and of a page. */
export const COVER_WIDTH = 720
export const COVER_HEIGHT = 288

/** The qualities a cover is tried at, the best first, until its file is no larger than an avatar may be (the API takes no more). */
const COVER_QUALITIES = [AVATAR_QUALITY, 0.7, 0.55, 0.4] as const

/** The largest part of a picture, in the middle, that has the shape of the target. */
export function centredCrop(
  width: number,
  height: number,
  targetWidth: number,
  targetHeight: number
): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(width / targetWidth, height / targetHeight)
  const cropWidth = Math.round(targetWidth * scale)
  const cropHeight = Math.round(targetHeight * scale)
  return {
    x: Math.round((width - cropWidth) / 2),
    y: Math.round((height - cropHeight) / 2),
    width: cropWidth,
    height: cropHeight
  }
}

/** The kind of a picture the API keeps, and the most bytes of it. */
const MOST_BYTES = 64 * 1024

/**
 * The picture a person chose, drawn again on a canvas of the size given and made a JPEG in base64, at the first of the qualities that fits the
 * most bytes the API keeps (the last if none does, which the API then refuses). It is drawn again, so the photo's own data (its place, its
 * camera) never leaves the device. Throws a `NotAnImage`.
 */
async function drawnImageOf(
  file: Blob,
  size: (bitmap: ImageBitmap) => { width: number; height: number },
  area: (bitmap: ImageBitmap) => { x: number; y: number; width: number; height: number },
  qualities: readonly number[]
): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new NotAnImage()
  })
  try {
    const { width, height } = size(bitmap)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (context === null) throw new NotAnImage()
    context.fillStyle = GROUND
    context.fillRect(0, 0, width, height)
    const part = area(bitmap)
    context.drawImage(bitmap, part.x, part.y, part.width, part.height, 0, 0, width, height)
    let jpeg: Blob | null = null
    for (const quality of qualities) {
      jpeg = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, AVATAR_TYPE, quality)
      })
      if (jpeg === null || jpeg.size <= MOST_BYTES) break
    }
    if (jpeg === null) throw new NotAnImage()
    // A data address is `data:image/jpeg;base64,<the picture>`
    return (await readAsDataUrl(jpeg)).slice(`data:${AVATAR_TYPE};base64,`.length)
  } finally {
    bitmap.close()
  }
}

/** The picture a person chose, as the avatar the API takes: a JPEG of a centred square, in base64, a few kilobytes. Throws a `NotAnImage`. */
export function avatarImageOf(file: Blob): Promise<string> {
  return drawnImageOf(
    file,
    () => ({ width: AVATAR_SIDE, height: AVATAR_SIDE }),
    ({ width, height }) => {
      const { x, y, side } = centredSquare(width, height)
      return { x, y, width: side, height: side }
    },
    [AVATAR_QUALITY]
  )
}

/** The picture a person chose, as a cover the API takes: a JPEG of the middle of it in the shape of a cover. Throws a `NotAnImage`. */
export function coverImageOf(file: Blob): Promise<string> {
  return drawnImageOf(
    file,
    () => ({ width: COVER_WIDTH, height: COVER_HEIGHT }),
    ({ width, height }) => centredCrop(width, height, COVER_WIDTH, COVER_HEIGHT),
    COVER_QUALITIES
  )
}

/** The longer side of a picture of a report, in pixels: a screenshot stays readable, and a few tens of kilobytes. */
export const REPORT_IMAGE_SIDE = 800

/** The qualities a picture of a report is tried at, the best first, until its file is no larger than the API keeps. */
const REPORT_QUALITIES = [AVATAR_QUALITY, 0.7, 0.55, 0.4, 0.3] as const

/** The size of a picture that fits the longer side, kept in its proportions and never made larger. */
export function fittedSize(width: number, height: number, side: number): { width: number; height: number } {
  const scale = Math.min(1, side / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The picture a person chose for a report: the whole of it, fitted to `REPORT_IMAGE_SIDE` and drawn again as a JPEG in base64, as the API takes it. Throws a `NotAnImage`. */
export function reportImageOf(file: Blob): Promise<string> {
  return drawnImageOf(
    file,
    ({ width, height }) => fittedSize(width, height, REPORT_IMAGE_SIDE),
    ({ width, height }) => ({ x: 0, y: 0, width, height }),
    REPORT_QUALITIES
  )
}
