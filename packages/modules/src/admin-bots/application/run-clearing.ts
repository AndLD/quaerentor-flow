import {
  CLEARING_CONFIRMATION_MINUTES,
  type ClearRunAnswer,
  PUBLISHING_ACTION,
  type RunToClear,
  stageQueue
} from '@quaerentor/contracts'
import { type Clock, DELIVERY_STATE, FINISHED_RUN_STATES, type JobQueue, STAGE } from '@quaerentor/kernel'
import type { BotOwner, Bots } from '../../bots/index.js'
import type { RunEraser, RunReports } from '../../publishing/index.js'
import { STAGE_RETRY, type Runs } from '../../runs/index.js'

/** Why a run was neither shown nor cleared. */
export const CLEARING_REFUSAL = { NotFound: 'not-found', Running: 'running' } as const
export type ClearingRefusal = (typeof CLEARING_REFUSAL)[keyof typeof CLEARING_REFUSAL]

export type ClearingResult = { readonly answer: ClearRunAnswer } | { readonly refused: ClearingRefusal }

/** A run shown to an admin: until when they may confirm it, and what they agreed to by that. */
interface Confirmation {
  readonly until: number
  readonly agreed: string
}

const MINUTE_MS = 60_000

/** What changes the meaning of a confirmation: whether the run is the newest, and the state of each of its posts. */
const agreedOf = ({ isNewest, posts }: RunToClear): string =>
  JSON.stringify([isNewest, posts.map(({ destinationId, state, messages }) => [destinationId, state, messages])])

/**
 * The admin's clearing of a run ([administration](../../../../../docs/product/administration.md#clearing-a-run)). A request shows the run
 * and changes nothing; the same admin who asks again within 10 minutes confirms it, and the clearing becomes a job of the runner, which alone
 * opens the bot's token (record 0008): it takes the messages down first, then deletes all the run left or nothing. The run is shown again
 * when it was shown to another admin, after the 10 minutes, or when the bot got a newer run or a post another state since. It is refused while a
 * run of the bot works; the runner's transaction refuses it again if one started meanwhile. A confirmation lives in this process: after a
 * restart the run is shown again.
 */
export class RunClearing {
  private readonly confirmations = new Map<string, Confirmation>()

  constructor(
    private readonly runs: Runs,
    private readonly bots: Bots,
    private readonly reports: RunReports,
    private readonly eraser: RunEraser,
    private readonly queue: JobQueue,
    private readonly clock: Clock
  ) {}

  async clear(
    adminId: string,
    owner: BotOwner,
    botId: string,
    runId: string,
    confirm: boolean
  ): Promise<ClearingResult> {
    const run = await this.runs.ofBot(owner, botId, runId)
    const report = run && (await this.reports.of(owner, botId, runId))
    const configuration = run && (await this.bots.configurationOf(botId, run.botVersion))
    const read =
      run && (await this.eraser.read(runId, configuration?.sources.outlets.minKeptRuns ?? Number.POSITIVE_INFINITY))
    if (run === null || report === null || read === null) return { refused: CLEARING_REFUSAL.NotFound }
    const listed = await this.runs.list(owner, botId)
    if (!listed.ok || listed.value.some(({ state }) => !FINISHED_RUN_STATES.includes(state)))
      return { refused: CLEARING_REFUSAL.Running }
    const shown: RunToClear = {
      runId,
      state: read.state,
      trigger: read.trigger,
      createdAt: read.createdAt.toISOString(),
      isNewest: read.isNewest,
      posts: report.posts.map(({ destinationId, channel, state, messages }) => ({
        destinationId,
        channel,
        state,
        messages: state === DELIVERY_STATE.Deleted ? 0 : messages.filter(({ sent }) => sent).length
      })),
      candidates: read.candidates,
      items: read.items,
      outlets: { goes: [...read.outlets.goes], stays: [...read.outlets.stays] }
    }
    const key = `${adminId}:${runId}`
    const now = this.clock.now().getTime()
    const confirmation = this.confirmations.get(key)
    if (confirm && confirmation !== undefined && now <= confirmation.until && confirmation.agreed === agreedOf(shown)) {
      this.confirmations.delete(key)
      await this.queue.send(
        stageQueue(STAGE.Publishing, run.runnerGroup),
        { runId, action: PUBLISHING_ACTION.Clear, clearedBy: adminId },
        { id: `${runId}-${PUBLISHING_ACTION.Clear}-${String(now)}`, retry: STAGE_RETRY[STAGE.Publishing] }
      )
      return { answer: { outcome: 'queued', runId } }
    }
    for (const [other, { until }] of this.confirmations) if (until < now) this.confirmations.delete(other)
    this.confirmations.set(key, { until: now + CLEARING_CONFIRMATION_MINUTES * MINUTE_MS, agreed: agreedOf(shown) })
    return { answer: { outcome: 'shown', shown } }
  }
}
