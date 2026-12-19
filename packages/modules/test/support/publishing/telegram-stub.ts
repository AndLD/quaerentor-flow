import { StubServer, type RecordedRequest, type StubReply } from '../search/stubs/stub-server.js'

/** A call the stub took: the bot's token from the path, the method and its body. */
export interface TelegramCall {
  readonly token: string
  readonly method: string
  readonly body: Record<string, unknown>
}

const PATH = /^\/bot([^/]+)\/(\w+)$/

/**
 * A stub of Telegram's Bot API for the publishing: every token is a bot's, each sent message gets the next id, a deletion succeeds, and a test may queue the
 * answers of the next calls (a refusal, a limit of requests). It records every call with its token.
 */
export class TelegramStub extends StubServer {
  readonly calls: TelegramCall[] = []
  private readonly queued: StubReply[] = []
  private nextId = 100

  /** The answers of the next calls, in order, before the stub answers on its own again. */
  queue(...replies: StubReply[]): void {
    this.queued.push(...replies)
  }

  protected handle(request: RecordedRequest): StubReply | Promise<StubReply> {
    const [, token = '', method = ''] = PATH.exec(request.path) ?? []
    this.calls.push({ token, method, body: request.body as Record<string, unknown> })
    const queued = this.queued.shift()
    if (queued !== undefined) return queued
    if (method === 'getMe') return { status: 200, body: { ok: true, result: { id: 1, is_bot: true } } }
    if (method === 'deleteMessage') return { status: 200, body: { ok: true, result: true } }
    this.nextId += 1
    return { status: 200, body: { ok: true, result: { message_id: this.nextId } } }
  }
}
