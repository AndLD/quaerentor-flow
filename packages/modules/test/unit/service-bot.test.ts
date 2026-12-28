import 'reflect-metadata'
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import type { User } from '../../src/accounts/index.js'
import { TelegramChatController } from '../../src/service-bot/interfaces/telegram-chat.controller.js'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { TelegramChats } from '../../src/service-bot/application/telegram-chats.js'
import { PollUpdates } from '../../src/service-bot/application/poll-updates.js'
import { AnswerUpdates } from '../../src/service-bot/application/answer-updates.js'
import type { ChatRepository } from '../../src/service-bot/application/chat-repository.js'
import { incomingOf } from '../../src/service-bot/domain/incoming.js'
import { HttpBotApi } from '../../src/service-bot/infrastructure/http-bot-api.js'
import { UPDATES, UpdatesPoller } from '../../src/service-bot/interfaces/updates.poller.js'
import { ServiceBotModule, ServiceBotRunnerModule } from '../../src/service-bot/index.js'
import { TELEGRAM_CHATS } from '../../src/service-bot/application/telegram-chats.js'

const log = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
const clock = { now: (): Date => new Date('2026-12-21T10:00:00Z') }
const EMPTY = {} as ChatRepository

const factoryOf = (module: object, token: symbol): ((...args: unknown[]) => unknown) => {
  const providers = Reflect.getMetadata('providers', module) as {
    provide: symbol
    useFactory: (...args: unknown[]) => unknown
  }[]
  return providers.find((provider) => provider.provide === token)?.useFactory ?? (() => undefined)
}

describe("what Telegram tells the service's bot", () => {
  it.each([
    [{}],
    [{ update_id: 1, edited_message: {} }],
    [{ update_id: 2, message: { chat: { id: -5, type: 'group' }, text: '/start x' } }],
    [{ update_id: 3, my_chat_member: { chat: { id: 5, type: 'private' }, new_chat_member: { status: 'member' } } }],
    [{ update_id: 4, message: 'not one' }]
  ])('says nothing of %j', (payload) => {
    expect(incomingOf(payload).said).toBeUndefined()
  })

  it('confirms an update it cannot read, and names a person by their names without a username', () => {
    expect(incomingOf({ update_id: 4, message: 'not one' }).id).toBe(4)
    const start = {
      update_id: 5,
      message: { chat: { id: 5, type: 'private' }, from: { first_name: 'Ann', last_name: 'Lee' }, text: '/start a_b-1' }
    }
    expect(incomingOf(start).said).toEqual({
      kind: 'start',
      chatId: '5',
      language: 'en',
      name: 'Ann Lee',
      code: 'a_b-1'
    })
    expect(incomingOf({ update_id: 6, message: { chat: { id: 5, type: 'private' } } }).said).toEqual({
      kind: 'other',
      chatId: '5',
      language: 'en'
    })
  })
})

describe("the long polling of the service's bot", () => {
  it('asks again from after the last update, passes one it cannot answer, and pauses after a failure', async () => {
    const offsets: number[] = []
    const stop = new AbortController()
    const paused: number[] = []
    let asked = 0
    const polling = new PollUpdates(
      {
        updates: (offset) => {
          offsets.push(offset)
          asked += 1
          if (asked === 1) return Promise.reject(new Error('Telegram could not be reached'))
          if (asked === 2) {
            return Promise.resolve([{ update_id: 7, message: { chat: { id: 1, type: 'private' }, text: 'hi' } }, {}])
          }
          stop.abort()
          return Promise.reject(new Error('aborted'))
        }
      },
      { handle: () => Promise.reject(new Error('the store is down')) },
      log,
      (ms) => {
        paused.push(ms)
        return Promise.resolve()
      }
    )

    await polling.run(stop.signal)

    expect(offsets).toEqual([0, 0, 8])
    expect(paused).toEqual([15_000])
  })

  it('runs with the runner and ends with it, or does nothing where the runner does not poll', async () => {
    let ended = false
    const poller = new UpdatesPoller({
      run: (signal: AbortSignal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => {
            ended = true
            resolve()
          })
        })
    } as unknown as PollUpdates)

    poller.onApplicationBootstrap()
    await poller.onApplicationShutdown()
    expect(ended).toBe(true)

    const idle = new UpdatesPoller(null)
    idle.onApplicationBootstrap()
    await expect(idle.onApplicationShutdown()).resolves.toBeUndefined()
  })

  it('is wired where the runner has the token and polls, and the API with the public name alone', async () => {
    const polls = factoryOf(ServiceBotRunnerModule, UPDATES)
    const settings = { apiUrl: 'http://localhost:9', token: 't', polls: true, siteUrl: '', contact: '' }

    expect(polls({}, settings, clock, log)).toBeInstanceOf(PollUpdates)
    // The description is set as the polling starts (its failure here, with no Telegram, is only logged)
    await (polls({}, settings, clock, log) as PollUpdates).run(AbortSignal.abort())
    expect(polls({}, { ...settings, polls: false }, clock, log)).toBeNull()
    expect(polls({}, { ...settings, token: '' }, clock, log)).toBeNull()
    expect(factoryOf(ServiceBotModule, TELEGRAM_CHATS)({}, 'bot_name', clock)).toBeInstanceOf(TelegramChats)
  })
})

describe('a service without a Telegram bot', () => {
  it('offers no link', async () => {
    const chats = new TelegramChats(
      { chatOfUser: () => Promise.resolve(null), codeOfUser: () => Promise.resolve(null) } as unknown as ChatRepository,
      '',
      clock
    )

    expect(await chats.of('ann')).toEqual({ available: false })
    expect(await chats.link('ann', false)).toBeNull()
  })
})

describe("the replies of the service's bot", () => {
  it('keeps what was done when the reply cannot be sent', async () => {
    const left: string[] = []
    const answers = new AnswerUpdates(
      {
        ...EMPTY,
        leaveOfTelegram: (chatId: string) => {
          left.push(chatId)
          return Promise.resolve(true)
        }
      },
      { send: () => Promise.reject(new Error('blocked')) },
      clock,
      '',
      log
    )

    await expect(answers.handle({ kind: 'stop', chatId: '1', language: 'en' })).resolves.toBeUndefined()
    expect(left).toEqual(['1'])
  })

  it("tells Telegram's refusal by its own words and never by the address", async () => {
    const server = createServer((request, response) => {
      request.resume()
      response.writeHead(409, { 'content-type': 'application/json' })
      response.end(request.url?.endsWith('getUpdates') ? '{"ok":false,"description":"Conflict"}' : 'no')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const api = new HttpBotApi(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, 'secret-token')

    await expect(api.updates(0, 1, new AbortController().signal)).rejects.toThrow(
      new Error('Telegram refused getUpdates: 409 Conflict')
    )
    await expect(api.send('1', 'x')).rejects.toThrow(new Error('Telegram refused sendMessage: 409'))
    server.close()
  })
})

describe("the controller of a user's chat", () => {
  const user = { id: 'ann' } as User
  const controller = (link: boolean, left: boolean): TelegramChatController =>
    new TelegramChatController({
      of: () => Promise.resolve({ available: link }),
      link: (_user: string, move: boolean) =>
        Promise.resolve(link ? { url: `https://t.me/b?start=${String(move)}`, expiresAt: '' } : null),
      leave: () => Promise.resolve(left)
    } as unknown as TelegramChats)

  it('gives the status, a link and the leaving, and tells what there is not', async () => {
    expect(await controller(true, true).of(user)).toEqual({ available: true })
    expect((await controller(true, true).link(user, { move: true })).url).toContain('start=true')
    expect((await controller(true, true).link(user, {})).url).toContain('start=false')
    expect(await controller(true, true).leave(user)).toEqual({ deleted: true })
    await expect(controller(false, true).link(user, {})).rejects.toThrow(ServiceUnavailableException)
    await expect(controller(true, false).leave(user)).rejects.toThrow(NotFoundException)
  })
})

describe('the waits and refusals of the long polling', () => {
  it('pauses until its time, or until the runner stops', async () => {
    const polling = factoryOf(ServiceBotRunnerModule, UPDATES)(
      {},
      { apiUrl: 'http://localhost:9', token: 't', polls: true, siteUrl: '' },
      clock,
      log
    ) as { pause: (ms: number, signal: AbortSignal) => Promise<void> }
    const stop = new AbortController()

    await expect(polling.pause(1, stop.signal)).resolves.toBeUndefined()
    const waiting = polling.pause(60_000, stop.signal)
    stop.abort()
    await expect(waiting).resolves.toBeUndefined()
  })

  it('tells a refusal with no description by its status', async () => {
    const server = createServer((request, response) => {
      request.resume()
      response.writeHead(403, { 'content-type': 'application/json' }).end('{"ok":false}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const api = new HttpBotApi(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`, 't')

    await expect(api.send('1', 'x')).rejects.toThrow(new Error('Telegram refused sendMessage: 403'))
    server.close()
  })
})
