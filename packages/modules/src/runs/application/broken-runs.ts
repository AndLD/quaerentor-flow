import {
  type Clock,
  INCIDENT_SOURCE,
  type JobQueue,
  type Logger,
  RUN_STATE,
  type RunStage,
  STAGE,
  STAGE_STATE,
  describeError
} from '@quaerentor/kernel'
import { stageQueue } from '@quaerentor/contracts'
import {
  BROKEN_AFTER_MS,
  GO_ON_WITHIN_MS,
  NEXT_STAGE,
  STAGE_BROKEN_AFTER_MS,
  type StageRecord,
  stageOfState
} from '../domain/run-flow.js'
import type { RunFailureCause, Runs } from './runs.js'
import type { StoredRun } from './stored-run.js'

/** The incidents of the runs that broke off (task 18.3): one not taken on in time, and a stage that stopped without ending. */
const NOT_TAKEN_ON: RunFailureCause = { source: INCIDENT_SOURCE.Run, kind: 'not_taken_on_in_time' }
const STOPPED: RunFailureCause = { source: INCIDENT_SOURCE.Run, kind: 'stopped_without_ending' }

/** What the publishing knows of a run that broke off in it. */
export interface BrokenPublishing {
  /** Whether the run's post reached a channel. */
  posted(runId: string): Promise<boolean>
  /** Tells the run's user of the channels that got only a part of its post. */
  tellPartly(run: StoredRun): Promise<void>
  /** The ids of the jobs, besides the stage's own, that work a run's publishing. */
  laterJobsOf(runId: string): readonly string[]
}

/**
 * The runs that broke off (I-107): unfinished, not moved for a while, and held by no job of the queue, because the end of a stage could not be
 * recorded, or the job of the next one was never sent. A run that stopped between two stages goes on, unless that was long ago; a run whose
 * stage never ended is ended, published when its post is out and failed otherwise. Either way its bot can run again. A run whose job the
 * queue holds is never touched, so that two runs of one bot never work at once.
 */
export class BrokenRuns {
  constructor(
    private readonly runs: Runs,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly log: Logger,
    private readonly publishing: BrokenPublishing
  ) {}

  async recover(): Promise<void> {
    const now = this.clock.now().getTime()
    for (const run of await this.unfinished(now)) {
      try {
        await this.recoverOne(run, now)
      } catch (error) {
        this.log.error({ runId: run.id, error: describeError(error) }, 'a run that broke off was not recovered')
      }
    }
  }

  /** The runs to look at; a store that cannot list them leaves the rest of the maintenance to go on. */
  private async unfinished(now: number): Promise<StoredRun[]> {
    try {
      return await this.runs.unfinishedBefore(new Date(now - BROKEN_AFTER_MS))
    } catch (error) {
      this.log.error({ error: describeError(error) }, 'the runs that broke off were not looked for')
      return []
    }
  }

  private async recoverOne(run: StoredRun, now: number): Promise<void> {
    // A queued run is in no stage yet: its search is the next one
    const stage = stageOfState(run.state)
    const record = stage === undefined ? undefined : run.stages[stage]
    if (stage !== undefined && record?.state === STAGE_STATE.Running) {
      if (now - run.updatedAt.getTime() > STAGE_BROKEN_AFTER_MS) await this.end(run, stage, record)
      return
    }
    const next = stage === undefined ? STAGE.Search : NEXT_STAGE[stage]
    if (next === null || (await this.held(run, [`${run.id}-${next}`], next))) return
    if (now - run.updatedAt.getTime() <= GO_ON_WITHIN_MS) {
      this.log.warn({ runId: run.id, stage: next }, 'a run that broke off goes on')
      return this.runs.sendStage(run, next)
    }
    // Too late to publish what it found: the run is begun only to be failed
    if ((await this.runs.begin(run.id, next)) === null) return
    this.log.error({ runId: run.id, stage: next }, 'a run that broke off long ago is failed')
    await this.runs.fail(
      run.id,
      next,
      `the run broke off before its ${next} and was not taken on in time`,
      undefined,
      NOT_TAKEN_ON
    )
  }

  private async end(run: StoredRun, stage: RunStage, { attempts, resendJob }: StageRecord): Promise<void> {
    const later = stage === STAGE.Publishing ? this.publishing.laterJobsOf(run.id) : []
    const jobs = [`${run.id}-${stage}`, ...later, ...(resendJob === undefined ? [] : [resendJob])]
    if (await this.held(run, jobs, stage)) return
    this.log.error({ runId: run.id, stage }, 'a run that broke off is ended')
    if (stage === STAGE.Publishing) {
      const posted = await this.publishing.posted(run.id)
      if (posted) await this.publishing.tellPartly(run)
      if (posted || resendJob !== undefined) {
        await this.runs.complete(run.id, stage, posted ? RUN_STATE.Published : RUN_STATE.NotDelivered, attempts)
        return
      }
    }
    await this.runs.fail(run.id, stage, `the run broke off: its ${stage} stopped without ending`, attempts, STOPPED)
  }

  private async held(run: StoredRun, jobs: readonly string[], stage: RunStage): Promise<boolean> {
    for (const id of jobs) if (await this.queue.holds(stageQueue(stage, run.runnerGroup), id)) return true
    return false
  }
}
