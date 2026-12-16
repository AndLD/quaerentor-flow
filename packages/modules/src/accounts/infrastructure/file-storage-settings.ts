import { z } from 'zod'

/** The bucket of the environment and what reaches it (record 0006): Oracle's Object Storage through its S3-compatible interface. */
export interface FileStorageSettings {
  /** Where the storage answers: the S3-compatible address of the region, or a stub's. */
  readonly endpoint: string
  readonly region: string
  readonly bucket: string
  /** The customer secret key of a user whose policy covers this bucket only. */
  readonly accessKeyId: string
  readonly secretAccessKey: string
}

/** An answer of the storage slower than this counts as none. */
export const FILES_TIMEOUT_MS = 10_000

const given = z.string().default('')

/** The environment values of the file storage, which the API reads: all of them, or none to have no storage. */
export const fileStorageEnvironment = {
  FILES_ENDPOINT: given.refine((address) => address === '' || URL.canParse(address), 'an address'),
  FILES_REGION: given,
  FILES_BUCKET: given,
  FILES_ACCESS_KEY_ID: given,
  FILES_SECRET_ACCESS_KEY: given
}
