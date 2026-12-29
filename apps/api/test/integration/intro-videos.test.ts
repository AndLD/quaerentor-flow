import { request as httpRequest } from 'node:http'
import { Readable } from 'node:stream'
import type { INestApplication } from '@nestjs/common'
import {
  adminIntroVideosSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  PERMISSION,
  roleSchema,
  siteVideoFileSchema,
  siteWordsSchema,
  type AdminIntroVideos,
  type IntroVideo,
  type IntroVideoDraft
} from '@quaerentor/contracts'
import { ACCESS_CONTROL, type AccessControl } from '@quaerentor/modules/access'
import type { Database } from '@quaerentor/modules/database'
import { InMemoryJobQueue } from '@quaerentor/modules/queue'
import { createApp } from '../../src/create-app.js'
import { CognitoStub } from '../../../../packages/modules/test/support/accounts/cognito-stub.js'
import { MemoryFiles } from '../../../../packages/modules/test/support/accounts/memory-files.js'
import { testServices } from '../support/services.js'
import { signedIn, signedInWithSecondFactor, stubIdentity, type SignedInUser } from '../support/signed-in.js'
import { jpegOf } from '../../../../packages/modules/test/support/site/jpeg.js'
import { createTestDatabase } from './support/test-database.js'

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(5000, 1)])
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(100, 2)])
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
const VTT = Buffer.from('WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n')

/** The files of the test: one that keeps what is put, and one that only counts the bytes of a stream and holds none, for the upload of 100 MB. */
class TestFiles extends MemoryFiles {
  counting = false
  counted = 0
  /** Runs after each chunk that the counting storage took, so that a test can make it slow. */
  onChunk: (() => Promise<void>) | null = null

  override async putStream(key: string, body: Readable, length: number, contentType: string): Promise<void> {
    if (!this.counting) return super.putStream(key, body, length, contentType)
    for await (const chunk of body) {
      this.counted += (chunk as Buffer).length
      await this.onChunk?.()
    }
  }
}

describe('the intro videos of the landing page (I-166)', () => {
  let app: INestApplication
  let url: string
  let database: Database
  let drop: () => Promise<void>
  const cognito = new CognitoStub()
  const queue = new InMemoryJobQueue()
  const files = new TestFiles()
  let OWNER: SignedInUser
  let EDITOR: SignedInUser
  let ANN: SignedInUser

  async function call(
    user: SignedInUser | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: unknown; headers: Headers }> {
    const response = await fetch(`${url}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(user && { cookie: user.cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) })
    })
    const text = await response.text()
    return {
      status: response.status,
      body: text === '' ? null : (JSON.parse(text) as unknown),
      headers: response.headers
    }
  }

  /** An upload: the raw bytes as the body, with the length they have unless the test says another. */
  async function upload(
    user: SignedInUser | null,
    kind: string,
    body: Buffer | AsyncIterable<Uint8Array>,
    type: string,
    length: number | null = Buffer.isBuffer(body) ? body.length : null
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${url}/api/admin/site-content/video-files/${kind}`, {
      method: 'POST',
      headers: {
        'content-type': type,
        ...(length !== null && { 'content-length': String(length) }),
        ...(user && { cookie: user.cookie })
      },
      body: Buffer.isBuffer(body) ? new Uint8Array(body) : Readable.from(body),
      duplex: 'half'
    })
    const text = await response.text()
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) }
  }

  /** An upload that says a length that the body does not have, which `fetch` does not send: the answer comes as soon as the API has read the headers. */
  const liar = (kind: string, type: string, said: number, bytes: Buffer): Promise<{ status: number; body: unknown }> =>
    new Promise((resolve, reject) => {
      const sent = httpRequest(
        `${url}/api/admin/site-content/video-files/${kind}`,
        {
          method: 'POST',
          headers: { 'content-type': type, 'content-length': String(said), cookie: EDITOR.cookie }
        },
        (response) => {
          const chunks: Buffer[] = []
          response.on('data', (chunk: Buffer) => chunks.push(chunk))
          response.on('end', () => {
            sent.destroy()
            resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString()) as unknown })
          })
        }
      )
      sent.on('error', reject)
      sent.write(bytes)
    })

  const keyOf = async (kind: string, bytes: Buffer, type: string): Promise<string> => {
    const sent = await upload(EDITOR, kind, bytes, type)
    expect(sent.status).toBe(200)
    return siteVideoFileSchema.parse(sent.body).key
  }

  const draftOf = async (name: string, subtitles: IntroVideoDraft['subtitles'] = {}): Promise<IntroVideoDraft> => ({
    name,
    video: await keyOf('video', MP4, 'video/mp4'),
    seconds: 12,
    shape: { width: 1080, height: 1920 },
    poster: await keyOf('poster', JPEG, 'image/jpeg'),
    subtitles
  })

  /** What a save sends of a video that the list holds: its own fields. */
  const updateOf = (
    { name, video, seconds, shape, poster, subtitles }: IntroVideo,
    revision: number | null
  ): Record<string, unknown> => ({ name, video, seconds, shape, poster, subtitles, revision })

  const NONE = { video: null, player: null }

  /** Sets what a language shows: its shared video, and the place of each device. */
  const shows = async (
    language: string,
    shared: string | null,
    computer: object = NONE,
    phone: object = NONE,
    revision?: number | null
  ): Promise<{ status: number; body: unknown }> =>
    call(EDITOR, 'PUT', `/admin/site-content/video-places/${language}`, {
      shared,
      computer,
      phone,
      revision: revision ?? (await revisionNow())
    })

  const revisionNow = async (): Promise<number | null> => (await listed()).revision

  const listed = async (): Promise<AdminIntroVideos> =>
    adminIntroVideosSchema.parse((await call(EDITOR, 'GET', '/admin/site-content/videos')).body)

  const added = async (name: string): Promise<{ id: string; draft: IntroVideoDraft }> => {
    const draft = await draftOf(name)
    const created = await call(EDITOR, 'POST', '/admin/site-content/videos', draft)
    expect(created.status).toBe(200)
    return { id: adminIntroVideosSchema.parse(created.body).videos.at(-1)?.id as string, draft }
  }

  const wordsNow = async (): Promise<ReturnType<typeof siteWordsSchema.parse>> =>
    siteWordsSchema.parse((await call(null, 'GET', '/site/texts/landing')).body)

  /** The video that each language shows on a computer. */
  const shown = async (): Promise<Record<string, string>> =>
    Object.fromEntries((await wordsNow()).introPlaces.map(({ language, computer }) => [language, computer.video]))

  beforeAll(async () => {
    const test = await createTestDatabase('api_intro_videos')
    database = test.database
    drop = test.drop
    await cognito.start()
    app = await createApp({ logger: false }, testServices({ database, identity: stubIdentity(cognito), queue, files }))
    await app.listen(0)
    url = await app.getUrl()
    OWNER = await signedInWithSecondFactor(url, cognito, 'owner@example.com')
    expect((await app.get<AccessControl>(ACCESS_CONTROL).firstSuperAdmin('owner@example.com')).ok).toBe(true)
    EDITOR = await signedInWithSecondFactor(url, cognito, 'editor@example.com')
    const role = roleSchema.parse(
      (await call(OWNER, 'POST', '/admin/roles', { name: 'editors', permissions: [PERMISSION.ContentManage] })).body
    )
    expect((await call(OWNER, 'PUT', `/admin/admins/${EDITOR.id}/roles/${role.id}`)).status).toBe(200)
    ANN = await signedIn(url, cognito, 'ann@example.com')
  })

  afterAll(async () => {
    await app.close()
    await cognito.stop()
    await drop()
  })

  it('lets content.manage upload, list and change, and nothing else', async () => {
    for (const other of [ANN, null]) {
      const status = other === null ? 401 : 403
      expect((await call(other, 'GET', '/admin/site-content/videos')).status).toBe(status)
      expect((await upload(other, 'video', MP4, 'video/mp4')).status).toBe(status)
      expect((await call(other, 'POST', '/admin/site-content/videos', {})).status).toBe(status)
      expect((await call(other, 'PUT', '/admin/site-content/videos/x', {})).status).toBe(status)
      expect((await call(other, 'DELETE', '/admin/site-content/videos/x')).status).toBe(status)
      expect((await call(other, 'DELETE', '/admin/site-content/video-files/x.mp4')).status).toBe(status)
    }
    expect(files.files.size).toBe(0)
    expect(await listed()).toMatchObject({ keeps: true, revision: null, change: null, videos: [] })
    expect((await call(ANN, 'PUT', '/admin/site-content/video-places/uk', {})).status).toBe(403)
    expect((await call(null, 'PUT', '/admin/site-content/video-places/uk', {})).status).toBe(401)
  })

  it('keeps an uploaded file only when its type, its first bytes and its length are right', async () => {
    const refused = async (kind: string, bytes: Buffer, type: string): Promise<{ status: number; code: unknown }> => {
      const sent = await upload(EDITOR, kind, bytes, type)
      return { status: sent.status, code: (sent.body as { code?: string }).code }
    }
    expect(await refused('video', JPEG, 'image/jpeg')).toEqual({ status: 422, code: API_ERROR_CODE.FileRefused })
    expect(await refused('video', JPEG, 'video/mp4')).toEqual({ status: 422, code: API_ERROR_CODE.FileRefused })
    expect(await refused('video', Buffer.from('<html>'), 'video/webm')).toEqual({
      status: 422,
      code: API_ERROR_CODE.FileRefused
    })
    expect(await refused('poster', MP4, 'image/jpeg')).toEqual({ status: 422, code: API_ERROR_CODE.FileRefused })
    expect(await refused('subtitles', JPEG, 'text/vtt')).toEqual({ status: 422, code: API_ERROR_CODE.FileRefused })
    expect(await refused('video', Buffer.alloc(0), 'video/mp4')).toMatchObject({ status: 422 })
    expect((await upload(EDITOR, 'music', MP4, 'video/mp4')).status).toBe(404)
    expect(files.files.size).toBe(0)

    const webm = await upload(EDITOR, 'video', WEBM, 'video/webm')
    expect(webm.status).toBe(200)
    expect(siteVideoFileSchema.parse(webm.body)).toMatchObject({ bytes: WEBM.length })
    expect(files.files.get(siteVideoFileSchema.parse(webm.body).key)?.contentType).toBe('video/webm')
    files.files.clear()
  })

  it('refuses a file one byte over what its kind may be, and an upload that says no length, before it reads the body', async () => {
    const before = files.calls.length
    const tooLarge = await liar('video', 'video/mp4', 100 * 1024 * 1024 + 1, MP4)
    expect(tooLarge.status).toBe(413)
    expect((tooLarge.body as { code: string }).code).toBe(API_ERROR_CODE.FileTooLarge)
    expect((await liar('poster', 'image/jpeg', 512 * 1024 + 1, JPEG)).status).toBe(413)
    expect(files.calls.slice(before)).toEqual([])

    const chunked = await upload(EDITOR, 'video', Readable.from([MP4]), 'video/mp4', null)
    expect(chunked.status).toBe(411)
    expect((chunked.body as { code: string }).code).toBe(API_ERROR_CODE.LengthRequired)
  })

  it('keeps no file when the connection is cut in the middle of the body', async () => {
    const before = files.files.size
    await new Promise<void>((resolve) => {
      const cut = httpRequest(
        `${url}/api/admin/site-content/video-files/video`,
        {
          method: 'POST',
          headers: {
            'content-type': 'video/mp4',
            'content-length': String(MP4.length + 100_000),
            cookie: EDITOR.cookie
          }
        },
        () => {
          resolve()
        }
      )
      cut.on('error', () => {
        resolve()
      })
      cut.write(MP4)
      setTimeout(() => {
        cut.destroy()
        resolve()
      }, 150)
    })
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(files.files.size).toBe(before)
    expect((await call(EDITOR, 'GET', '/admin/site-content/videos')).status).toBe(200)
  })

  it('counts the bytes of 100 MB as they arrive, and holds back what the storage has not taken', async () => {
    const total = 100 * 1024 * 1024
    const chunk = Buffer.alloc(1024 * 1024, 5)
    let sent = 0
    async function* body(): AsyncGenerator<Uint8Array> {
      await Promise.resolve()
      yield MP4.subarray(0, 13)
      sent = 13
      while (sent < total) {
        const part = chunk.subarray(0, Math.min(chunk.length, total - sent))
        sent += part.length
        yield part
      }
    }
    // The storage takes 8 MB, then stops for a while: a body that was held whole in memory would be sent by then, and one that is streamed is not
    let ahead = -1
    files.counting = true
    files.counted = 0
    files.onChunk = async () => {
      if (ahead >= 0 || files.counted < 8 * 1024 * 1024) return
      await new Promise((resolve) => setTimeout(resolve, 1500))
      ahead = sent - files.counted
    }

    const answer = await upload(EDITOR, 'video', body(), 'video/mp4', total)

    files.counting = false
    files.onChunk = null
    expect(answer.status).toBe(200)
    expect(files.counted).toBe(total)
    // What the sockets and the streams hold between the client and the storage: a few megabytes, not the 92 that are left
    expect(ahead).toBeGreaterThan(0)
    expect(ahead).toBeLessThan(32 * 1024 * 1024)
    expect(await liar('video', 'video/mp4', total + 1, MP4)).toMatchObject({ status: 413 })
  })

  it('adds a video with no language, so that the website does not change until one is ticked, and logs each change', async () => {
    const draft = await draftOf('Intro', { uk: await keyOf('subtitles', VTT, 'text/vtt') })

    const created = await call(EDITOR, 'POST', '/admin/site-content/videos', draft)

    expect(created.status).toBe(200)
    const list = adminIntroVideosSchema.parse(created.body)
    expect(list.videos).toHaveLength(1)
    expect(list.videos[0]).toMatchObject({
      name: 'Intro',
      languages: [],
      type: 'video/mp4',
      bytes: MP4.length,
      shape: { width: 1080, height: 1920 }
    })
    expect(list.change?.changedBy?.email).toBe('editor@example.com')
    expect(await shown()).toEqual({})
    expect(await database.auditEntry.count({ where: { action: AUDIT_ACTION.SiteVideo } })).toBe(1)
    expect(await database.auditEntry.count({ where: { action: AUDIT_ACTION.SiteVideoFile } })).toBeGreaterThan(0)
  })

  it('shows a video in the languages that are given it on both devices, and moves a language from the video that had it', async () => {
    const first = (await listed()).videos[0] as IntroVideo
    const second = await added('Second')

    expect((await shows('uk', first.id)).status).toBe(200)
    expect((await shows('en', first.id)).status).toBe(200)
    expect(await shown()).toEqual({ uk: first.id, en: first.id })

    const moved = await shows('en', second.id)
    expect(moved.status).toBe(200)
    expect(adminIntroVideosSchema.parse(moved.body).videos.map(({ languages }) => languages)).toEqual([['uk'], ['en']])
    expect(await shown()).toEqual({ uk: first.id, en: second.id })

    const landing = await call(null, 'GET', '/site/texts/landing')
    const words = siteWordsSchema.parse(landing.body)
    expect(words.introVideos.find(({ id }) => id === first.id)?.subtitles).toEqual(first.subtitles)
    expect(landing.headers.get('cache-control')).toBe('no-store')
  })

  it('has another video for a phone or for a computer, and a player for each, and the way back to the shared one (I-235)', async () => {
    const [first, second] = (await listed()).videos as [IntroVideo, IntroVideo]

    const answer = await shows('uk', first.id, { video: null, player: 'tall' }, { video: second.id, player: 'square' })

    expect(answer.status).toBe(200)
    expect(adminIntroVideosSchema.parse(answer.body).places.find(({ language }) => language === 'uk')).toEqual({
      language: 'uk',
      computer: { video: null, player: 'tall' },
      phone: { video: second.id, player: 'square' }
    })
    const words = await wordsNow()
    expect(words.introPlaces.find(({ language }) => language === 'uk')).toEqual({
      language: 'uk',
      computer: { video: first.id, player: 'tall' },
      phone: { video: second.id, player: 'square' }
    })
    expect(words.introVideos.map(({ id }) => id).sort()).toEqual([first.id, second.id].sort())

    await shows('uk', first.id)

    expect((await wordsNow()).introPlaces.find(({ language }) => language === 'uk')).toEqual({
      language: 'uk',
      computer: { video: first.id, player: null },
      phone: { video: first.id, player: null }
    })
    const entries = await database.auditEntry.findMany({
      where: { action: AUDIT_ACTION.SiteVideo, targetId: 'video-places:uk' },
      select: { change: true },
      orderBy: { at: 'desc' },
      take: 2
    })
    expect(entries.map(({ change }) => change)).toEqual([
      { shared: first.id, computer: NONE, phone: NONE },
      {
        shared: first.id,
        computer: { video: null, player: 'tall' },
        phone: { video: second.id, player: 'square' }
      }
    ])
  })

  it('keeps the list as the version before read it: its videos name the shared languages and the players of the first (I-235)', async () => {
    const [first] = (await listed()).videos as [IntroVideo]
    await shows('uk', first.id, { video: null, player: 'wide' }, { video: null, player: 'tall' })

    const stored = (await database.siteDocument.findUniqueOrThrow({ where: { key: 'intro-videos' } })).document as {
      videos: Record<string, unknown>[]
    }

    // No key that the strict list of the version before does not know
    const known = [
      'id',
      'name',
      'video',
      'seconds',
      'shape',
      'computerPlayer',
      'phonePlayer',
      'poster',
      'subtitles',
      'languages',
      'type',
      'bytes'
    ]
    for (const video of stored.videos) expect(Object.keys(video).filter((key) => !known.includes(key))).toEqual([])
    expect(stored.videos[0]).toMatchObject({ languages: ['uk'], computerPlayer: 'wide', phonePlayer: 'tall' })
    expect(Object.keys(stored).sort()).toEqual(['revision', 'videos'])
    expect(await database.siteDocument.findUniqueOrThrow({ where: { key: 'intro-video-places' } })).toMatchObject({
      document: {
        places: expect.arrayContaining([
          { language: 'uk', computer: { video: null, player: 'wide' }, phone: { video: null, player: 'tall' } }
        ]) as unknown[]
      }
    })
    await shows('uk', first.id)
  })

  it('serves a video of the list by ranges, and the poster and the subtitles whole, to anyone', async () => {
    const first = (await listed()).videos[0] as IntroVideo
    const get = (key: string, headers: Record<string, string> = {}): Promise<Response> =>
      fetch(`${url}/api/files/${key}`, { headers })

    const whole = await get(first.video)
    expect(whole.status).toBe(200)
    expect(whole.headers.get('content-type')).toBe('video/mp4')
    expect(whole.headers.get('accept-ranges')).toBe('bytes')
    expect(whole.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(whole.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await whole.arrayBuffer())).toEqual(MP4)

    const part = await get(first.video, { range: 'bytes=10-19' })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe(`bytes 10-19/${String(MP4.length)}`)
    expect(part.headers.get('content-length')).toBe('10')
    expect(Buffer.from(await part.arrayBuffer())).toEqual(MP4.subarray(10, 20))

    const tail = await get(first.video, { range: 'bytes=5000-' })
    expect(tail.status).toBe(206)
    expect(Buffer.from(await tail.arrayBuffer())).toEqual(MP4.subarray(5000))
    const last = await get(first.video, { range: 'bytes=-8' })
    expect(Buffer.from(await last.arrayBuffer())).toEqual(MP4.subarray(MP4.length - 8))
    const beyond = await get(first.video, { range: `bytes=${String(MP4.length)}-` })
    expect(beyond.status).toBe(416)
    expect(beyond.headers.get('content-range')).toBe(`bytes */${String(MP4.length)}`)
    // An error is never kept for a year
    expect(beyond.headers.get('cache-control') ?? '').not.toContain('immutable')
    await beyond.arrayBuffer()
    // A header that is not one range of bytes is not one: the whole file
    const odd = await get(first.video, { range: 'bytes=0-1,3-4' })
    expect(odd.status).toBe(200)
    await odd.arrayBuffer()
    const head = await fetch(`${url}/api/files/${first.video}`, { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(head.headers.get('content-length')).toBe(String(MP4.length))

    const poster = await get(first.poster)
    expect(poster.headers.get('content-type')).toBe('image/jpeg')
    expect(Buffer.from(await poster.arrayBuffer())).toEqual(JPEG)
    const subtitles = await get(first.subtitles.uk as string)
    expect(subtitles.headers.get('content-type')).toBe('text/vtt; charset=utf-8')
    expect(Buffer.from(await subtitles.arrayBuffer())).toEqual(VTT)
  })

  it('serves nothing that no video of the list names: a stray upload, another name, a path', async () => {
    const stray = await keyOf('video', MP4, 'video/mp4')
    const answers = await Promise.all(
      [
        stray,
        'site-videos/00000000-0000-4000-8000-000000000000.mp4',
        'site-videos/..%2F..%2Fsecret.mp4',
        'site-videos/notes.txt',
        'site/00000000-0000-4000-8000-000000000000.jpg'
      ].map(async (key) => (await fetch(`${url}/api/files/${key}`)).status)
    )

    expect(answers).toEqual([404, 404, 404, 404, 404])
    expect((await fetch(`${url}/api/files/${stray}`, { headers: { range: 'bytes=0-1' } })).status).toBe(404)
    await call(EDITOR, 'DELETE', `/admin/site-content/video-files/${stray.split('/')[1] as string}`)
    expect(files.files.has(stray)).toBe(false)
  })

  it('refuses to discard the file of a video, and a video that names a file that is not there or that another video names', async () => {
    const first = (await listed()).videos[0] as IntroVideo
    const discard = await call(
      EDITOR,
      'DELETE',
      `/admin/site-content/video-files/${first.video.split('/')[1] as string}`
    )
    expect(discard.status).toBe(409)
    expect((discard.body as { code: string }).code).toBe(API_ERROR_CODE.VideoInUse)

    const draft = await draftOf('Missing')
    files.files.delete(draft.poster)
    const missing = await call(EDITOR, 'POST', '/admin/site-content/videos', draft)
    expect(missing.status).toBe(422)
    expect((missing.body as { code: string }).code).toBe(API_ERROR_CODE.VideoFileMissing)
    const taken = await call(EDITOR, 'POST', '/admin/site-content/videos', {
      ...(await draftOf('Taken')),
      video: first.video
    })
    expect(taken.status).toBe(409)
    const unknown = await call(
      EDITOR,
      'PUT',
      '/admin/site-content/videos/00000000-0000-4000-8000-0000000000ff',
      updateOf(first, await revisionNow())
    )
    expect(unknown.status).toBe(404)
    expect((await call(EDITOR, 'POST', '/admin/site-content/videos', { ...draft, name: ' ' })).status).toBe(400)
    const gone = '00000000-0000-4000-8000-0000000000ff'
    expect((await shows('uk', gone)).status).toBe(404)
    expect((await shows('uk', first.id, { video: gone, player: null })).status).toBe(404)
    // Refused before it is read: a language with no shared video has none of its own for a device, a player is one of three, a language is one of ours
    expect((await shows('uk', null, { video: first.id, player: null })).status).toBe(400)
    expect((await shows('uk', first.id, { video: null, player: 'round' })).status).toBe(400)
    expect((await shows('uk', first.id, NONE, { video: 'not-an-id', player: null })).status).toBe(400)
    expect((await shows('xx', first.id)).status).toBe(404)
    expect((await call(EDITOR, 'PUT', '/admin/site-content/video-places/uk', { shared: first.id })).status).toBe(400)
    // A page made before another admin's save is told to reload, and changes nothing
    const stale = await call(EDITOR, 'PUT', `/admin/site-content/videos/${first.id}`, updateOf(first, 0))
    expect(stale.status).toBe(409)
    expect((stale.body as { code: string }).code).toBe(API_ERROR_CODE.VersionConflict)
    const staleLanguage = await shows('uk', first.id, NONE, NONE, 0)
    expect(staleLanguage.status).toBe(409)
    expect((staleLanguage.body as { code: string }).code).toBe(API_ERROR_CODE.VersionConflict)
  })

  it('does not lose a video when two admins add one at once, and ends at 24 videos', async () => {
    const [one, other] = await Promise.all([draftOf('One'), draftOf('Other')])

    const answers = await Promise.all([
      call(EDITOR, 'POST', '/admin/site-content/videos', one),
      call(EDITOR, 'POST', '/admin/site-content/videos', other)
    ])

    expect(answers.map(({ status }) => status)).toEqual([200, 200])
    const names = (await listed()).videos.map(({ name }) => name)
    expect(names).toEqual(expect.arrayContaining(['One', 'Other']))
    expect(names).toHaveLength(4)
    for (let each = 0; each < 20; each++) await added(`More ${String(each)}`)
    const full = await call(EDITOR, 'POST', '/admin/site-content/videos', await draftOf('Twenty-fifth'))
    expect(full.status).toBe(422)
    expect((full.body as { code: string }).code).toBe(API_ERROR_CODE.TooManyVideos)
  })

  it('deletes a video at once: its languages show the picture again, its files are gone, and none is served', async () => {
    const first = (await listed()).videos[0] as IntroVideo
    expect(Object.keys(await shown())).toContain('uk')
    const names = [first.video, first.poster, ...Object.values(first.subtitles)]

    const deleted = await call(EDITOR, 'DELETE', `/admin/site-content/videos/${first.id}`)

    expect(deleted.status).toBe(200)
    expect((await shown())['uk']).toBeUndefined()
    for (const key of names) {
      expect(files.files.has(key)).toBe(false)
      expect((await fetch(`${url}/api/files/${key}`)).status).toBe(404)
    }
    expect((await call(EDITOR, 'DELETE', `/admin/site-content/videos/${first.id}`)).status).toBe(404)
  })

  it('refuses a shape that is no whole number in the bounds, or that is half given, and takes a video with none (I-229)', async () => {
    const draft = await draftOf('Shapes')
    const refused = async (shape: unknown): Promise<number> =>
      (await call(EDITOR, 'POST', '/admin/site-content/videos', { ...draft, shape })).status

    expect(await refused({ width: 1080.5, height: 1920 })).toBe(400)
    expect(await refused({ width: 8, height: 1920 })).toBe(400)
    expect(await refused({ width: 1080, height: 9000 })).toBe(400)
    expect(await refused({ width: 1080 })).toBe(400)
    expect(await refused({ width: 1080, height: 1920, depth: 1 })).toBe(400)
    const without = await call(EDITOR, 'POST', '/admin/site-content/videos', { ...draft, shape: undefined })
    expect(without.status).toBe(200)
    expect(adminIntroVideosSchema.parse(without.body).videos.at(-1)?.shape).toBeNull()
  })

  it('tells the shape of a video that was stored before from its poster, with the document as it was (I-229)', async () => {
    const poster = 'site-videos/00000000-0000-4000-8000-0000000000e2.jpg'
    const video = 'site-videos/00000000-0000-4000-8000-0000000000e1.mp4'
    files.files.set(poster, { bytes: jpegOf(1080, 1080), contentType: 'image/jpeg' })
    files.files.set(video, { bytes: MP4, contentType: 'video/mp4' })
    const document = {
      revision: 40,
      videos: [
        {
          id: '00000000-0000-4000-8000-0000000000e0',
          name: 'Before the shape',
          video,
          seconds: 20,
          poster,
          subtitles: {},
          languages: ['pl'],
          type: 'video/mp4',
          bytes: MP4.length
        }
      ]
    }
    await database.siteDocument.upsert({
      where: { key: 'intro-videos' },
      create: { key: 'intro-videos', document, updatedAt: new Date() },
      update: { document, updatedAt: new Date() }
    })

    const words = siteWordsSchema.parse((await call(null, 'GET', '/site/texts/landing')).body)
    expect(words.introVideos).toEqual([expect.objectContaining({ shape: { width: 1080, height: 1080 } })])
    expect(words.introPlaces.map(({ language }) => language)).toEqual(['pl'])
    expect((await listed()).videos[0]?.shape).toEqual({ width: 1080, height: 1080 })
    expect((await database.siteDocument.findUniqueOrThrow({ where: { key: 'intro-videos' } })).document).toEqual(
      document
    )
  })

  it('moves what I-229 and I-230 stored by itself: each language shows its video on both devices with the two players that it had, and the website looks the same (I-235)', async () => {
    const poster = 'site-videos/00000000-0000-4000-8000-0000000000f2.jpg'
    const video = 'site-videos/00000000-0000-4000-8000-0000000000f1.mp4'
    const other = 'site-videos/00000000-0000-4000-8000-0000000000f4.mp4'
    files.files.set(poster, { bytes: jpegOf(1080, 1920), contentType: 'image/jpeg' })
    files.files.set(video, { bytes: MP4, contentType: 'video/mp4' })
    files.files.set(other, { bytes: MP4, contentType: 'video/mp4' })
    const stored = (id: string, key: string, languages: string[], players: object): object => ({
      id,
      name: 'Stored',
      video: key,
      seconds: 20,
      shape: { width: 1080, height: 1920 },
      poster,
      subtitles: {},
      languages,
      type: 'video/mp4',
      bytes: MP4.length,
      ...players
    })
    const document = {
      revision: 50,
      videos: [
        stored('00000000-0000-4000-8000-0000000000f0', video, ['pl', 'de'], {
          computerPlayer: 'tall',
          phonePlayer: 'square'
        }),
        stored('00000000-0000-4000-8000-0000000000f3', other, ['fr'], {})
      ]
    }
    await database.siteDocument.deleteMany({ where: { key: 'intro-video-places' } })
    await database.siteDocument.upsert({
      where: { key: 'intro-videos' },
      create: { key: 'intro-videos', document, updatedAt: new Date() },
      update: { document, updatedAt: new Date() }
    })

    const words = await wordsNow()
    expect(words.introPlaces).toEqual([
      {
        language: 'fr',
        computer: { video: '00000000-0000-4000-8000-0000000000f3', player: null },
        phone: { video: '00000000-0000-4000-8000-0000000000f3', player: null }
      },
      {
        language: 'de',
        computer: { video: '00000000-0000-4000-8000-0000000000f0', player: 'tall' },
        phone: { video: '00000000-0000-4000-8000-0000000000f0', player: 'square' }
      },
      {
        language: 'pl',
        computer: { video: '00000000-0000-4000-8000-0000000000f0', player: 'tall' },
        phone: { video: '00000000-0000-4000-8000-0000000000f0', player: 'square' }
      }
    ])
    expect(await database.siteDocument.findUnique({ where: { key: 'intro-video-places' } })).toBeNull()
    expect((await database.siteDocument.findUniqueOrThrow({ where: { key: 'intro-videos' } })).document).toEqual(
      document
    )
    expect((await listed()).places.find(({ language }) => language === 'pl')).toEqual({
      language: 'pl',
      computer: { video: null, player: 'tall' },
      phone: { video: null, player: 'square' }
    })

    // The first save of anything keeps the places, and the page shows the same
    await call(EDITOR, 'POST', '/admin/site-content/videos', await draftOf('After the move'))

    expect(await database.siteDocument.findUnique({ where: { key: 'intro-video-places' } })).not.toBeNull()
    expect((await wordsNow()).introPlaces).toEqual(words.introPlaces)
  })

  it('reads a video with no shape and no player, stored before I-229, as the website showed it (I-229, I-235)', async () => {
    const poster = 'site-videos/00000000-0000-4000-8000-0000000000e5.jpg'
    files.files.set(poster, { bytes: JPEG, contentType: 'image/jpeg' })
    const document = {
      revision: 60,
      videos: [
        {
          id: '00000000-0000-4000-8000-0000000000e4',
          name: 'Oldest',
          video: 'site-videos/00000000-0000-4000-8000-0000000000e3.mp4',
          seconds: 20,
          poster,
          subtitles: {},
          languages: ['pl'],
          type: 'video/mp4',
          bytes: MP4.length
        }
      ]
    }
    await database.siteDocument.deleteMany({ where: { key: 'intro-video-places' } })
    await database.siteDocument.update({ where: { key: 'intro-videos' }, data: { document } })

    expect(await wordsNow()).toMatchObject({
      introVideos: [{ id: '00000000-0000-4000-8000-0000000000e4', shape: null }],
      introPlaces: [{ language: 'pl', computer: { player: null }, phone: { player: null } }]
    })
    expect((await database.siteDocument.findUniqueOrThrow({ where: { key: 'intro-videos' } })).document).toEqual(
      document
    )
  })

  it('goes back to the shared video of a device whose own video is deleted, and shows the picture where the shared one is (I-235)', async () => {
    await database.siteDocument.deleteMany({ where: { key: { in: ['intro-videos', 'intro-video-places'] } } })
    const first = await added('Shared')
    const second = await added('Own')
    await shows('uk', first.id, NONE, { video: second.id, player: 'square' })
    await shows('en', second.id)

    const deleted = await call(EDITOR, 'DELETE', `/admin/site-content/videos/${second.id}`)

    expect(deleted.status).toBe(200)
    expect(adminIntroVideosSchema.parse(deleted.body).places.find(({ language }) => language === 'uk')).toEqual({
      language: 'uk',
      computer: NONE,
      phone: { video: null, player: 'square' }
    })
    expect((await wordsNow()).introPlaces).toEqual([
      {
        language: 'uk',
        computer: { video: first.id, player: null },
        phone: { video: first.id, player: 'square' }
      }
    ])
  })

  it('does not lose the choice of one admin when two admins set two languages at once (I-235)', async () => {
    const [first] = (await listed()).videos as [IntroVideo]
    const revision = await revisionNow()

    const answers = await Promise.all([
      shows('de', first.id, { video: null, player: 'tall' }, NONE, revision),
      shows('fr', first.id, NONE, { video: null, player: 'square' }, revision)
    ])

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409])
    const places = (await listed()).places
    const winner = answers[0].status === 200 ? 'de' : 'fr'
    expect(places.find(({ language }) => language === winner)).not.toEqual({
      language: winner,
      computer: NONE,
      phone: NONE
    })
    expect((await listed()).videos.find(({ id }) => id === first.id)?.languages).toContain(winner)
  })

  it('fails the upload with files_unavailable when the storage gives no answer', async () => {
    files.failing.add('putStream')
    const sent = await upload(EDITOR, 'video', MP4, 'video/mp4')
    files.failing.clear()

    expect(sent.status).toBe(503)
    expect((sent.body as { code: string }).code).toBe(API_ERROR_CODE.FilesUnavailable)
  })
})
