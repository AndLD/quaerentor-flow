/**
 * @jest-environment node
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { CONTENT_KEY, type ContentAccessKind } from '@quaerentor/contracts'
import { contentMediaPath, rangeOf, serveContentMedia } from '../../src/lib/site/content-media'

const KEY = CONTENT_KEY.SocialProject
const BYTES = Buffer.from('0123456789')
let root: string

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'content-media-'))
  mkdirSync(path.join(root, KEY))
  writeFileSync(path.join(root, KEY, 'cover.jpg'), BYTES)
  writeFileSync(path.join(root, KEY, 'intro.mp4'), BYTES)
  writeFileSync(path.join(root, KEY, 'empty.png'), '')
  writeFileSync(path.join(root, KEY, 'notes.txt'), 'not media')
  writeFileSync(path.join(root, 'secret.jpg'), 'outside the entry’s folder')
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

const readAs = (access: ContentAccessKind | null) => (): Promise<ReadonlyMap<typeof KEY, ContentAccessKind>> =>
  Promise.resolve(new Map(access === null ? [] : [[KEY, access]]))

const get = (
  file: string,
  access: ContentAccessKind | null,
  headers: Record<string, string> = {},
  key = KEY
): Promise<Response> =>
  serveContentMedia(new Request(`http://web.test${contentMediaPath(KEY, file)}`, { headers }), key, file, {
    root,
    read: readAs(access)
  })

describe('the pictures and videos of the public content (task 14.14)', () => {
  it('names the address of a file of an entry', () => {
    expect(contentMediaPath(KEY, 'cover.jpg')).toBe('/content-media/social-project/cover.jpg')
  })

  it('serves a file of visible content to everyone, asked again at every use', async () => {
    const answer = await get('cover.jpg', 'visible')

    expect(answer.status).toBe(200)
    expect(Buffer.from(await answer.arrayBuffer())).toEqual(BYTES)
    expect(answer.headers.get('content-type')).toBe('image/jpeg')
    expect(answer.headers.get('content-length')).toBe('10')
    expect(answer.headers.get('cache-control')).toBe('private, no-cache')
    expect(answer.headers.get('x-robots-tag')).toBeNull()
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('answers a visitor of hidden content the same 404 as for a file that is not there, and keeps it from every cache', async () => {
    const hidden = await get('cover.jpg', null)
    const absent = await get('missing.jpg', 'visible')

    expect(hidden.status).toBe(404)
    expect(absent.status).toBe(404)
    expect(await hidden.text()).toBe(await absent.text())
    expect([...hidden.headers]).toEqual([...absent.headers])
    expect(hidden.headers.get('cache-control')).toBe('no-store')
  })

  it('serves hidden content to an admin who previews it, kept by no one and kept out of the search engines', async () => {
    const answer = await get('intro.mp4', 'preview')

    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('video/mp4')
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    expect(answer.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  })

  it.each([
    ['a path out of the folder', '..%2Fsecret.jpg'],
    ['a path with a separator', '../secret.jpg'],
    ['a file that is not a picture or a video', 'notes.txt'],
    ['a file with no ending', 'cover'],
    ['a name that starts with a dot', '.cover.jpg'],
    ['a name that is far too long', `${'a'.repeat(120)}.jpg`]
  ])('does not serve %s', async (_what, file) => {
    expect((await get(file, 'visible')).status).toBe(404)
    expect((await get(file, 'preview')).status).toBe(404)
  })

  it('does not serve a key that is not in the catalog', async () => {
    expect((await get('cover.jpg', 'visible', {}, 'unknown' as typeof KEY)).status).toBe(404)
  })

  it('serves the ranges that a player asks for, and refuses one beyond the file', async () => {
    const part = await get('intro.mp4', 'visible', { range: 'bytes=2-5' })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(await part.text()).toBe('2345')

    const tail = await get('intro.mp4', 'visible', { range: 'bytes=-3' })
    expect(await tail.text()).toBe('789')

    const beyond = await get('intro.mp4', 'visible', { range: 'bytes=20-30' })
    expect(beyond.status).toBe(416)
    expect(beyond.headers.get('content-range')).toBe('bytes */10')
  })

  it('answers 304 to a copy that is still the file, and still asks whether the content is visible first', async () => {
    const first = await get('cover.jpg', 'visible')
    const tag = first.headers.get('etag') ?? ''

    expect((await get('cover.jpg', 'visible', { 'if-none-match': tag })).status).toBe(304)
    // A browser that holds the file asks again after the content was hidden, and is told there is nothing
    expect((await get('cover.jpg', null, { 'if-none-match': tag })).status).toBe(404)
  })

  it('serves an empty file with no body, and a HEAD with none either', async () => {
    const empty = await get('empty.png', 'visible')
    expect(empty.status).toBe(200)
    expect(empty.headers.get('content-length')).toBe('0')

    const head = await serveContentMedia(new Request('http://web.test/x', { method: 'HEAD' }), KEY, 'cover.jpg', {
      root,
      read: readAs('visible')
    })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
  })
})

describe('the range of a request', () => {
  it.each([
    [null, null],
    ['items=0-1', null],
    ['bytes=-', null],
    ['bytes=0-4,6-8', null],
    ['bytes=2-', { start: 2, end: 9 }],
    ['bytes=0-99', { start: 0, end: 9 }],
    ['bytes=-100', { start: 0, end: 9 }],
    ['bytes=5-2', 'unsatisfiable'],
    ['bytes=10-', 'unsatisfiable']
  ])('reads %s as %j', (header, expected) => {
    expect(rangeOf(header, 10)).toEqual(expected)
  })
})
