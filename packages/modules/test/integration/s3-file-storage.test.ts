import { FileStorageUnavailable } from '../../src/accounts/application/file-storage.js'
import { S3FileStorage } from '../../src/accounts/infrastructure/s3-file-storage.js'
import { JPEG } from '../support/accounts/jpeg.js'
import { S3Stub } from '../support/accounts/s3-stub.js'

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

  it('has no file for a key that is not there, and deleting it is no failure', async () => {
    expect(await files.get('avatars/none.jpg')).toBeNull()
    await expect(files.delete('avatars/none.jpg')).resolves.toBeUndefined()
  })

  it('is no answer when the storage refuses, its bucket is not there, or it is not reachable', async () => {
    bucket.failing = 403
    await expect(files.put('a.jpg', JPEG, 'image/jpeg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.get('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await expect(files.delete('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    bucket.failing = null

    await expect(storageWith({ bucket: 'another' }).get('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    const { port } = new URL(bucket.url)
    await bucket.stop()
    await expect(files.get('a.jpg')).rejects.toThrow(FileStorageUnavailable)
    await bucket.start(Number(port))
  })
})
