import { runsQueue } from '@quaerentor/contracts'
import { DEFAULT_RUNNER_GROUP, RUN_TRIGGER, type JobQueue } from '@quaerentor/kernel'
import { botIdOfSchedule, scheduleIdPrefix, scheduleJobsOf, type ScheduleJob } from '../domain/schedule.js'

/** What a bot's schedule needs: its runner group, its times of day and its time zone; none for a bot that does not run on one. */
export interface ScheduledBot {
  readonly id: string
  readonly runnerGroup: string
  readonly times: readonly string[]
  readonly timeZone: string
}

/**
 * The queue's mirror of the bots' schedules (record 0004): the store is the truth, and a save, a pause, a resume or a deletion upserts or
 * removes a bot's repeated jobs after its transaction; the API's start reconciles all of them, so a lost Redis is a restart. A bot's
 * repeated jobs are in the `runs` queue of its runner group (record 0002).
 */
export class BotSchedules {
  constructor(private readonly jobs: JobQueue) {}

  /** Mirrors one bot of a group: `scheduled` is its schedule, or nothing for a paused or deleted bot. */
  async sync(runnerGroup: string, botId: string, scheduled: ScheduledBot | null): Promise<void> {
    const queue = runsQueue(runnerGroup)
    const existing = (await this.jobs.scheduleIds(queue)).filter((id) => id.startsWith(scheduleIdPrefix(botId)))
    await this.apply(queue, existing, scheduled === null ? [] : [scheduled])
  }

  /** Mirrors every bot: the repeated jobs of the active bots in their groups' queues, and none of any other. */
  async reconcile(active: readonly ScheduledBot[]): Promise<void> {
    const groups = new Set([DEFAULT_RUNNER_GROUP, ...active.map((bot) => bot.runnerGroup)])
    for (const group of groups) {
      const queue = runsQueue(group)
      await this.apply(
        queue,
        await this.jobs.scheduleIds(queue),
        active.filter((bot) => bot.runnerGroup === group)
      )
    }
  }

  private async apply(
    queue: ReturnType<typeof runsQueue>,
    existing: readonly string[],
    bots: readonly ScheduledBot[]
  ): Promise<void> {
    const wanted = bots.flatMap((bot) => scheduleJobsOf(bot.id, bot.times).map((job) => ({ bot, job })))
    const ids = new Set(wanted.map(({ job }) => job.id))
    for (const id of existing.filter((id) => !ids.has(id))) await this.jobs.unschedule(queue, id)
    for (const { bot, job } of wanted) await this.upsert(queue, bot, job)
  }

  private upsert(queue: ReturnType<typeof runsQueue>, bot: ScheduledBot, job: ScheduleJob): Promise<void> {
    return this.jobs.schedule(
      queue,
      job.id,
      { cron: job.cron, timeZone: bot.timeZone },
      { botId: botIdOfSchedule(job.id), trigger: RUN_TRIGGER.Scheduled }
    )
  }
}
