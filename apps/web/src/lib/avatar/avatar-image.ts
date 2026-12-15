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

/**
 * The picture a person chose, as the avatar the API takes: a JPEG of a centred square, in base64. It is drawn again on a canvas, so the
 * photo's own data (its place, its camera) never leaves the device, and the file is a few kilobytes. Throws a `NotAnImage`.
 */
export async function avatarImageOf(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new NotAnImage()
  })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_SIDE
    canvas.height = AVATAR_SIDE
    const context = canvas.getContext('2d')
    if (context === null) throw new NotAnImage()
    context.fillStyle = GROUND
    context.fillRect(0, 0, AVATAR_SIDE, AVATAR_SIDE)
    const { x, y, side } = centredSquare(bitmap.width, bitmap.height)
    context.drawImage(bitmap, x, y, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE)
    const jpeg = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, AVATAR_TYPE, AVATAR_QUALITY)
    })
    if (jpeg === null) throw new NotAnImage()
    // A data address is `data:image/jpeg;base64,<the picture>`
    return (await readAsDataUrl(jpeg)).slice(`data:${AVATAR_TYPE};base64,`.length)
  } finally {
    bitmap.close()
  }
}
