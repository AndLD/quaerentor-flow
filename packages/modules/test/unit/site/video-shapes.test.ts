import type { Logger } from '@quaerentor/kernel'
import { jpegShapeOf, VideoShapes } from '../../../src/site/application/video-shapes.js'
import { MemoryFiles } from '../../support/accounts/memory-files.js'
import { jpegOf } from '../../support/site/jpeg.js'

const POSTER = 'site-videos/00000000-0000-4000-8000-0000000000a2.jpg'

describe('the shape that a poster tells (I-229)', () => {
  describe('the size of a JPEG', () => {
    it('is the width and the height of its frame header, after the segments before it', () => {
      expect(jpegShapeOf(jpegOf(1080, 1920))).toEqual({ width: 1080, height: 1920 })
      expect(jpegShapeOf(jpegOf(1280, 720))).toEqual({ width: 1280, height: 720 })
    })

    it('steps over fill bytes and markers that stand alone, and a segment as long as it says', () => {
      const bytes = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xe1, 0x00, 0x06, 1, 2, 3, 4, 0xff, 0x01]),
        jpegOf(640, 480).subarray(2)
      ])

      expect(jpegShapeOf(bytes)).toEqual({ width: 640, height: 480 })
    })

    it('is none for bytes that are no JPEG, and for one cut before its frame header', () => {
      expect(jpegShapeOf(Buffer.from('GIF89a'))).toBeNull()
      expect(jpegShapeOf(Buffer.alloc(0))).toBeNull()
      expect(jpegShapeOf(jpegOf(640, 480).subarray(0, 14))).toBeNull()
      expect(jpegShapeOf(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00]))).toBeNull()
    })

    it('is none where the scan or the end comes before a frame header', () => {
      expect(jpegShapeOf(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]))).toBeNull()
      expect(jpegShapeOf(Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0x00, 0x02]))).toBeNull()
    })

    it('is none for a size that no video has', () => {
      expect(jpegShapeOf(jpegOf(8, 8))).toBeNull()
      expect(jpegShapeOf(jpegOf(9000, 100))).toBeNull()
    })
  })

  describe('the videos that have none', () => {
    const warnings: string[] = []
    const logger: Logger = {
      debug: () => undefined,
      info: () => undefined,
      warn: (_fields, message) => void warnings.push(message),
      error: () => undefined
    }

    it('are given the one of their poster, and a video that has one keeps it', async () => {
      const files = new MemoryFiles()
      files.files.set(POSTER, { bytes: jpegOf(1080, 1080), contentType: 'image/jpeg' })
      const shapes = new VideoShapes(files, logger)

      const filled = await shapes.fill([
        { poster: POSTER, shape: null },
        { poster: 'other', shape: { width: 720, height: 1280 } }
      ])

      expect(filled.map(({ shape }) => shape)).toEqual([
        { width: 1080, height: 1080 },
        { width: 720, height: 1280 }
      ])
      expect(files.calls).toEqual([`get ${POSTER}`])
    })

    it('ask the storage for a poster once while the process lives', async () => {
      const files = new MemoryFiles()
      files.files.set(POSTER, { bytes: jpegOf(1080, 1920), contentType: 'image/jpeg' })
      const shapes = new VideoShapes(files, logger)

      await shapes.fill([{ poster: POSTER, shape: null }])
      await shapes.fill([{ poster: POSTER, shape: null }])

      expect(files.calls).toEqual([`get ${POSTER}`])
    })

    it('stay none for a poster that is not there, and forget what they knew when many have been asked', async () => {
      const files = new MemoryFiles()
      const shapes = new VideoShapes(files, logger)

      expect(await shapes.fill([{ poster: POSTER, shape: null }])).toEqual([{ poster: POSTER, shape: null }])
      for (let each = 0; each < 70; each++)
        await shapes.fill([{ poster: `site-videos/${String(each)}.jpg`, shape: null }])
      files.files.set(POSTER, { bytes: jpegOf(720, 720), contentType: 'image/jpeg' })

      expect((await shapes.fill([{ poster: POSTER, shape: null }]))[0]?.shape).toEqual({ width: 720, height: 720 })
    })
  })
})
