import {
  DeleteObjectCommand,
  GetObjectCommand,
  type GetObjectCommandOutput,
  NoSuchKey,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3'
import { type FileStorage, FileStorageUnavailable } from '../application/file-storage.js'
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
      requestHandler: { requestTimeout: FILES_TIMEOUT_MS, connectionTimeout: FILES_TIMEOUT_MS }
    })
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    await this.ask(() =>
      this.client.send(
        new PutObjectCommand({ Bucket: this.settings.bucket, Key: key, Body: bytes, ContentType: contentType })
      )
    )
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
