import { type RecordedRequest, StubServer, type StubReply } from '../search/stubs/stub-server.js'

/** A bot of the stub: what its token answers, the updates waiting for it, and how Telegram refuses it. */
export interface StubBot {
  id: number
  username: string
  name: string
  token: string
  /** Ends every call with this status: 401 for a dead token, 409 for a webhook. */
  refusal?: number
  updates: Record<string, unknown>[]
}

export interface StubChat {
  readonly title: string
  readonly username?: string
  readonly photo?: boolean
  /** The rights of a bot in the chat, by its id; a bot that is not here is not in it. */
  rights: Map<number, { post: boolean; delete: boolean; status?: string }>
}

const PATH = /^\/bot([^/]+)\/(\w+)$/
const FILE_PATH = /^\/file\/bot([^/]+)\/(.+)$/

const ok = (result: unknown): StubReply => ({ status: 200, body: { ok: true, result } })
const refused = (status: number): StubReply => ({ status, body: { ok: false, description: 'refused' } })

/** A stub of Telegram's Bot API for the users' Telegram bots and the service's bot that manages them. */
export class TelegramBotsStub extends StubServer {
  readonly bots = new Map<string, StubBot>()
  readonly chats = new Map<string, StubChat>()
  readonly sent: { token: string; chatId: string; text: string; markup?: unknown }[] = []
  /** The offsets asked for, by token. */
  readonly offsets = new Map<string, number[]>()
  private readonly queued: StubReply[] = []
  private nextUpdate = 1

  /** The answers of the next requests, in order, before the stub answers on its own again. */
  queue(...replies: StubReply[]): void {
    this.queued.push(...replies)
  }

  add(bot: Omit<StubBot, 'updates'>): StubBot {
    const added = { ...bot, updates: [] }
    this.bots.set(bot.token, added)
    return added
  }

  chat(id: string, chat: Omit<StubChat, 'rights'>): StubChat {
    const added = { ...chat, rights: new Map() }
    this.chats.set(id, added)
    return added
  }

  /** Puts an update in the bot's queue. */
  push(token: string, update: Record<string, unknown>): void {
    this.bots.get(token)?.updates.push({ update_id: this.nextUpdate++, ...update })
  }

  /** The token of the managed bot with this id changes: the old one stops answering. */
  replaceToken(id: number, token: string): void {
    const bot = [...this.bots.values()].find((candidate) => candidate.id === id)
    if (bot === undefined) return
    this.bots.delete(bot.token)
    this.bots.set(token, { ...bot, token })
  }

  protected handle(request: RecordedRequest): StubReply {
    const queued = this.queued.shift()
    if (queued !== undefined) return queued
    const file = FILE_PATH.exec(request.path)
    if (file) return { status: 200, body: 'jpeg-bytes', contentType: 'image/jpeg' }
    const [, token = '', method = ''] = PATH.exec(request.path) ?? []
    const bot = this.bots.get(token)
    if (bot === undefined) return refused(401)
    if (bot.refusal !== undefined) return refused(bot.refusal)
    return this.answer(bot, method, (request.body ?? {}) as Record<string, unknown>)
  }

  private answer(bot: StubBot, method: string, body: Record<string, unknown>): StubReply {
    const wanted = String(body['chat_id'])
    // Telegram takes a chat by its id or by its @username
    const chat =
      this.chats.get(wanted) ?? [...this.chats.values()].find((candidate) => `@${candidate.username ?? ''}` === wanted)
    switch (method) {
      case 'getMe':
        return ok({ id: bot.id, is_bot: true, username: bot.username, first_name: bot.name })
      case 'getUpdates': {
        const offset = Number(body['offset'])
        this.offsets.set(bot.token, [...(this.offsets.get(bot.token) ?? []), offset])
        bot.updates = bot.updates.filter((update) => Number(update['update_id']) >= offset)
        return ok(bot.updates)
      }
      case 'sendMessage':
        this.sent.push({
          token: bot.token,
          chatId: String(body['chat_id']),
          text: String(body['text']),
          ...(body['reply_markup'] !== undefined && { markup: body['reply_markup'] })
        })
        return ok({ message_id: this.sent.length })
      case 'getChat':
        if (chat === undefined) return refused(400)
        return ok({
          id: Number(body['chat_id']),
          title: chat.title,
          ...(chat.username !== undefined && { username: chat.username }),
          ...(chat.photo === true && { photo: { small_file_id: 'small', big_file_id: 'big' } })
        })
      case 'getFile':
        return ok({ file_path: 'photos/small.jpg', file_size: 10 })
      case 'getChatMember': {
        const rights = chat?.rights.get(Number(body['user_id']))
        if (rights === undefined) return refused(400)
        return ok({
          status: rights.status ?? 'administrator',
          can_post_messages: rights.post,
          can_delete_messages: rights.delete
        })
      }
      case 'getManagedBotToken':
      case 'replaceManagedBotToken': {
        const managed = [...this.bots.values()].find((candidate) => candidate.id === Number(body['user_id']))
        if (managed === undefined) return refused(400)
        if (method === 'getManagedBotToken') return ok(managed.token)
        const token = `${String(managed.id)}:replaced-${'x'.repeat(30)}`
        this.replaceToken(managed.id, token)
        return ok(token)
      }
      default:
        return refused(404)
    }
  }
}
