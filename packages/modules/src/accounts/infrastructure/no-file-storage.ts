import { type FileStorage, FileStorageUnavailable } from '../application/file-storage.js'

const refuse = (): Promise<never> => Promise.reject(new FileStorageUnavailable('no storage is configured'))

/** The file storage of an API with none configured: no picture is kept or shown, and everything else is served. */
export class NoFileStorage implements FileStorage {
  readonly keeps = false
  readonly put = refuse
  readonly putStream = refuse
  readonly read = refuse
  readonly size = refuse
  readonly get = refuse
  readonly delete = refuse
}
