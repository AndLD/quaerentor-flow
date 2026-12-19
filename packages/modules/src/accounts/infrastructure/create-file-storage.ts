import { ConfigurationError } from '@quaerentor/kernel'
import type { FileStorage } from '../application/file-storage.js'
import type { FileStorageSettings } from './file-storage-settings.js'
import { NoFileStorage } from './no-file-storage.js'
import { S3FileStorage } from './s3-file-storage.js'

export interface FileStorageEnvironment {
  readonly FILES_ENDPOINT: string
  readonly FILES_REGION: string
  readonly FILES_BUCKET: string
  readonly FILES_ACCESS_KEY_ID: string
  readonly FILES_SECRET_ACCESS_KEY: string
}

/** The values that make a file storage together. */
const NEEDED = [
  'FILES_ENDPOINT',
  'FILES_REGION',
  'FILES_BUCKET',
  'FILES_ACCESS_KEY_ID',
  'FILES_SECRET_ACCESS_KEY'
] as const

/** The file storage of the environment: the bucket's, or one that keeps nothing when nothing is set. Part of it set is a mistake. */
export function createFileStorage(environment: FileStorageEnvironment): FileStorage {
  const missing = NEEDED.filter((name) => environment[name] === '')
  if (missing.length === NEEDED.length) return new NoFileStorage()
  if (missing.length > 0) {
    throw new ConfigurationError(missing.map((name) => `${name}: needed with the other values of the file storage`))
  }
  const settings: FileStorageSettings = {
    endpoint: environment.FILES_ENDPOINT,
    region: environment.FILES_REGION,
    bucket: environment.FILES_BUCKET,
    accessKeyId: environment.FILES_ACCESS_KEY_ID,
    secretAccessKey: environment.FILES_SECRET_ACCESS_KEY
  }
  return new S3FileStorage(settings)
}
