import type { Readable } from 'node:stream'

/** The token of the `FileStorage` among the providers. */
export const FILE_STORAGE = Symbol('FileStorage')

/**
 * The files of the service (record 0006): the store keeps a file's key only, and the API serves the bytes from its own domain, so another
 * storage is new credentials and a copy of the objects. Throws a `FileStorageUnavailable` when the storage gives no answer.
 */
export interface FileStorage {
  /** Whether the service keeps files at all: false for an API with no storage configured, so that a page may say so before a picture is sent. */
  readonly keeps: boolean
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  /**
   * Puts a stream of exactly `length` bytes, which are never held whole in memory: the storage reads the stream as it sends it. A stream that fails,
   * or that has more or fewer bytes than `length`, leaves no file under the key.
   */
  putStream(key: string, body: Readable, length: number, contentType: string, signal?: AbortSignal): Promise<void>
  /** The bytes of a file, or nothing when there is none. */
  get(key: string): Promise<Uint8Array | null>
  /** A file as a stream, whole or the bytes `start` to `end` (both counted in), or nothing when there is none. */
  read(key: string, range?: ByteRange): Promise<Readable | null>
  /** The bytes a file has, or nothing when there is none. */
  size(key: string): Promise<number | null>
  /** Deletes a file; one that is not there is not a failure. */
  delete(key: string): Promise<void>
}

/** The file storage gave no usable answer: it is not configured, not reachable, or failed. */
export class FileStorageUnavailable extends Error {
  constructor(cause: unknown) {
    super(`The file storage gave no answer: ${String(cause)}`, { cause })
    this.name = 'FileStorageUnavailable'
  }
}

/** The bytes of a file from `start` to `end`, both counted in. */
export interface ByteRange {
  readonly start: number
  readonly end: number
}
