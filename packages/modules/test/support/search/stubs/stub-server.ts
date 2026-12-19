import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

/** A request a stub server received, as the tests read it. */
export interface RecordedRequest {
  readonly method: string
  /** The path, without the query. */
  readonly path: string
  readonly query: Readonly<Record<string, string>>
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  /** The body parsed as JSON or as a form; `undefined` when it is empty or of another kind. */
  readonly body: unknown
  /** When the stub received it, in the time of the test process. */
  readonly receivedAt: Date
}

/** What a route answers: a status and a JSON body, or a body of text sent as it is with its content type (a feed, a page). */
export interface StubReply {
  readonly status: number
  readonly body: unknown
  readonly contentType?: string
  /** Breaks the connection instead of answering, as a network that fails does. */
  readonly broken?: boolean
}

/** Answers one request; it may wait, and gets a signal that aborts when the client goes away or the server closes. */
export type StubHandler = (request: RecordedRequest, closing: AbortSignal) => StubReply | Promise<StubReply>

const DEFAULT_WAIT_MS = 5000

interface Waiter {
  readonly matches: (request: RecordedRequest) => boolean
  readonly resolve: (request: RecordedRequest) => void
}

function parseBody(raw: string, contentType: string | undefined): unknown {
  if (raw.length === 0) {
    return undefined
  }
  if (contentType?.includes('application/json')) {
    return JSON.parse(raw) as unknown
  }
  if (contentType?.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw))
  }
  return undefined
}

async function readBody(message: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of message) {
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * A local HTTP server that stands for an external service in the tests (stack §4): it records every request and answers it with the handler
 * of the subclass. It listens on a free port of 127.0.0.1; `url` is its address once `start` has resolved.
 */
export abstract class StubServer {
  private readonly server: Server = createServer((message, response) => {
    void this.serve(message, response)
  })
  private readonly closing = new AbortController()
  private readonly recorded: RecordedRequest[] = []
  private waiters: Waiter[] = []

  /** Every request received so far, oldest first. */
  get requests(): readonly RecordedRequest[] {
    return this.recorded
  }

  get url(): string {
    const address = this.server.address() as AddressInfo | null
    if (!address) {
      throw new Error('The stub server is not listening: await start() first')
    }
    return `http://127.0.0.1:${String(address.port)}`
  }

  /** Answers a request the server received; the subclass routes it. */
  protected abstract handle(request: RecordedRequest, closing: AbortSignal): StubReply | Promise<StubReply>

  start(): Promise<this> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(0, '127.0.0.1', () => {
        resolve(this)
      })
    })
  }

  /** Ends the requests still waiting, then closes the server. */
  async stop(): Promise<void> {
    this.closing.abort()
    this.server.closeAllConnections()
    await new Promise<void>((resolve) => {
      this.server.close(() => {
        resolve()
      })
    })
  }

  /** Forgets the recorded requests, so a test reads only its own. */
  clearRequests(): void {
    this.recorded.length = 0
  }

  /** Resolves with the first request, already received or still to come, that matches; rejects after `timeoutMs`. */
  waitForRequest(
    matches: (request: RecordedRequest) => boolean,
    timeoutMs = DEFAULT_WAIT_MS
  ): Promise<RecordedRequest> {
    const found = this.recorded.find(matches)
    if (found) {
      return Promise.resolve(found)
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((waiter) => waiter !== entry)
        reject(new Error(`No matching request reached the stub server within ${String(timeoutMs)} ms`))
      }, timeoutMs)
      const entry: Waiter = {
        matches,
        resolve: (request) => {
          clearTimeout(timer)
          resolve(request)
        }
      }
      this.waiters.push(entry)
    })
  }

  private async serve(message: IncomingMessage, response: ServerResponse): Promise<void> {
    const target = new URL(message.url ?? '/', 'http://stub')
    const request: RecordedRequest = {
      method: message.method ?? 'GET',
      path: target.pathname,
      query: Object.fromEntries(target.searchParams),
      headers: message.headers,
      body: parseBody(await readBody(message), message.headers['content-type']),
      receivedAt: new Date()
    }
    this.record(request)
    const gone = new AbortController()
    response.once('close', () => {
      gone.abort()
    })
    const reply = await this.handle(request, AbortSignal.any([gone.signal, this.closing.signal]))
    if (reply.broken === true) {
      response.destroy()
    } else if (!response.writableEnded && !response.destroyed) {
      if (reply.contentType === undefined) {
        response.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body))
      } else {
        response.writeHead(reply.status, { 'content-type': reply.contentType }).end(String(reply.body))
      }
    }
  }

  private record(request: RecordedRequest): void {
    this.recorded.push(request)
    const matched = this.waiters.filter((waiter) => waiter.matches(request))
    this.waiters = this.waiters.filter((waiter) => !matched.includes(waiter))
    for (const waiter of matched) {
      waiter.resolve(request)
    }
  }
}
