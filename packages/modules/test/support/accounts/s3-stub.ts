import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

// A stub of an S3-compatible bucket (record 0006): the objects of one bucket in memory, put, got and deleted by the path-style requests of
// the SDK, which must be signed (an Authorization header). It imports nothing of the project and uses only what Node.js strips from
// TypeScript, so that a process can run it as it is.

export interface StubObject {
  readonly bytes: Buffer
  readonly contentType: string
}

/** What the stub answers: a status, and the object's bytes when there are any. */
interface Reply {
  readonly status: number
  readonly object?: StubObject
  /** The bytes of the object that a ranged answer holds, both counted in. */
  readonly range?: { start: number; end: number }
  /** The code of the error the SDK reads in the body of an answer that refuses. */
  readonly code?: string
}

const refuse = (status: number, code: string): Reply => ({ status, code })

export class S3Stub {
  readonly bucket = 'stub-bucket'
  readonly region = 'eu-milan-1'
  readonly accessKeyId = 'stub-access-key'
  readonly secretAccessKey = 'stub-secret-key'
  /** The objects by their keys. */
  readonly objects = new Map<string, StubObject>()
  /** The calls it took, in order: the method and the key. */
  readonly calls: string[] = []
  /** The status that answers every call in place of the stub's own answer, until a test clears it; 403 is an answer the SDK does not retry. */
  failing: number | null = null
  private readonly server: Server

  constructor() {
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const [, bucket = '', ...path] = decodeURIComponent((request.url ?? '').split('?')[0] ?? '').split('/')
        const key = path.join('/')
        const method = request.method ?? ''
        this.calls.push(`${method} ${key}`)
        const reply = this.answer(method, request.headers, bucket, key, Buffer.concat(chunks))
        if (reply.code !== undefined) {
          const body = `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${reply.code}</Code><Message>Refused by the stub</Message></Error>`
          response.writeHead(reply.status, { 'content-type': 'application/xml' }).end(body)
        } else if (reply.object !== undefined) {
          const { bytes, contentType } = reply.object
          const sent = reply.range === undefined ? bytes : bytes.subarray(reply.range.start, reply.range.end + 1)
          // A HEAD answers the size and no bytes
          response
            .writeHead(reply.status, { 'content-type': contentType, 'content-length': sent.length })
            .end(method === 'HEAD' ? undefined : sent)
        } else {
          response.writeHead(reply.status, { etag: '"stub"' }).end()
        }
      })
    })
  }

  get url(): string {
    return `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`
  }

  start(port = 0): Promise<this> {
    return new Promise((resolve) => {
      this.server.listen(port, '127.0.0.1', () => {
        resolve(this)
      })
    })
  }

  stop(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => {
      this.server.close(() => {
        resolve()
      })
    })
  }

  private answer(method: string, headers: IncomingHttpHeaders, bucket: string, key: string, body: Buffer): Reply {
    if (this.failing !== null) return refuse(this.failing, 'AccessDenied')
    const { authorization } = headers
    if (typeof authorization !== 'string' || !authorization.includes(this.accessKeyId)) {
      return refuse(403, 'AccessDenied')
    }
    if (bucket !== this.bucket) return refuse(404, 'NoSuchBucket')
    switch (method) {
      case 'PUT': {
        const contentType = headers['content-type']
        this.objects.set(key, { bytes: body, contentType: typeof contentType === 'string' ? contentType : '' })
        return { status: 200 }
      }
      case 'GET':
      case 'HEAD': {
        const object = this.objects.get(key)
        if (object === undefined) return method === 'HEAD' ? { status: 404 } : refuse(404, 'NoSuchKey')
        const asked = /^bytes=(\d+)-(\d+)$/.exec(String(headers.range ?? ''))
        if (asked === null) return { status: 200, object }
        const start = Number(asked[1])
        const end = Math.min(Number(asked[2]), object.bytes.length - 1)
        return { status: 206, object, range: { start, end } }
      }
      case 'DELETE':
        this.objects.delete(key)
        return { status: 204 }
      default:
        return refuse(405, 'MethodNotAllowed')
    }
  }
}
