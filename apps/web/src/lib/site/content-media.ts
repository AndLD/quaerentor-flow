import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { CONTENT_ACCESS, type ContentKey, contentKeySchema } from '@quaerentor/contracts'
import { type ContentAccessMap, readContentAccess } from './content'

/**
 * Where the pictures and videos of the content are kept: one folder for each key of the catalog, outside `public`, which the server serves to
 * anyone. The image of the web app copies it beside the server (`deploy/service/Dockerfile`); the server runs with the app's folder as its own.
 */
export const CONTENT_MEDIA_ROOT = path.join(process.cwd(), 'content-media')

/** The address of a file of an entry's folder: what a page of that content puts in its `src`. */
export const contentMediaPath = (key: ContentKey, file: string): string => `/content-media/${key}/${file}`

/** The files that are served, by their ending: pictures and videos only. */
const MEDIA_TYPES: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
}

/** A name with no path in it: letters, digits, dots, hyphens and underscores, not starting with a dot. */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/

const RANGE = /^bytes=(\d*)-(\d*)$/

/** The answer for what is hidden, absent or not served: one answer for all, so that no one learns which of them it is. */
const absent = (): Response => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })

/** The bytes a `Range` header asks for of a file of `size` bytes: none for a header that asks for none or that is not one range. */
export function rangeOf(header: string | null, size: number): { start: number; end: number } | 'unsatisfiable' | null {
  const match = header === null ? null : RANGE.exec(header.trim())
  if (match === null) return null
  const [, first = '', last = ''] = match
  if (first === '' && last === '') return null
  const start = first === '' ? Math.max(size - Number(last), 0) : Number(first)
  const end = first === '' || last === '' ? size - 1 : Math.min(Number(last), size - 1)
  return start > end || start >= size ? 'unsatisfiable' : { start, end }
}

interface Options {
  readonly root?: string
  readonly read?: () => Promise<ContentAccessMap>
}

/**
 * A picture or a video of an entry of the catalog (task 14.14), for the visitor of the request. Hidden from a visitor by its own address too:
 * the file is served to everyone while the entry is visible, and while it is hidden to an admin who may preview it only; to anyone else the
 * answer is the same 404 as for a file that is not there. The answer is never kept by a shared cache, and a browser's copy is asked again
 * every time, so that hiding the entry takes the file away at once. A video is served by ranges, which its player asks for.
 */
export async function serveContentMedia(
  request: Request,
  keyName: string,
  file: string,
  { root = CONTENT_MEDIA_ROOT, read = readContentAccess }: Options = {}
): Promise<Response> {
  const key = contentKeySchema.safeParse(keyName)
  const type = MEDIA_TYPES[path.extname(file).toLowerCase()]
  if (!key.success || type === undefined || !FILE_NAME.test(file)) return absent()
  const access = (await read()).get(key.data)
  if (access === undefined) return absent()
  const location = path.join(root, key.data, file)
  const found = await stat(location).catch(() => null)
  if (found === null || !found.isFile()) return absent()

  const tag = `W/"${found.size.toString(16)}-${Math.trunc(found.mtimeMs).toString(16)}"`
  const headers = new Headers({
    'content-type': type,
    'accept-ranges': 'bytes',
    etag: tag,
    // A preview is for the admin alone, kept by no one; a visible file is asked again at every use, which is cheap with the tag
    'cache-control': access === CONTENT_ACCESS.Preview ? 'private, no-store' : 'private, no-cache',
    vary: 'Cookie',
    'x-content-type-options': 'nosniff',
    ...(access === CONTENT_ACCESS.Preview && { 'x-robots-tag': 'noindex, nofollow' })
  })
  if (request.headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers })

  const range = rangeOf(request.headers.get('range'), found.size)
  if (range === 'unsatisfiable') {
    headers.set('content-range', `bytes */${String(found.size)}`)
    return new Response(null, { status: 416, headers })
  }
  const { start, end } = range ?? { start: 0, end: found.size - 1 }
  headers.set('content-length', String(found.size === 0 ? 0 : end - start + 1))
  if (range !== null) headers.set('content-range', `bytes ${String(start)}-${String(end)}/${String(found.size)}`)
  const body =
    found.size === 0 || request.method === 'HEAD'
      ? null
      : (Readable.toWeb(createReadStream(location, { start, end })) as ReadableStream<Uint8Array>)
  return new Response(body, { status: range === null ? 200 : 206, headers })
}
