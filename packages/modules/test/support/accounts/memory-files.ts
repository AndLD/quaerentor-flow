import { Readable } from 'node:stream'
import {
  type ByteRange,
  type FileStorage,
  FileStorageUnavailable
} from '../../../src/accounts/application/file-storage.js'

type CallName = 'put' | 'putStream' | 'get' | 'read' | 'size' | 'delete'

/** A file storage in memory that fails as the test says. */
export class MemoryFiles implements FileStorage {
  readonly keeps = true
  readonly files = new Map<string, { bytes: Uint8Array; contentType: string }>()
  /** The calls it took, in order: the name and the key. */
  readonly calls: string[] = []
  /** The names of the calls that fail with `FileStorageUnavailable`. */
  readonly failing = new Set<CallName>()

  put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    return this.take('put', key, () => void this.files.set(key, { bytes, contentType }))
  }

  async putStream(key: string, body: Readable, length: number, contentType: string): Promise<void> {
    this.calls.push(`putStream ${key}`)
    if (this.failing.has('putStream')) {
      body.destroy()
      throw new FileStorageUnavailable('a timeout')
    }
    const chunks: Buffer[] = []
    for await (const chunk of body) chunks.push(Buffer.from(chunk as Uint8Array))
    const bytes = Buffer.concat(chunks)
    // As a bucket does: a body that is not as long as it said is no object
    if (bytes.length !== length) throw new FileStorageUnavailable('the body is not as long as it said')
    this.files.set(key, { bytes, contentType })
  }

  get(key: string): Promise<Uint8Array | null> {
    return this.take('get', key, () => this.files.get(key)?.bytes ?? null)
  }

  read(key: string, range?: ByteRange): Promise<Readable | null> {
    return this.take('read', key, () => {
      const bytes = this.files.get(key)?.bytes
      return bytes === undefined
        ? null
        : Readable.from([range === undefined ? bytes : bytes.slice(range.start, range.end + 1)])
    })
  }

  size(key: string): Promise<number | null> {
    return this.take('size', key, () => this.files.get(key)?.bytes.length ?? null)
  }

  delete(key: string): Promise<void> {
    return this.take('delete', key, () => void this.files.delete(key))
  }

  private take<Answer>(name: CallName, key: string, answer: () => Answer): Promise<Answer> {
    this.calls.push(`${name} ${key}`)
    return this.failing.has(name) ? Promise.reject(new FileStorageUnavailable('a timeout')) : Promise.resolve(answer())
  }
}
