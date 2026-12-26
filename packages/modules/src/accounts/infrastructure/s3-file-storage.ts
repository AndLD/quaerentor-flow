import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  HeadObjectCommand,
  NoSuchKey,
  NotFound,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3'
import type { Readable } from 'node:stream'
import { type ByteRange, type FileStorage, FileStorageUnavailable } from '../application/file-storage.js'
import { FILES_TIMEOUT_MS, type FileStorageSettings } from './file-storage-settings.js'

/** An S3-compatible bucket behind the `FileStorage` port. */
export class S3FileStorage implements FileStorage {
  readonly keeps = true
  private readonly client: S3Client

  constructor(private readonly settings: FileStorageSettings) {
    this.client = new S3Client({
      region: settings.region,
      endpoint: settings.endpoint,
      credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
      // The bucket's name is in the path, as Oracle's S3-compatible interface and a stub take it
      forcePathStyle: true,
      // The storage is S3-compatible, not AWS: it takes the checksums the SDK adds by default no better than the requests that need them
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      // A bucket that stops answering ends every call after the same time, a stream of 100 MB included, which only a silence of this long stops
      requestHandler: {
        requestTimeout: FILES_TIMEOUT_MS,
        connectionTimeout: FILES_TIMEOUT_MS,
        socketTimeout: FILES_TIMEOUT_MS
      }
    })
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.ask(() =>
      this.client.send(
        new PutObjectCommand({ Bucket: this.settings.bucket, Key: key, Body: bytes, ContentType: contentType })
      )
    )
  }

  async putStream(
    key: string,
    body: Readable,
    length: number,
    contentType: string,
    signal?: AbortSignal
  ): Promise<void> {
    // A stream that fails does not end the request that reads it: the request is aborted, so that the bucket keeps nothing and no call hangs
    const abort = new AbortController()
    body.once('error', () => {
      abort.abort()
    })
    // The length is told, so that the SDK sends the stream as it reads it and holds none of it
    await this.ask(() =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.settings.bucket,
          Key: key,
          Body: body,
          ContentLength: length,
          ContentType: contentType
        }),
        { abortSignal: signal === undefined ? abort.signal : AbortSignal.any([abort.signal, signal]) }
      )
    )
  }

  async read(key: string, range?: ByteRange): Promise<Readable | null> {
    try {
      const { Body } = await this.client.send(
        new GetObjectCommand({
          Bucket: this.settings.bucket,
          Key: key,
          ...(range !== undefined && { Range: `bytes=${String(range.start)}-${String(range.end)}` })
        })
      )
      // In Node.js the body of an answer that found the object is a stream
      return Body as Readable
    } catch (error) {
      if (error instanceof NoSuchKey) return null
      throw new FileStorageUnavailable(error)
    }
  }

  async size(key: string): Promise<number | null> {
    try {
      const { ContentLength } = await this.client.send(
        new HeadObjectCommand({ Bucket: this.settings.bucket, Key: key })
      )
      return ContentLength ?? null
    } catch (error) {
      if (error instanceof NotFound || error instanceof NoSuchKey) return null
      throw new FileStorageUnavailable(error)
    }
  }

  async get(key: string): Promise<Uint8Array | null> {
    try {
      const { Body } = await this.client.send(new GetObjectCommand({ Bucket: this.settings.bucket, Key: key }))
      // An answer that found the object has its body
      return await (Body as NonNullable<GetObjectCommandOutput['Body']>).transformToByteArray()
    } catch (error) {
      if (error instanceof NoSuchKey) return null
      throw new FileStorageUnavailable(error)
    }
  }

  async delete(key: string): Promise<void> {
    await this.ask(() => this.client.send(new DeleteObjectCommand({ Bucket: this.settings.bucket, Key: key })))
  }

  /** Runs a call; any failure of it is an answer that never came. */
  private async ask(call: () => Promise<unknown>): Promise<void> {
    try {
      await call()
    } catch (error) {
      throw new FileStorageUnavailable(error)
    }
  }
}
