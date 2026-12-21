import { setTimeout as sleep } from 'node:timers/promises'
import { TEST_POST_STATE } from '@quaerentor/contracts'
import { type Clock, describeError, type Logger, RUN_STATE, RUN_TRIGGER, secretCleaner } from '@quaerentor/kernel'
import { MessageNotSent, messagesOf, type NetworkPublisher, SEND_FAILURE } from '../../publishing/index.js'
import type { Runs } from '../../runs/index.js'
import type { ChatRepository } from '../../service-bot/index.js'
import type { Writings } from '../../writing/index.js'
import type { TestPostRepository } from './test-mode-repository.js'

/** The token of `SendTestPost` among the providers. */
export const SEND_TEST_POST = Symbol('SendTestPost')

/** A sending that began this long ago and did not end broke off with its runner. */
const BROKEN_AFTER_MS = 5 * 60_000

/** The wait between two messages to one chat, which Telegram allows once a second (record 0013). */
export const CHAT_WAIT_MS = 1100

/** The tries of a message that Telegram asks to send later. */
const TRIES = 3

/** A longer wait than this that Telegram names is not waited out: the sending fails, and the user may ask for the rest later. */
const LONGEST_WAIT_MS = 30_000

/** A wait, which a test passes over. */
export type Pause = (ms: number) => Promise<void>

export const sleepFor: Pause = (ms) => sleep(ms)

/**
 * The runner's side of the test post (record 0013): the post of a test run sent to its user's private chat by the service's Telegram bot,
 * whose token the runners alone have. A person who blocked the bot leaves the chat.
 */
export class SendTestPost {
  constructor(
    private readonly repository: TestPostRepository,
    private readonly runs: Pick<Runs, 'find'>,
    private readonly writings: Pick<Writings, 'postsOf'>,
    private readonly chats: Pick<ChatRepository, 'chatOfUser' | 'leaveOfTelegram'>,
    private readonly publisher: NetworkPublisher,
    /** The token of the service's Telegram bot; empty, nothing is sent. */
    private readonly token: string,
    private readonly clock: Clock,
    private readonly log: Logger,
    private readonly pause: Pause
  ) {}

  async handle(runId: string): Promise<void> {
    if (this.token === '') return
    const run = await this.runs.find(runId)
    if (run?.trigger !== RUN_TRIGGER.Test || run.state !== RUN_STATE.Previewed) return
    const chat = await this.chats.chatOfUser(run.userId)
    // An admin's closing stops what the service's bot sends for the user
    if (chat === null || (await this.repository.isClosed(run.userId))) return
    const [post] = await this.writings.postsOf(runId)
    if (post === undefined) return
    const now = this.clock.now()
    const stale = new Date(now.getTime() - BROKEN_AFTER_MS)
    const got = await this.repository.claimSend(runId, now, chat.joinedAt, stale)
    if (got === null) return
    try {
      const messages = messagesOf(post.blocks, post.media)
      for (const [index, message] of messages.entries()) {
        if (index < got) continue
        if (index > got) await this.pause(CHAT_WAIT_MS)
        await this.sendOne(chat.chatId, message)
        await this.repository.sentUpTo(runId, index + 1, this.clock.now())
      }
      await this.repository.finishSend(runId, TEST_POST_STATE.Sent, this.clock.now())
    } catch (error) {
      if (error instanceof MessageNotSent && error.blocked) await this.chats.leaveOfTelegram(chat.chatId)
      this.log.warn(
        { runId, reason: secretCleaner([this.token])(describeError(error)) },
        'a test post was not sent to the private chat'
      )
      await this.repository.finishSend(runId, TEST_POST_STATE.Failed, this.clock.now())
    }
  }

  private async sendOne(chatId: string, message: Parameters<NetworkPublisher['send']>[2]): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.publisher.send(this.token, chatId, message)
        return
      } catch (error) {
        const passing = error instanceof MessageNotSent && error.failure === SEND_FAILURE.Passing
        const wait = passing ? (error.retryAfterMs ?? CHAT_WAIT_MS) : 0
        if (!passing || attempt >= TRIES || wait > LONGEST_WAIT_MS) throw error
        await this.pause(wait)
      }
    }
  }
}
