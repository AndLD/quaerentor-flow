import type { TestPostStatus } from '@quaerentor/contracts'
import { failed, type Result, RUN_STATE, RUN_TRIGGER, succeeded } from '@quaerentor/kernel'
import type { BotOwner } from '../../bots/index.js'
import type { Runs, StoredRun } from '../../runs/index.js'
import type { ChatRepository } from '../../service-bot/index.js'
import type { TestPostRepository } from './test-mode-repository.js'

/** Why a test run's post is not sent to the private chat. */
export const TEST_POST_FAILURE = {
  /** No such run of the user's bot, or one that is no test run or has no post. */
  NotFound: 'not-found',
  /** No chat is joined: nothing to send to. */
  NoChat: 'no-chat'
} as const
export type TestPostFailure = (typeof TEST_POST_FAILURE)[keyof typeof TEST_POST_FAILURE]

/** The token of `TestPosts` among the providers. */
export const TEST_POSTS = Symbol('TestPosts')

/** The API's side of the test post in the private chat (record 0013): what became of it, and a press that sends the one that is ready. */
export class TestPosts {
  constructor(
    private readonly repository: TestPostRepository,
    private readonly runs: Pick<Runs, 'ofBot' | 'sendTestPost'>,
    private readonly chats: Pick<ChatRepository, 'chatOfUser'>
  ) {}

  async status(owner: BotOwner, botId: string, runId: string): Promise<Result<TestPostStatus, TestPostFailure>> {
    const run = await this.testRun(owner, botId, runId)
    if (run === null) return failed(TEST_POST_FAILURE.NotFound)
    const [chat, sent] = await Promise.all([this.chats.chatOfUser(owner.id), this.repository.sendOf(runId)])
    // A post sent to an earlier chat can be sent to the one joined now
    const current = sent !== null && (chat === null || sent.at >= chat.joinedAt)
    return succeeded({
      chatJoined: chat !== null,
      ...(current && { sent: { state: sent.state, at: sent.at.toISOString() } })
    })
  }

  /** Queues the sending of the post that is ready; no new run and no cost. */
  async send(owner: BotOwner, botId: string, runId: string): Promise<Result<true, TestPostFailure>> {
    const run = await this.testRun(owner, botId, runId)
    if (run === null || run.state !== RUN_STATE.Previewed) return failed(TEST_POST_FAILURE.NotFound)
    if ((await this.chats.chatOfUser(owner.id)) === null) return failed(TEST_POST_FAILURE.NoChat)
    await this.runs.sendTestPost(run)
    return succeeded(true)
  }

  private async testRun(owner: BotOwner, botId: string, runId: string): Promise<StoredRun | null> {
    const run = await this.runs.ofBot(owner, botId, runId)
    return run?.trigger === RUN_TRIGGER.Test ? run : null
  }
}
