import { jest } from '@jest/globals'
import 'reflect-metadata'
import { Readable } from 'node:stream'
import { HttpException, NotFoundException } from '@nestjs/common'
import { API_ERROR_CODE, AUDIT_ACTION, AUDIT_TARGET, PERMISSION } from '@quaerentor/contracts'
import { auditedOf, requiredOf } from '../../../src/access/index.js'
import { type ByteRange, FileStorageUnavailable } from '../../../src/accounts/index.js'
import {
  INTRO_VIDEOS,
  IntroVideos,
  TooManyVideos,
  UploadCut,
  UploadLengthRequired,
  UploadRefused,
  UploadTooLarge,
  VideoFileInUse,
  VideoFileMissing,
  VideoNotFound,
  VideosChangedMeanwhile,
  type VideoFile
} from '../../../src/site/application/intro-videos.js'
import { AdminIntroVideosController } from '../../../src/site/interfaces/admin-intro-videos.controller.js'
import { byteRangeOf } from '../../../src/site/interfaces/byte-range.js'
import { IntroVideoFilesController } from '../../../src/site/interfaces/intro-video-files.controller.js'
import { rethrowSiteError } from '../../../src/site/interfaces/site-error.js'
import { SiteModule } from '../../../src/site/site.module.js'

const call = (params: Record<string, string>, body: unknown): never =>
  ({ params, body, answer: null, note: {} }) as never

const statusOf = (error: unknown): { status: number; code: unknown } => {
  try {
    rethrowSiteError(error)
  } catch (thrown) {
    const exception = thrown as HttpException
    return { status: exception.getStatus(), code: (exception.getResponse() as { code?: unknown }).code }
  }
  throw new Error('did not throw')
}

describe('the ranges of a video (I-166)', () => {
  it.each([
    ['bytes=10-19', 100, { start: 10, end: 19 }],
    ['bytes=90-', 100, { start: 90, end: 99 }],
    ['bytes=-8', 100, { start: 92, end: 99 }],
    ['bytes=-500', 100, { start: 0, end: 99 }],
    ['bytes=0-9999', 100, { start: 0, end: 99 }],
    ['bytes=100-', 100, 'unsatisfiable'],
    ['bytes=5-2', 100, 'unsatisfiable'],
    ['bytes=0-0', 0, 'unsatisfiable'],
    ['bytes=-', 100, null],
    ['bytes=0-1,3-4', 100, null],
    ['items=0-1', 100, null],
    [undefined, 100, null]
  ])('reads %s of %i bytes as %j', (header, size, expected) => {
    expect(byteRangeOf(header, size)).toEqual(expected)
  })
})

describe('the answers of the intro videos (I-166)', () => {
  it('throws each refusal as the answer of the contract', () => {
    expect(statusOf(new UploadRefused('x'))).toEqual({ status: 422, code: API_ERROR_CODE.FileRefused })
    expect(statusOf(new UploadTooLarge(1))).toEqual({ status: 413, code: API_ERROR_CODE.FileTooLarge })
    expect(statusOf(new UploadLengthRequired())).toEqual({ status: 411, code: API_ERROR_CODE.LengthRequired })
    expect(statusOf(new UploadCut())).toEqual({ status: 400, code: API_ERROR_CODE.UploadCut })
    expect(statusOf(new VideoNotFound())).toEqual({ status: 404, code: API_ERROR_CODE.VideoNotFound })
    expect(statusOf(new VideoFileMissing('k'))).toEqual({ status: 422, code: API_ERROR_CODE.VideoFileMissing })
    expect(statusOf(new TooManyVideos())).toEqual({ status: 422, code: API_ERROR_CODE.TooManyVideos })
    expect(statusOf(new VideoFileInUse('k'))).toEqual({ status: 409, code: API_ERROR_CODE.VideoInUse })
    expect(statusOf(new VideosChangedMeanwhile())).toEqual({ status: 409, code: API_ERROR_CODE.VersionConflict })
    expect(statusOf(new FileStorageUnavailable('down')).status).toBe(503)
  })

  it('is made over the store and the files by the provider of the module', () => {
    const providers = Reflect.getMetadata('providers', SiteModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === INTRO_VIDEOS)

    expect(provider?.useFactory?.({}, {}, { now: () => new Date() }, {})).toBeInstanceOf(IntroVideos)
  })
})

describe('the routes of the admin area for the intro videos (I-166)', () => {
  const calls: string[] = []
  const answer = { keeps: true, revision: 1, change: null, videos: [] }
  const videos = {
    list: () => Promise.resolve(answer),
    upload: (...parameters: unknown[]) => {
      calls.push(`upload ${JSON.stringify(parameters.slice(0, 1))} ${String(parameters[2])} ${String(parameters[3])}`)
      return Promise.resolve({ key: 'site-videos/k.mp4', bytes: 3 })
    },
    discard: (name: string) => {
      calls.push(`discard ${name}`)
      return name === 'refused' ? Promise.reject(new VideoFileInUse('k')) : Promise.resolve()
    },
    create: () => Promise.resolve(answer),
    save: (...parameters: unknown[]) => {
      calls.push(`save ${String(parameters[0])} ${String(parameters[3])}`)
      return Promise.resolve(answer)
    },
    savePlaces: (...parameters: unknown[]) => {
      calls.push(`savePlaces ${String(parameters[0])} ${String(parameters[2])} ${String(parameters[3])}`)
      return Promise.resolve(answer)
    },
    remove: () => Promise.resolve(answer)
  } as unknown as IntroVideos
  const controller = new AdminIntroVideosController(videos)
  const user = { id: 'admin-1' } as never
  /** What the socket of each request was told to do after a silence. */
  const silent: (() => void)[] = []
  const request = (headers: Record<string, string>): never => {
    const source = Readable.from([Buffer.from('abc')]) as Readable & {
      headers: Record<string, string>
      socket: { setTimeout: (ms: number, callback: () => void) => void }
    }
    source.headers = headers
    source.socket = {
      setTimeout: (_ms, callback) => {
        silent.push(callback)
      }
    }
    return source as never
  }

  it('names the permission and the audit action of each, and what each is done to', () => {
    const route = (name: string): object => Reflect.get(AdminIntroVideosController.prototype, name) as object
    for (const name of ['list', 'upload', 'discard', 'create', 'save', 'savePlaces', 'remove']) {
      expect(requiredOf(AdminIntroVideosController, route(name))).toEqual([PERMISSION.ContentManage])
    }
    expect(auditedOf(route('list'))).toBeUndefined()
    expect(auditedOf(route('upload'))?.of(call({ kind: 'video' }, {}))).toEqual({
      type: AUDIT_TARGET.Content,
      id: 'video-file',
      change: { kind: 'video' }
    })
    expect(auditedOf(route('upload'))?.of(call({}, {}))).toMatchObject({ change: { kind: null } })
    expect(auditedOf(route('upload'))?.action).toBe(AUDIT_ACTION.SiteVideoFile)
    expect(auditedOf(route('discard'))?.of(call({ name: 'a.mp4' }, {}))).toMatchObject({
      change: { discarded: 'a.mp4' }
    })
    expect(auditedOf(route('discard'))?.of(call({}, {}))).toMatchObject({ change: { discarded: null } })
    expect(auditedOf(route('create'))?.of(call({}, { name: 'Intro' }))).toMatchObject({
      id: 'video',
      change: { created: 'Intro' }
    })
    expect(auditedOf(route('save'))?.of(call({ id: 'v1' }, { name: 'Intro' }))).toEqual({
      type: AUDIT_TARGET.Content,
      id: 'video:v1',
      change: { name: 'Intro' }
    })
    expect(auditedOf(route('save'))?.of(call({}, { name: 'Intro' }))).toMatchObject({ id: 'video:' })
    const places = { shared: 'v1', computer: { video: 'v2', player: 'tall' }, phone: { video: null, player: null } }
    expect(auditedOf(route('savePlaces'))?.of(call({ language: 'fr' }, { ...places, revision: 3 }))).toEqual({
      type: AUDIT_TARGET.Content,
      id: 'video-places:fr',
      change: places
    })
    expect(auditedOf(route('savePlaces'))?.of(call({}, places))).toMatchObject({ id: 'video-places:' })
    expect(auditedOf(route('remove'))?.of(call({ id: 'v1' }, {}))).toMatchObject({
      id: 'video:v1',
      change: { deleted: true }
    })
    expect(auditedOf(route('remove'))?.of(call({}, {}))).toMatchObject({ id: 'video:' })
    expect(auditedOf(route('create'))?.action).toBe(AUDIT_ACTION.SiteVideo)
  })

  it('sets what a language shows, for the admin and the revision that the page was made from, and refuses a language that is none of ours (I-235)', async () => {
    const places = { shared: null, computer: { video: null, player: null }, phone: { video: null, player: null } }

    await controller.savePlaces('fr', { ...places, revision: 7 }, user)

    expect(calls).toContain('savePlaces fr admin-1 7')
    calls.length = 0
    await expect(controller.savePlaces('xx', { ...places, revision: 7 }, user)).rejects.toThrow(NotFoundException)
  })

  it('hands an upload its kind, the length and the type that it says, and refuses a kind that is none', async () => {
    expect(await controller.upload('video', request({ 'content-length': '3', 'content-type': 'video/mp4' }))).toEqual({
      key: 'site-videos/k.mp4',
      bytes: 3
    })
    await controller.upload('poster', request({ 'content-length': 'many', 'content-type': 'image/jpeg' }))
    await controller.upload('poster', request({}))
    expect(calls).toEqual([
      'upload ["video"] 3 video/mp4',
      'upload ["poster"] null image/jpeg',
      'upload ["poster"] null undefined'
    ])
    await expect(controller.upload('music', request({}))).rejects.toThrow(NotFoundException)
  })

  it('ends an upload that is silent for a minute and one that takes more than fifteen, and the storage is told to stop', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] })
    let given: AbortSignal | undefined
    const slow = new AdminIntroVideosController({
      upload: (...parameters: unknown[]) => {
        given = parameters[4] as AbortSignal
        return new Promise(() => undefined)
      }
    } as unknown as IntroVideos)
    const incoming = request({ 'content-length': '3', 'content-type': 'video/mp4' }) as unknown as Readable

    void slow.upload('video', incoming as never)
    silent.at(-1)?.()
    expect(incoming.destroyed).toBe(true)
    const another = request({ 'content-length': '3', 'content-type': 'video/mp4' }) as unknown as Readable
    void slow.upload('video', another as never)
    await jest.advanceTimersByTimeAsync(15 * 60 * 1000 + 1)

    expect(given?.aborted).toBe(true)
    expect(another.destroyed).toBe(true)
    jest.useRealTimers()
  })

  it('answers the list for each change, and the refusals of the use case as the contract has them', async () => {
    expect(await controller.list()).toBe(answer)
    expect(await controller.create({} as never, user)).toBe(answer)
    expect(await controller.save('v1', { revision: 4 } as never, user)).toBe(answer)
    expect(calls.at(-1)).toBe('save v1 4')
    expect(await controller.remove('v1', user)).toBe(answer)
    expect(await controller.discard('a.mp4')).toBe(answer)
    await expect(controller.discard('refused')).rejects.toThrow(HttpException)
  })
})

describe('the open route of the intro videos (I-166)', () => {
  const file = (changes: Partial<VideoFile> = {}): VideoFile => ({
    contentType: 'video/mp4',
    bytes: 100,
    open: () => Promise.resolve(Readable.from([Buffer.from('abc')])),
    ...changes
  })
  const streams: Readable[] = []
  const route = (found: VideoFile | null): IntroVideoFilesController =>
    new IntroVideoFilesController({
      file: () =>
        Promise.resolve(
          found === null
            ? null
            : {
                ...found,
                open: async (range?: ByteRange) => {
                  const stream = await found.open(range)
                  if (stream !== null) streams.push(stream)
                  return stream
                }
              }
        )
    } as unknown as IntroVideos)

  // Each answer holds a place until its stream closes, which a reader does: the tests that read none close theirs
  afterEach(async () => {
    for (const stream of streams.splice(0)) stream.destroy()
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
  const reply = (): {
    headers: Record<string, string>
    code: number | null
    status: (code: number) => void
    setHeader: (n: string, v: string) => void
  } => {
    const held = {
      headers: {} as Record<string, string>,
      code: null as number | null,
      status: (code: number): void => {
        held.code = code
      },
      setHeader: (name: string, value: string): void => {
        held.headers[name] = value
      }
    }
    return held
  }
  const asked = (range?: string, method = 'GET'): never =>
    ({ headers: range === undefined ? {} : { range }, method }) as never

  it('is a 404 for a file that no video of the list names', async () => {
    await expect(route(null).file('x.mp4', asked(), reply())).rejects.toThrow(NotFoundException)
    await expect(route(file({ open: () => Promise.resolve(null) })).file('x.mp4', asked(), reply())).rejects.toThrow(
      NotFoundException
    )
  })

  it('sends a whole file with the headers of a file that is kept for good', async () => {
    const held = reply()

    const sent = await route(file()).file('x.mp4', asked(), held)

    expect(sent.getHeaders()).toEqual({ type: 'video/mp4', length: 100, disposition: undefined })
    expect(held.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(held.headers['accept-ranges']).toBe('bytes')
    expect(held.code).toBeNull()
  })

  it('sends the part that a range asks for, and tells which', async () => {
    const held = reply()

    const sent = await route(file()).file('x.mp4', asked('bytes=10-19'), held)

    expect(held.code).toBe(206)
    expect(held.headers['content-range']).toBe('bytes 10-19/100')
    expect(sent.getHeaders().length).toBe(10)
  })

  it('refuses a range outside the file with no header that keeps the answer', async () => {
    const held = reply()

    await expect(route(file()).file('x.mp4', asked('bytes=100-'), held)).rejects.toThrow(HttpException)

    expect(held.headers['content-range']).toBe('bytes */100')
    expect(held.headers['cache-control']).toBeUndefined()
  })

  it('answers a HEAD with the headers and no stream, and sends a poster whole with no ranges', async () => {
    const head = reply()
    const sent = await route(file()).file('x.mp4', asked(undefined, 'HEAD'), head)
    expect(sent.getHeaders().length).toBe(100)
    expect(head.headers['cache-control']).toContain('immutable')

    const poster = reply()
    const whole = await route(file({ contentType: 'image/jpeg', bytes: null })).file(
      'x.jpg',
      asked('bytes=1-2'),
      poster
    )
    expect(poster.headers['accept-ranges']).toBeUndefined()
    expect(whole.getHeaders().length).toBeUndefined()
  })

  it('sends at most sixteen files at once and a seventeenth is told to come back, and a file that ends frees its place', async () => {
    const open: Readable[] = []
    const streaming = route(
      file({
        open: () => {
          const stream = new Readable({ read: () => undefined })
          open.push(stream)
          return Promise.resolve(stream)
        }
      })
    )
    for (let each = 0; each < 16; each++) await streaming.file('x.mp4', asked(), reply())

    const full = reply()
    await expect(streaming.file('x.mp4', asked(), full)).rejects.toThrow(HttpException)
    expect(full.headers['retry-after']).toBe('5')

    open[0]?.destroy()
    await new Promise((resolve) => setTimeout(resolve, 10))
    await expect(streaming.file('x.mp4', asked(), reply())).resolves.toBeDefined()
  })

  it('frees its place when the storage fails to open the file', async () => {
    const failing = route(file({ open: () => Promise.reject(new FileStorageUnavailable('down')) }))
    for (let each = 0; each < 20; each++)
      await expect(failing.file('x.mp4', asked(), reply())).rejects.toThrow(HttpException)
  })
})
