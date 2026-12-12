/** A repeated job of a bot's schedule: one per time of day, read in the bot's time zone. */
export interface ScheduleJob {
  readonly id: string
  readonly cron: string
}

/** The ids of a bot's repeated jobs begin with this: the queue mirrors the store by them (record 0004). */
export const scheduleIdPrefix = (botId: string): string => `${botId}@`

/** The repeated jobs of a bot's times of day (`HH:MM`): a cron each, as a time's minutes differ from another's. */
export function scheduleJobsOf(botId: string, times: readonly string[]): ScheduleJob[] {
  return times.map((time) => {
    const [hours, minutes] = time.split(':').map(Number)
    return {
      id: `${scheduleIdPrefix(botId)}${time.replace(':', '')}`,
      cron: `${String(minutes)} ${String(hours)} * * *`
    }
  })
}

/** The bot whose repeated job this id is. */
export const botIdOfSchedule = (id: string): string => id.slice(0, id.indexOf('@'))
