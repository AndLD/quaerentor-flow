import { Readable } from 'node:stream'
import { FileStorageUnavailable } from '../../src/accounts/application/file-storage.js'
import { S3FileStorage } from '../../src/accounts/infrastructure/s3-file-storage.js'
import { JPEG } from '../support/accounts/jpeg.js'
import { S3Stub } from '../support/accounts/s3-stub.js'

const chunksOf = async (stream: Readable): Promise<Buffer[]> => {
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array))
  return chunks
}

describe('the files in an S3-compatible bucket', () => {
  const bucket = new S3Stub()
  let files: S3FileStorage

  const storageWith = (changes: Partial<ConstructorParameters<typeof S3FileStorage>[0]> = {}): S3FileStorage =>
    new S3FileStorage({
      endpoint: bucket.url,
      region: bucket.region,
      bucket: bucket.bucket,
      accessKeyId: bucket.accessKeyId,
      secretAccessKey: bucket.secretAccessKey,
      ...changes
    })

  beforeAll(async () => {
    await bucket.start()
    files = storageWith()
  })

  beforeEach(() => {
    bucket.failing = null
    bucket.objects.clear()
    bucket.calls.length = 0
  })

  afterAll(async () => {
    await bucket.stop()
  })

  it('puts a file under its key, with its type, gets it back, and deletes it', async () => {
    const key = 'avatars/22222222-2222-4222-8222-222222222222.jpg'

    await files.put(key, JPEG, 'image/jpeg')
    expect(bucket.objects.get(key)).toEqual({ bytes: JPEG, contentType: 'image/jpeg' })
    expect(Buffer.from((await files.get(key)) as Uint8Array)).toEqual(JPEG)
    await files.delete(key)

    expect(bucket.objects.size).toBe(0)
    expect(bucket.calls).toEqual([`PUT ${key}`, `GET ${key}`, `DELETE ${key}`])
  })

  it('puts a stream of the length it said, reads a range of it as a stream, and tells its size', async () => {
    const key = 'site-videos/22222222-2222-4222-8222-222222222222.mp4'
    const bytes = Buffer.from('0123456789abcdefghij')

    await files.putStream(key, Readable.from([bytes.subarray(0, 8), bytes.subarray(8)]), bytes.length, 'video/mp4')

    expect(bucket.objects.get(key)).toEqual({ bytes, contentType: 'video/mp4' })
    expect(await files.size(key)).toBe(20)
    const part = await files.read(key, { start: 5, end: 9 })
    expect(Buffer.concat(await chunksOf(part as Readable)).toString()).toBe('56789')
    const whole = await files.read(key)
    expect(Buffer.concat(await chunksOf(whole as Readable))).toEqual(bytes)
  })

  it('keeps nothing of a stream that fails in the middle', async () => {
    const key = 'site-videos/33333333-3333-4333-8333-333333333333.mp4'
    async function* cut(): AsyncGenerator<Buffer> {
      yield Buffer.alloc(1000)
      await Promise.resolve()
      throw new Error('the connection was cut')
    }

    await expect(files.putStream(key, Readable.from(cut()), 5000, 'video/mp4')).rejects.toThrow(FileStorageUnavailable)

    expect(bucket.objects.has(key)).toBe(false)
  })

  it('ends a stream that is put when the caller gives up on it, and keeps nothing', async () => {
    const key = 'site-videos/44444444-4444-4444-8444-444444444444.mp4'
    const give = new AbortController()
    async function* slow(): AsyncGenerator<Buffer> {
      yield Buffer.alloc(10)
      await new Promise((resolve) => setTimeout(resolve, 5000))
      yield Buffer.alloc(10)
    }

    const put = files.putStream(key, Readable.from(slow()), 20, 'video/mp4', give.signal)
    setTimeout(() => {
      give.abort()
    }, 100)

    await expect(put).rejects.toThrow(FileStorageUnavailable)
    expect(bucket.objects.has(key)).toBe(false)
  })

  it('has no size and no stream for a key that is not there', async () => {
    expect(await files.size('site-videos/none.mp4')).toBeNull()
    expect(await files.read('site-videos/none.mp4')).toBeNull()
  })

  it('has no file for a key that is not there, and deleting it is no failure', async () => {
    expect(await files.get('avatars/none.jpg')).toBeNull()
    await expect(files.delete('avatars/none.jpg')).resolves.toBeUndefined()
  })

  it('is no answer when the storage refuses, its bucket is not there, or it is not reachable', async () => {
    bucket.failing = 403
    await expect(files.put('a.jpg', JPEG, 'image/jpeg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.get('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.delete('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.size('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.read('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.putStream('a.jpg', Readable.from([Buffer.from('x')]), 1, 'image/jpeg')).rejects.toThrow(
      FileStorageUnavailable
    )
    bucket.failing = null

    await expect(storageWith({ bucket: 'another' }).get('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    const { port } = new URL(bucket.url)
    await bucket.stop()
    await expect(files.get('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await bucket.start(Number(port))
  })
})
