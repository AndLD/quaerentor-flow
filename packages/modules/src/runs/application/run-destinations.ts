import { type BotConfiguration, DESTINATION_MODE, type Destination, liveDestinations } from '@quaerentor/contracts'
import { RUN_TRIGGER, type RunTrigger } from '@quaerentor/kernel'

/** What decides the destinations of a run: how it started, and for a channel test the destination it was pressed for. */
export interface RunTarget {
  readonly trigger: RunTrigger
  readonly destinationId?: string | undefined
}

/**
 * The destinations a run writes its post for (task 21.14): a channel test the one it was pressed for, unless that is off now; a preview
 * the live ones, or the test channels where none is live, so that it shows a post; any other run the live ones. A test run (record 0013)
 * writes by its own rule.
 */
export function destinationsOfRun(
  { destinations }: Pick<BotConfiguration, 'destinations'>,
  { trigger, destinationId }: RunTarget
): Destination[] {
  if (trigger === RUN_TRIGGER.ChannelTest)
    return destinations.filter(({ id, mode }) => id === destinationId && mode !== DESTINATION_MODE.Off)
  const live = liveDestinations(destinations)
  if (trigger === RUN_TRIGGER.Preview && live.length === 0)
    return destinations.filter(({ mode }) => mode !== DESTINATION_MODE.Off)
  return live
}

/**
 * The destinations a post written again is written for: by the bot's settings of now, the live ones (a channel test's own, unless it is off),
 * except a channel that was not live when the run started and has been switched on since: it gets no old post. A destination added since the
 * run has none of these, and is written for.
 */
export function destinationsToRewrite(
  run: RunTarget,
  original: Pick<BotConfiguration, 'destinations'>,
  newest: Pick<BotConfiguration, 'destinations'>
): Destination[] {
  const notLiveThen = new Set(
    original.destinations.filter(({ mode }) => mode !== DESTINATION_MODE.Live).map(({ id }) => id)
  )
  return destinationsOfRun(newest, run).filter(
    ({ id }) => !notLiveThen.has(id) || run.trigger === RUN_TRIGGER.ChannelTest
  )
}
