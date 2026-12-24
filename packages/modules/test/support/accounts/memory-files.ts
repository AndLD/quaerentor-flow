import { type FileStorage, FileStorageUnavailable } from '../../../src/accounts/application/file-storage.js'

/** A file storage in memory that fails as the test says. */
export class MemoryFiles implements FileStorage {
  readonly keeps = true
  readonly files = new Map<string, { bytes: Uint8Array; contentType: string }>()
  /** The calls it took, in order: the name and the key. */
  readonly calls: string[] = []
  /** The names of the calls that fail with `FileStorageUnavailable`. */
  readonly failing = new Set<'put' | 'get' | 'delete'>()

  put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    return this.take('put', key, () => void this.files.set(key, { bytes, contentType }))
  }

  get(key: string): Promise<Uint8Array | null> {
    return this.take('get', key, () => this.files.get(key)?.bytes ?? null)
  }

  delete(key: string): Promise<void> {
    return this.take('delete', key, () => void this.files.delete(key))
  }

  private take<Answer>(name: 'put' | 'get' | 'delete', key: string, answer: () => Answer): Promise<Answer> {
    this.calls.push(`${name} ${key}`)
    return this.failing.has(name) ? Promise.reject(new FileStorageUnavailable('a timeout')) : Promise.resolve(answer())
  }
}
