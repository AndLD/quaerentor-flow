import { API_PREFIX, AVATAR_FILE_NAME, LONGEST_AVATAR_BYTES } from '@quaerentor/contracts'

const FOLDER = 'avatars'

/** The key of a new avatar in the file storage. */
export const avatarKeyOf = (id: string): string => `${FOLDER}/${id}.jpg`

/** The key a name of the path `/files/avatars/<name>` stands for, or nothing for a name that no avatar has. */
export const avatarKeyOfName = (name: string): string | null =>
  AVATAR_FILE_NAME.test(name) ? `${FOLDER}/${name}` : null

/** The path of the service that serves an avatar, so that no address of the storage is ever kept or told. */
export const avatarPathOf = (key: string): string => `/${API_PREFIX}/files/${key}`

/** The picture is not one an avatar may be. */
export class ImageRefused extends Error {
  constructor() {
    super('The picture is not a JPEG of the size an avatar may be')
    this.name = 'ImageRefused'
  }
}

/** A JPEG begins with these bytes. */
const JPEG_START = [0xff, 0xd8, 0xff]

/** The bytes of a picture sent as base64, when it is a JPEG of at most the size of an avatar; else an `ImageRefused`. */
export function avatarBytesOf(image: string): Buffer {
  const bytes = Buffer.from(image, 'base64')
  if (bytes.length > LONGEST_AVATAR_BYTES || !JPEG_START.every((byte, place) => bytes[place] === byte)) {
    throw new ImageRefused()
  }
  return bytes
}
